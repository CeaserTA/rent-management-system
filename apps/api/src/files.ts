import { randomUUID, createHash } from 'node:crypto';
import type { SqlClient } from './sql.js';
import { z } from 'zod';
import type { DatabaseAdapter } from './database.js';
import type { Config } from './config.js';
import type { AuthService, Context } from './auth.js';
import { Policy } from './policy.js';
import {requirePlanWrite} from './plan-features.js';
import { Commands } from './commands.js';
import { opaque, tokenHash, type Claims } from './crypto.js';
import { bad, missing, conflict, dependency, Problem } from './errors.js';
import { contentMatches, type ObjectStore, type Scanner } from './storage.js';
import { fileIntentInput } from './contracts.js';
type Intent = z.infer<typeof fileIntentInput>;
export class FilesService {
  readonly commands: Commands;
  readonly policy = new Policy();
  constructor(
    readonly db: DatabaseAdapter,
    readonly c: Config,
    readonly auth: AuthService,
    readonly store: ObjectStore,
    readonly scanner: Scanner,
  ) {
    this.commands = new Commands(db);
  }
  private claims(ctx: Context): Claims {
    return {
      sub: ctx.userId,
      sid: ctx.familyId,
      uv: ctx.authVersion,
      accountId: ctx.accountId,
      contextId: ctx.contextId,
      contextType: ctx.contextType,
      role: ctx.role,
      gv: ctx.grantVersion,
    };
  }
  private async ticket(tx: SqlClient, ctx: Context, fileId: string, mode: 'upload' | 'download') {
    const token = opaque(),
      expiresAt = new Date(Date.now() + this.c.FILE_URL_TTL_SECONDS * 1000);
    await tx.query(
      'INSERT INTO file_tickets(account_id,file_id,token_hash,mode,claims,expires_at) VALUES($1,$2,$3,$4,$5,$6)',
      [
        ctx.accountId,
        fileId,
        tokenHash(token, this.c),
        mode,
        JSON.stringify(this.claims(ctx)),
        expiresAt,
      ],
    );
    return {
      url: '/api/v1/accounts/' + ctx.accountId + '/files/' + fileId + '/content?ticket=' + token,
      expiresAt: expiresAt.toISOString(),
    };
  }
  private view(row: Record<string, any>) {
    return {
      id: row.id,
      parentId: row.parent_id,
      filename: row.original_name,
      contentType: row.content_type,
      byteSize: Number(row.byte_size),
      sensitivity: row.sensitivity,
      scanState: row.scan_state,
      version: row.version,
      createdAt: row.created_at,
    };
  }
  async intent(ctx: Context, input: Intent, key: string, requestId: string) {
    if (input.byteSize > this.c.MAX_UPLOAD_BYTES)
      throw bad('File exceeds the configured upload limit.');
    return this.commands.run(
      ctx,
      requestId,
      'files.upload-intents',
      key,
      input,
      async (tx) => {
        await this.policy.resource(
          tx,
          ctx,
          input.parentId,
          'files.upload',
          input.sensitivity === 'identity',
        );
        if (
          input.sensitivity === 'identity' &&
          (
            await tx.query('SELECT 1 FROM leases WHERE account_id=$1 AND id=$2', [
              ctx.accountId,
              input.parentId,
            ])
          ).rowCount
        )
          throw bad(
            'Lease documents use standard sensitivity; identity evidence belongs to the tenant record.',
          );
        if (
          input.sensitivity !== 'identity' &&
          (
            await tx.query('SELECT id FROM tenants WHERE account_id=$1 AND id=$2', [
              ctx.accountId,
              input.parentId,
            ])
          ).rowCount
        )
          throw bad('Tenant identity copies require identity sensitivity.');
      },
      async (tx) => {
        const id = randomUUID(),
          objectKey = 'accounts/' + ctx.accountId + '/quarantine/' + id;
        await tx.query(
          'INSERT INTO files(id,account_id,parent_id,opaque_object_key,original_name,content_type,byte_size,sha256,sensitivity,uploader) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [
            id,
            ctx.accountId,
            input.parentId,
            objectKey,
            input.filename,
            input.contentType,
            input.byteSize,
            input.sha256,
            input.sensitivity,
            ctx.userId,
          ],
        );
        const capability = await this.ticket(tx, ctx, id, 'upload');
        return {
          data: {
            id,
            version: 1,
            scanState: 'quarantine',
            upload: { ...capability, method: 'PUT', contentType: 'application/octet-stream' },
          },
          action: 'file.upload_intent_created',
          targetType: 'file',
          targetId: id,
          event: { type: 'foundation.file.requested', payload: { fileId: id } },
        };
      },
      201,
    );
  }
  async metadata(ctx: Context, id: string, permission = 'files.read') {
    return this.db.tx(async (tx) => {
      const r = await tx.query('SELECT * FROM files WHERE account_id=$1 AND id=$2', [
        ctx.accountId,
        id,
      ]);
      const row = r.rows[0];
      if (!row) throw missing();
      await this.policy.resource(
        tx,
        ctx,
        row.parent_id,
        permission,
        row.sensitivity === 'identity',
        row.id,
      );
      return row;
    }, ctx.accountId);
  }
  async list(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.policy.principal(tx, ctx);
      const rows = (
        await tx.query(
          'SELECT f.* FROM files f JOIN protected_resources p ON p.account_id=f.account_id AND p.id=f.parent_id WHERE f.account_id=$1 ORDER BY f.created_at DESC,f.id LIMIT 100',
          [ctx.accountId],
        )
      ).rows;
      const allowed = [];
      for (const row of rows) {
        try {
          await this.policy.resource(
            tx,
            ctx,
            row.parent_id,
            'files.read',
            row.sensitivity === 'identity',
            row.id,
          );
          allowed.push(this.view(row));
        } catch (e) {
          if (e instanceof Problem && (e.getStatus() === 403 || e.getStatus() === 404)) continue;
          throw e;
        }
      }
      return allowed;
    }, ctx.accountId);
  }
  async inspect(ctx: Context, id: string) {
    return this.view(await this.metadata(ctx, id));
  }
  async validateTicket(accountId: string, id: string, raw: string, mode: 'upload' | 'download') {
    if (!/^[A-Za-z0-9_-]{43}$/.test(raw)) throw missing();
    const row = await this.db.tx(
      async (tx) =>
        (
          await tx.query(
            'SELECT claims FROM file_tickets WHERE account_id=$1 AND file_id=$2 AND token_hash=$3 AND mode=$4 AND expires_at>now()',
            [accountId, id, tokenHash(raw, this.c), mode],
          )
        ).rows[0],
      accountId,
    );
    if (!row) throw missing();
    const ctx = await this.auth.validateClaims(row.claims as Claims);
    if (ctx.accountId !== accountId) throw missing();
    if(mode==='upload')await this.db.tx(tx=>requirePlanWrite(tx,accountId),accountId);
    return {
      ctx,
      file: await this.metadata(ctx, id, mode === 'upload' ? 'files.upload' : 'files.read'),
    };
  }
  async upload(accountId: string, id: string, raw: string, bytes: Buffer) {
    const { file } = await this.validateTicket(accountId, id, raw, 'upload');
    if (file.scan_state !== 'quarantine') throw conflict('This upload is already finalized.');
    if (
      !Buffer.isBuffer(bytes) ||
      bytes.length !== Number(file.byte_size) ||
      bytes.length > this.c.MAX_UPLOAD_BYTES
    )
      throw bad('Uploaded byte size does not match the upload intent.');
    if (createHash('sha256').update(bytes).digest('hex') !== file.sha256)
      throw bad('Uploaded checksum does not match the upload intent.');
    if (!contentMatches(bytes, file.content_type))
      throw bad('File content does not match the declared type.');
    try {
      await this.store.put(file.opaque_object_key, bytes, file.content_type);
    } catch (e) {
      if (
        (e as NodeJS.ErrnoException).code === 'EEXIST' ||
        (e as { name?: string }).name === 'PreconditionFailed' ||
        (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 412
      )
        throw conflict('Upload already exists; continue with completion.');
      throw dependency();
    }
    return { id, scanState: 'quarantine' };
  }
  async complete(ctx: Context, id: string, version: number, key: string, requestId: string) {
    const row = await this.metadata(ctx, id, 'files.upload'),
      input = { id, version };
    const authorize = (tx: SqlClient) =>
      this.policy.resource(tx, ctx, row.parent_id, 'files.upload', row.sensitivity === 'identity');
    const prior = await this.commands.replay(ctx, 'files.complete', key, input, authorize);
    if (prior) return prior;
    if (row.version !== version)
      throw new Problem(412, 'STALE_VERSION', 'Reload the file state before retrying.');
    if (row.scan_state !== 'quarantine') throw conflict('This file has already been finalized.');
    let bytes: Buffer;
    try {
      bytes = await this.store.read(row.opaque_object_key);
    } catch {
      throw dependency('Upload content is not available.');
    }
    if (
      bytes.length !== Number(row.byte_size) ||
      createHash('sha256').update(bytes).digest('hex') !== row.sha256 ||
      !contentMatches(bytes, row.content_type)
    )
      throw bad('Stored content does not match the verified upload intent.');
    const unscannedMode = this.c.FILE_SCAN_MODE === 'unscanned' && this.db.dialect === 'mariadb';
    const outcome = unscannedMode ? 'unscanned' : await this.scanner.scan(bytes);
    const cleanKey =
      outcome === 'clean' ? 'accounts/' + ctx.accountId + '/clean/' + randomUUID() : null;
    const unscannedKey =
      outcome === 'unscanned' ? 'accounts/' + ctx.accountId + '/unscanned/' + id : null;
    if (outcome === 'unscanned' && this.db.dialect !== 'mariadb')
      throw dependency('Unscanned private files require the MariaDB schema.');
    let objectVersion: string | undefined;
    if (cleanKey || unscannedKey) {
      try {
        objectVersion = (await this.store.put(cleanKey ?? unscannedKey!, bytes, row.content_type)).version;
      } catch {
        throw dependency();
      }
    }
    // External storage/scan operations finish before this atomic, conditional database commit.
    return this.commands.run(
      ctx,
      requestId,
      'files.complete',
      key,
      input,
      authorize,
      async (tx) => {
        let updatedRow;
        if (tx.dialect === 'mariadb') {
          const r = await tx.query(
            "UPDATE files SET scan_state=$4,clean_object_key=$5,unscanned_object_key=$6,object_version=$7,version=version+1 WHERE account_id=$1 AND id=$2 AND version=$3 AND scan_state='quarantine'",
            [ctx.accountId, id, version, outcome, cleanKey, unscannedKey, objectVersion ?? null],
          );
          if (!r.rowCount)
            throw new Problem(412, 'STALE_VERSION', 'Reload the file state before retrying.');
          updatedRow = (
            await tx.query('SELECT * FROM files WHERE account_id=$1 AND id=$2', [ctx.accountId, id])
          ).rows[0];
        } else {
          if (outcome === 'unscanned')
            throw dependency('Unscanned private files require the MariaDB schema.');
          const r = await tx.query(
            "UPDATE files SET scan_state=$4,clean_object_key=$5,object_version=$6,version=version+1 WHERE account_id=$1 AND id=$2 AND version=$3 AND scan_state='quarantine' RETURNING *",
            [ctx.accountId, id, version, outcome, cleanKey, objectVersion ?? null],
          );
          if (!r.rowCount)
            throw new Problem(412, 'STALE_VERSION', 'Reload the file state before retrying.');
          updatedRow = r.rows[0];
        }
        if (outcome === 'clean' || outcome === 'unscanned')
          await tx.query(
            'INSERT INTO document_links(account_id,file_id,parent_id) VALUES($1,$2,$3)',
            [ctx.accountId, id, row.parent_id],
          );
        return {
          data: this.view(updatedRow),
          action: outcome === 'unscanned' ? 'file.accept_unscanned' : 'file.scan_' + outcome,
          targetId: id,
          targetType: 'file',
          event: { type: 'foundation.file.finalized', payload: { fileId: id, scanState: outcome } },
        };
      },
    );
  }
  async download(ctx: Context, id: string) {
    const file = await this.metadata(ctx, id);
    const objectKey = this.objectKey(file);
    if (!objectKey)
      throw conflict('File is held for review or unavailable.');
    return this.db.tx(async (tx) => {
      await this.policy.resource(
        tx,
        ctx,
        file.parent_id,
        'files.read',
        file.sensitivity === 'identity',
        file.id,
      );
      return { ...(await this.ticket(tx, ctx, id, 'download')), filename: file.original_name };
    }, ctx.accountId);
  }
  async content(accountId: string, id: string, raw: string) {
    const { file } = await this.validateTicket(accountId, id, raw, 'download');
    const objectKey = this.objectKey(file);
    if (!objectKey) throw missing();
    const bytes = await this.store.read(objectKey, file.object_version ?? undefined);
    if (createHash('sha256').update(bytes).digest('hex') !== file.sha256)
      throw dependency('Stored file integrity check failed.');
    return { bytes, type: file.content_type, name: file.original_name };
  }

  private objectKey(file: Record<string, any>): string | null {
    if (file.scan_state === 'clean' && file.clean_object_key) return file.clean_object_key;
    if (
      this.db.dialect === 'mariadb' &&
      this.c.FILE_SCAN_MODE === 'unscanned' &&
      file.scan_state === 'unscanned' &&
      file.unscanned_object_key
    )
      return file.unscanned_object_key;
    return null;
  }
}
