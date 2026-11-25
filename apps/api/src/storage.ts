import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { createConnection } from 'node:net';
import type { Config } from './config.js';
import { dependency } from './errors.js';
import { serviceDeadline } from './service-timeout.js';
export interface ObjectStore {
  put(key: string, bytes: Buffer, type: string): Promise<{ version?: string }>;
  read(key: string, version?: string): Promise<Buffer>;
  ready(): Promise<boolean>;
}
export class LocalObjectStore implements ObjectStore {
  readonly root: string;
  constructor(c: Config) {
    if (c.NODE_ENV === 'production') throw new Error('Local object storage is development-only.');
    this.root = resolve(c.STORAGE_DIR);
  }
  private path(key: string) {
    if (!/^[a-zA-Z0-9/_-]+$/.test(key)) throw new Error('Invalid object key.');
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid object key.');
    return p;
  }
  async put(key: string, bytes: Buffer, _type: string) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true, mode: 0o700 });
    await writeFile(p, bytes, { flag: 'wx', mode: 0o600 });
    return {};
  }
  async read(key: string) {
    return readFile(this.path(key));
  }
  async ready() {
    try {
      await mkdir(this.root, { recursive: true, mode: 0o700 });
      return true;
    } catch {
      return false;
    }
  }
}
export class S3ObjectStore implements ObjectStore {
  readonly client: S3Client;
  constructor(readonly c: Config) {
    this.client = new S3Client({
      endpoint: c.S3_ENDPOINT,
      region: c.S3_REGION,
      forcePathStyle: true,
      credentials: { accessKeyId: c.S3_ACCESS_KEY_ID!, secretAccessKey: c.S3_SECRET_ACCESS_KEY! },
      maxAttempts: 2,
    });
  }
  async put(key: string, bytes: Buffer, type: string) {
    const r = await this.client.send(
      new PutObjectCommand({
        Bucket: this.c.S3_BUCKET,
        Key: key,
        Body: bytes,
        ContentType: type,
        IfNoneMatch: '*',
      }),
      { abortSignal: AbortSignal.timeout(15000) },
    );
    return { version: r.VersionId };
  }
  async read(key: string, version?: string) {
    const r = await this.client.send(
      new GetObjectCommand({ Bucket: this.c.S3_BUCKET, Key: key, VersionId: version }),
      { abortSignal: AbortSignal.timeout(15000) },
    );
    if (!r.Body) throw dependency();
    try {
      return Buffer.from(await serviceDeadline(r.Body.transformToByteArray(), 15000));
    } catch (error) {
      (r.Body as { destroy?: () => void }).destroy?.();
      throw error;
    }
  }
  async ready() {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.c.S3_BUCKET }), {
        abortSignal: AbortSignal.timeout(3000),
      });
      return true;
    } catch {
      return false;
    }
  }
}
export interface Scanner {
  scan(bytes: Buffer): Promise<'clean' | 'infected'>;
  ready?(): Promise<boolean>;
}
export class ClamScanner implements Scanner {
  constructor(readonly c: Config) {}
  private exchange(command: Buffer, bytes?: Buffer): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = createConnection({ host: this.c.CLAMAV_HOST, port: this.c.CLAMAV_PORT });
      const chunks: Buffer[] = [];
      let size = 0,
        settled = false;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      const finish = (answer?: string) => {
        if (settled) return;
        settled = true;
        if (deadline) clearTimeout(deadline);
        socket.destroy();
        if (answer !== undefined) resolve(answer);
        else reject(dependency('File scanning is unavailable; the file remains quarantined.'));
      };
      deadline = setTimeout(() => finish(), bytes ? 15000 : 2000);
      socket.setTimeout(bytes ? 15000 : 2000, () => finish());
      socket.on('error', () => finish());
      socket.on('end', () => finish());
      socket.on('data', (chunk) => {
        size += chunk.length;
        if (size > 4096) {
          finish();
          return;
        }
        chunks.push(chunk);
        const all = Buffer.concat(chunks),
          end = all.indexOf(0);
        if (end >= 0) finish(all.subarray(0, end).toString('utf8'));
      });
      socket.on('connect', () => {
        socket.write(command);
        if (bytes) {
          for (let offset = 0; offset < bytes.length; offset += 65536) {
            const part = bytes.subarray(offset, offset + 65536),
              length = Buffer.alloc(4);
            length.writeUInt32BE(part.length);
            socket.write(length);
            socket.write(part);
          }
          socket.write(Buffer.alloc(4));
        }
      });
    });
  }
  async ready() {
    try {
      return (await this.exchange(Buffer.from('zPING\0'))) === 'PONG';
    } catch {
      return false;
    }
  }
  async scan(bytes: Buffer): Promise<'clean' | 'infected'> {
    const answer = await this.exchange(Buffer.from('zINSTREAM\0'), bytes);
    if (answer === 'stream: OK') return 'clean';
    if (/^stream: [^\r\n]+ FOUND$/.test(answer)) return 'infected';
    throw dependency('File scanning returned an invalid result; the file remains quarantined.');
  }
}
export function contentMatches(bytes: Buffer, type: string) {
  if (type === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
  if (type === 'image/png')
    return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
}
