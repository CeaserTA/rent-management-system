import type { SqlClient } from './sql.js';
import type { Context } from './auth.js';
import { denied, missing, unauthorized } from './errors.js';
import {requirePlanFeature,type PlanFeature} from './plan-features.js';
export class Policy {
  async principal(tx: SqlClient, ctx: Context) {
    if (!ctx.accountId || !ctx.contextId) throw denied();
    const root = await tx.query(
      "SELECT id FROM landlord_accounts WHERE id=$1 AND state='active' FOR SHARE",
      [ctx.accountId],
    );
    if (!root.rowCount) throw missing();
    if (ctx.contextType === 'membership') {
      const m = await tx.query(
        "SELECT id FROM memberships WHERE account_id=$1 AND id=$2 AND user_id=$3 AND state='active' AND grant_version=$4 FOR SHARE",
        [ctx.accountId, ctx.contextId, ctx.userId, ctx.grantVersion],
      );
      if (!m.rowCount) throw unauthorized();
    } else {
      const t = await tx.query(
        "SELECT id FROM tenant_links WHERE account_id=$1 AND id=$2 AND user_id=$3 AND state='active' AND grant_version=$4 FOR SHARE",
        [ctx.accountId, ctx.contextId, ctx.userId, ctx.grantVersion],
      );
      if (!t.rowCount) throw unauthorized();
    }
  }
  async resource(
    tx: SqlClient,
    ctx: Context,
    parentId: string,
    permission: string,
    identity = false,
    fileId?: string,
  ) {
    await this.principal(tx, ctx);
    if(ctx.contextType==='membership'&&ctx.role!=='landlord')await requirePlanFeature(tx,ctx.accountId!,'team');
    if(ctx.contextType==='tenant')await requirePlanFeature(tx,ctx.accountId!,'tenant_portal');
    if(ctx.role==='coowner')await requirePlanFeature(tx,ctx.accountId!,'coowner_access');
    const result = await tx.query(
      "SELECT * FROM protected_resources WHERE account_id=$1 AND id=$2 AND state='active' FOR SHARE",
      [ctx.accountId, parentId],
    );
    const parent = result.rows[0];
    if (!parent) throw missing();
    const feature=({property:'buildings',tenant:'tenants',lease:'leases',expense:'expenses'} as Record<string,PlanFeature>)[parent.parent_kind];
    if(feature)await requirePlanFeature(tx,ctx.accountId!,feature);
    if (
      parent.parent_kind === 'tenant' &&
      (
        await tx.query('SELECT id FROM tenants WHERE account_id=$1 AND id=$2', [
          ctx.accountId,
          parentId,
        ])
      ).rowCount
    ) {
      if (ctx.contextType !== 'membership' || ctx.role === 'coowner') throw denied();
      const principal = (
        await tx.query('SELECT principal_user_id FROM landlord_accounts WHERE id=$1', [
          ctx.accountId,
        ])
      ).rows[0];
      if (ctx.role === 'landlord' && principal?.principal_user_id === ctx.userId) return parent;
      if (
        !(
          await tx.query(
            "SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code='tenants.identity' AND (resource_id IS NULL OR resource_id=$3)",
            [ctx.accountId, ctx.contextId, parentId],
          )
        ).rowCount
      )
        throw denied();
      return parent;
    }
    if (parent.parent_kind === 'lease') {
      const lease = (
        await tx.query(
          'SELECT id,property_id,tenant_id,state FROM leases WHERE account_id=$1 AND id=$2',
          [ctx.accountId, parentId],
        )
      ).rows[0];
      if (lease) {
        if (identity) throw denied();
        if (ctx.contextType === 'tenant') {
          if (permission !== 'files.read' || lease.state !== 'active' || !fileId) throw denied();
          const allowed = (
            await tx.query(
              "SELECT 1 FROM tenant_links l JOIN lease_attachments a ON a.account_id=l.account_id AND a.lease_id=$5 JOIN files f ON f.account_id=a.account_id AND f.id=a.file_id WHERE l.account_id=$1 AND l.id=$2 AND l.user_id=$3 AND l.grant_version=$4 AND l.state='active' AND l.tenant_id=$6 AND a.file_id=$7 AND f.scan_state IN ('clean','unscanned') AND f.sensitivity='standard'",
              [
                ctx.accountId,
                ctx.contextId,
                ctx.userId,
                ctx.grantVersion,
                parentId,
                lease.tenant_id,
                fileId,
              ],
            )
          ).rowCount;
          if (!allowed) throw denied();
        } else {
          if (ctx.role === 'coowner') throw denied();
          const principal = (
            await tx.query('SELECT principal_user_id FROM landlord_accounts WHERE id=$1', [
              ctx.accountId,
            ])
          ).rows[0];
          if (
            !(ctx.role === 'landlord' && principal?.principal_user_id === ctx.userId) &&
            !(
              await tx.query(
                "SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code='leases.documents' AND (resource_id IS NULL OR resource_id=$3 OR resource_id=$4)",
                [ctx.accountId, ctx.contextId, parentId, lease.property_id],
              )
            ).rowCount
          )
            throw denied();
        }
        return parent;
      }
    }
    if (ctx.contextType === 'tenant') {
      if (
        permission !== 'files.read' ||
        identity ||
        parent.owner_user_id !== ctx.userId ||
        parent.access_class !== 'tenant_read'
      )
        throw denied();
    } else {
      const permissions = identity ? [permission, 'files.identity'] : [permission];
      for (const code of permissions) {
        const grants = await tx.query(
          'SELECT id FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code=$3 AND (resource_id IS NULL OR resource_id=$4)',
          [ctx.accountId, ctx.contextId, code, parentId],
        );
        if (!grants.rowCount) throw denied();
      }
    }
    return parent;
  }
  async audit(tx: SqlClient, ctx: Context) {
    await this.principal(tx, ctx);
    if (ctx.contextType !== 'membership') throw denied();
    const r = await tx.query(
      "SELECT id FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND permission_code='audit.read' AND resource_id IS NULL",
      [ctx.accountId, ctx.contextId],
    );
    if (!r.rowCount) throw denied();
  }
}
