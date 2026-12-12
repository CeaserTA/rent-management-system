import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { addSecondsSql, nowSql, parseJson, type SqlClient } from './sql.js';
import type { z } from 'zod';
import type { Config } from './config.js';
import type {PublicSignup, PricingCatalog,planAssignment,subscriptionRenewal} from './public-access-contracts.js';
import {accountPlan,planFeatures,featureDependencies,assertWritable,requirePlanWrite,startTrial} from './plan-features.js';
import { Database, type DatabaseAdapter } from './database.js';
import { AuthService, type Context } from './auth.js';
import { SmtpRecovery } from './recovery.js';
import { Policy } from './policy.js';
import { Commands } from './commands.js';
import { opaque, tokenHash, passwordHash, encrypt, decrypt, canonical, digest } from './crypto.js';
import { bad, conflict, denied, missing, unauthorized, dependency, Problem } from './errors.js';
import {
  provisionInput,
  accountProfile,
  invitationInput,
  partyInput,
  partyUpdate,
  type Grant,
} from './account-contracts.js';
type Provision = z.infer<typeof provisionInput>;
type Profile = z.infer<typeof accountProfile>;
type Invite = z.infer<typeof invitationInput>;
type Party = z.infer<typeof partyInput>;
type PartyEdit = z.infer<typeof partyUpdate>;
export class AccountsService {
  readonly database?: DatabaseAdapter;
  readonly commands?: Commands;
  readonly policy = new Policy();
  constructor(
    readonly c: Config,
    readonly auth: AuthService,
  ) {
    if (c.ACCOUNTS_DATABASE_URL) {
      this.database = new Database({ DATABASE_URL: c.ACCOUNTS_DATABASE_URL });
      this.commands = new Commands(this.database);
    }
  }
  private get db() {
    if (!this.database) throw dependency('Account administration is not configured.');
    return this.database;
  }
  private get cmd() {
    if (!this.commands) throw dependency('Account administration is not configured.');
    return this.commands;
  }
  async close() {
    await this.database?.close();
  }
  async publicCatalog() {
    const [plansRes, settingsRes] = await Promise.all([
      this.db.query(
        'SELECT id,name,description,unit_limit,price_monthly,price_yearly,currency,is_featured,is_contact_only,sort_order FROM plans WHERE is_active=1 ORDER BY sort_order,id',
      ),
      this.db.query('SELECT trial_days FROM billing_settings WHERE singleton=1'),
    ]);
    if (!plansRes.rows.length) throw dependency('Pricing is temporarily unavailable.');
    const trialDays = Number(settingsRes.rows[0]?.trial_days ?? 14);
    const plans = plansRes.rows.map((p: any) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      unitLimit: p.unit_limit === null || p.unit_limit === undefined ? null : Number(p.unit_limit),
      monthly: p.price_monthly === null || p.price_monthly === undefined ? null : Number(p.price_monthly),
      annually: p.price_yearly === null || p.price_yearly === undefined ? null : Number(p.price_yearly),
      currency: p.currency,
      isFeatured: Boolean(p.is_featured),
      isContactOnly: Boolean(p.is_contact_only),
      sortOrder: Number(p.sort_order),
      trialDays: p.is_contact_only ? 0 : trialDays,
      ctaLabel: p.is_contact_only ? 'Contact sales' : `Start ${trialDays}-day trial`,
    }));
    return {
      version: 1,
      currency: plans[0]?.currency ?? 'UGX',
      trialDays,
      plans,
      trialSignup: true,
    };
  }
  private async lockPricingOperator(tx: SqlClient, ctx: Context): Promise<boolean> {
    if (tx.dialect === 'mariadb') {
      const r = await tx.query(
        `SELECT u.id FROM users u
         JOIN session_families f ON f.user_id=u.id
         JOIN platform_operator_grants g ON g.user_id=u.id
         WHERE u.id=$1 AND u.status='active' AND u.credential_state='ready' AND u.auth_version=$3
           AND f.id=$2 AND f.revoked_at IS NULL AND f.expires_at>UTC_TIMESTAMP(6)
           AND g.permission_code='accounts.provision' AND g.state='active'
         LIMIT 1 LOCK IN SHARE MODE`,
        [ctx.userId, ctx.familyId, ctx.authVersion],
      );
      return r.rowCount > 0;
    }
    return Boolean(
      (await tx.query('SELECT lock_platform_pricing_operator($1,$2,$3) AS allowed', [ctx.userId, ctx.familyId, ctx.authVersion]))
        .rows[0]?.allowed,
    );
  }
  async pricingCatalog(ctx:Context) {
    return this.db.tx(async tx=>{await this.operator(tx,ctx);const row=(await tx.query('SELECT version,currency,plans,expiry_mode AS "expiryMode" FROM platform_pricing_catalog WHERE singleton')).rows[0];return {...row,plans:parseJson(row.plans),availableFeatures:planFeatures.map(feature=>({...feature,requires:featureDependencies[feature.key]??[]}))};});
  }
  async savePricing(ctx:Context,input:PricingCatalog,key:string,requestId:string) {
    if(!/^[A-Za-z0-9._:-]{8,128}$/.test(key))throw bad('A valid Idempotency-Key is required.');
    return this.db.tx(async tx=>{
      await this.operator(tx,ctx);
      await tx.lock(67415, 'platform-pricing');
      await this.operator(tx,ctx);
      if(!(await this.lockPricingOperator(tx, ctx)))throw denied();
      const ledgerKey=digest('platform.pricing:'+key),hash=digest(canonical(input));
      const prior=(await tx.query('SELECT request_hash,protected_result FROM provisioning_requests WHERE actor_user_id=$1 AND client_key=$2',[ctx.userId,ledgerKey])).rows[0];
      if(prior){if(prior.request_hash!==hash)throw conflict('This pricing request has different input.');return parseJson(prior.protected_result);}
      const current=(await tx.query('SELECT version FROM platform_pricing_catalog WHERE singleton FOR UPDATE')).rows[0];
      this.version(current.version,input.version);
      const currency=(await tx.query('SELECT minor_units FROM currencies WHERE code=$1',[input.currency])).rows[0];
      if(!currency)throw bad('Choose a configured currency.');
      for(const plan of input.plans)for(const amount of [plan.monthly,plan.annually])if(amount!==null&&Number(amount.toFixed(currency.minor_units))!==amount)throw bad('Prices must match the currency precision.');
      const data={...input,version:input.version+1};
      await tx.query(`UPDATE platform_pricing_catalog SET version=$1,currency=$2,plans=$3,updated_by=$4,expiry_mode=$5,updated_at=${nowSql(tx)} WHERE singleton`,[data.version,input.currency,JSON.stringify(input.plans),ctx.userId,input.expiryMode]);
      await tx.query('INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',[ctx.userId,'platform.pricing_updated',ctx.familyId,requestId]);
      await tx.query('INSERT INTO provisioning_requests(actor_user_id,client_key,request_hash,protected_result) VALUES($1,$2,$3,$4)',[ctx.userId,ledgerKey,hash,JSON.stringify(data)]);
      return data;
    });
  }
  async signup(input:PublicSignup,key:string,ip:string,requestId:string) {
    await this.auth.limit('public-signup',input.email,ip,5);
    if(!/^[A-Za-z0-9._:-]{8,128}$/.test(key))throw bad('A valid Idempotency-Key is required.');
    const password=await passwordHash(input.password),keyHash=tokenHash('signup-key:'+key,this.c),requestHash=tokenHash('signup-input:'+canonical(input),this.c);
    return this.db.tx(async tx=>{
      await tx.lock(92371, 'signup-key:'+keyHash);
      await tx.lock(92371, 'account-identity:'+input.email);
      const prior=(await tx.query('SELECT request_hash,user_id,account_id FROM public_signup_requests WHERE key_hash=$1',[keyHash])).rows[0];
      if(prior){if(prior.request_hash!==requestHash)throw conflict('This signup request has different input.');return {accountId:prior.account_id};}
      if((await tx.query('SELECT id FROM users WHERE normalized_login=$1',[input.email])).rowCount)throw conflict('Unable to create this account. Sign in, reset your password or use your invitation if you already have access.');
      const user=randomUUID(),account=randomUUID(),member=randomUUID(),party=randomUUID();
      await tx.query("INSERT INTO users(id,normalized_login,display_name,password_hash,credential_state) VALUES($1,$2,$3,$4,'ready')",[user,input.email,input.name,password]);
      await tx.query("INSERT INTO landlord_accounts(id,principal_user_id,name,state,default_currency,timezone,locale) VALUES($1,$2,$3,'draft','UGX','Africa/Nairobi','en-UG')",[account,user,input.name.slice(0,180)+"'s portfolio"]);
      await tx.query("SELECT set_config('app.account_id',$1,true)",[account]);
      await tx.query("INSERT INTO ownership_parties(id,account_id,party_type,legal_name,email,phone) VALUES($1,$2,'person',$3,$4,$5)",[party,account,input.name,input.email,input.phone]);
      await tx.query('UPDATE landlord_accounts SET landlord_party_id=$2 WHERE id=$1',[account,party]);
      await tx.query("INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,'landlord','active')",[member,account,user]);
      await tx.query("UPDATE landlord_accounts SET state='active' WHERE id=$1",[account]);
      for(const permission of ['foundation.read','files.read','files.upload','files.identity','audit.read','ownership.read','ownership.manage'])await tx.query('INSERT INTO membership_grants(account_id,membership_id,permission_code) VALUES($1,$2,$3)',[account,member,permission]);
      const policyValCol = tx.dialect === 'mariadb' ? 'value_json' : 'value';
      for(const [policy,value] of [['R-02',{landlordOwnConfirmation:true,reasonRequired:true,staffSelfApproval:false}],['R-04',{staffApproval:'landlord',delegationEnabled:false}]] as const)await tx.query(`INSERT INTO account_policy_versions(account_id,policy_key,${policyValCol}) VALUES($1,$2,$3)`,[account,policy,JSON.stringify(value)]);
      await tx.query('INSERT INTO public_signup_requests(key_hash,request_hash,user_id,account_id) VALUES($1,$2,$3,$4)',[keyHash,requestHash,user,account]);
      const trial=await startTrial(tx,account,input.planId,input.billingInterval);
      await tx.query("INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,new_value,request_id) VALUES('landlord',$1,'subscription',$2,'trial',$3,$4)",[user,account,JSON.stringify(trial),requestId]);
      await tx.query('INSERT INTO identity_audit_events(actor_user_id,action_code,request_id) VALUES($1,$2,$3)',[user,'account.self_registered',requestId]);
      await tx.query('INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',[account,user,'account.self_registered','account',account,requestId,JSON.stringify(trial)]);
      return {accountId:account};
    });
  }
  async subscription(ctx:Context,accountId=ctx.accountId!,platform=false){
    return this.db.tx(async tx=>{if(platform)await this.operator(tx,ctx);else {if(accountId!==ctx.accountId)throw missing();await this.actor(tx,ctx);await this.policy.principal(tx,ctx);}return accountPlan(tx,accountId);},accountId);
  }
  async enforcePlan(ctx:Context,path:string,method:string,body:Record<string,unknown>,query:Record<string,unknown>){
    try{path=decodeURIComponent(path).toLowerCase().replace(/\/+$/,'');}catch{throw bad('Malformed request path.');}
    if(!ctx.accountId||!/^\/api\/v1\/accounts\//.test(path))return;
    const suffix=path.replace(/^\/api\/v1\/accounts\/[^/]+\/?/,'');
    if(method==='GET' && /^(subscription|foundation(?:\/resources)?|capabilities|profile)$/.test(suffix))return;
    await this.db.tx(async tx=>{
      const access=await accountPlan(tx,ctx.accountId!);
      if(/^support-messages/.test(suffix))return;
      if(access.blocked)throw new Problem(403,'PLAN_EXPIRED','Plan access has ended. Contact the platform administrator.');
      const readOnlyPost=method==='POST'&&(/^(leases\/[^/]+\/schedule-preview|move-outs\/leases\/[^/]+\/checks|tenants\/[^/]+\/identifiers\/reveal|tenants\/[^/]+\/identity\/[^/]+\/reveal)$/.test(suffix));
      if(method!=='GET'&&!readOnlyPost)assertWritable(access);
    },ctx.accountId);
  }
  async assignPlan(ctx:Context,accountId:string,input:z.infer<typeof planAssignment>,key:string,requestId:string){
    if(!/^[A-Za-z0-9._:-]{8,128}$/.test(key))throw bad('A valid Idempotency-Key is required.');
    return this.db.tx(async tx=>{
      await this.operator(tx,ctx);
      if(!(await this.lockPricingOperator(tx, ctx)))throw denied();
      await tx.query('SELECT id FROM landlord_accounts WHERE id=$1 FOR UPDATE',[accountId]);
      const ledgerKey=digest('platform.plan:'+accountId+':'+key),hash=digest(canonical(input));
      const prior=(await tx.query('SELECT request_hash,protected_result FROM provisioning_requests WHERE actor_user_id=$1 AND client_key=$2',[ctx.userId,ledgerKey])).rows[0];
      if(prior){if(prior.request_hash!==hash)throw conflict('This plan request has different input.');return parseJson(prior.protected_result);}
      const current=await accountPlan(tx,accountId,true);this.version(current.version,input.version);
      const plan=(await tx.query('SELECT * FROM plans WHERE id=$1 LOCK IN SHARE MODE',[input.planId])).rows[0];
      if (!plan || (!plan.is_active && plan.id!==current.planId)) throw bad('Choose an active plan.');
      const samePlan=plan.id===current.planId;
      const override=input.unitLimitOverride === undefined ? (samePlan ? current.unitLimitOverride : null) : input.unitLimitOverride;
      const limit=override ?? plan.unit_limit;
      if(limit!==null && current.usage>limit)throw new Problem(409,'PLAN_LIMIT_TOO_SMALL',
        `Current usage exceeds the proposed limit by ${current.usage-limit} ${current.usage-limit === 1 ? 'room' : 'rooms'}. Archive rooms or set a sufficient override.`);
      const interval=input.months===12 ? 'yearly' : 'monthly';
      const sameTerms=samePlan && current.billingInterval===interval;
      const price=sameTerms ? current.priceAtSignup : interval==='yearly' ? plan.price_yearly : plan.price_monthly;
      const currency=sameTerms ? current.currency : plan.currency;
      // Assignment is not a payment or renewal. Preserve the original period end.
      await tx.query(`UPDATE account_subscriptions SET plan_id=$2,billing_interval=$3,price_at_signup=$4,
        snapshot_currency=$5,unit_limit_override=$6,assigned_by=$7,version=version+1 WHERE account_id=$1`,
        [accountId,plan.id,interval,price,currency,override,ctx.userId]);
      await tx.query(`INSERT INTO account_subscription_events(account_id,plan_id,access_kind,starts_at,ends_at,actor_user_id,reason,request_id)
        SELECT account_id,plan_id,access_kind,starts_at,ends_at,$2,$3,$4 FROM account_subscriptions WHERE account_id=$1`,
        [accountId,ctx.userId,input.reason,requestId]);
      const data=await accountPlan(tx,accountId,true);
      for(const field of ['planId','billingInterval','priceAtSignup','currency','unitLimitOverride'] as const) {
        if(current[field]!==data[field])await tx.query(`INSERT INTO billing_audit_log
          (actor,actor_user_id,entity,entity_id,field,old_value,new_value,request_id)
          VALUES('manual',$1,'subscription',$2,$3,$4,$5,$6)`,[ctx.userId,accountId,field,JSON.stringify(current[field]),JSON.stringify(data[field]),requestId]);
      }
      await tx.query('INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',[ctx.userId,'account.plan_assigned',ctx.familyId,requestId]);
      await tx.query('INSERT INTO provisioning_requests(actor_user_id,client_key,request_hash,protected_result) VALUES($1,$2,$3,$4)',[ctx.userId,ledgerKey,hash,JSON.stringify(data)]);
      return data;
    },accountId);
  }
  async renewSubscription(ctx:Context,accountId:string,input:z.infer<typeof subscriptionRenewal>,key:string,requestId:string){
    if(!/^[A-Za-z0-9._:-]{8,128}$/.test(key))throw bad('A valid Idempotency-Key is required.');
    return this.db.tx(async tx=>{
      await this.operator(tx,ctx);
      if(!(await this.lockPricingOperator(tx, ctx)))throw denied();
      await tx.query('SELECT id FROM landlord_accounts WHERE id=$1 FOR UPDATE',[accountId]);
      const ledgerKey=digest('platform.renew:'+accountId+':'+key),hash=digest(canonical(input));
      const prior=(await tx.query('SELECT request_hash,protected_result FROM provisioning_requests WHERE actor_user_id=$1 AND client_key=$2',[ctx.userId,ledgerKey])).rows[0];
      if(prior){if(prior.request_hash!==hash)throw conflict('This renewal request has different input.');return parseJson(prior.protected_result);}
      const dupRef=(await tx.query('SELECT id FROM subscription_payment_references WHERE account_id=$1 AND payment_reference=$2',[accountId,input.paymentReference])).rows[0];
      if(dupRef)throw conflict('This payment reference has already been recorded for this account.');
      const current=await accountPlan(tx,accountId,true);this.version(current.version,input.version);
      const targetPlanId=input.planId ?? current.planId;
      const plan=(await tx.query('SELECT * FROM plans WHERE id=$1 LOCK IN SHARE MODE',[targetPlanId])).rows[0];
      if (!plan || (!plan.is_active && plan.id!==current.planId)) throw bad('Choose an active plan.');
      const samePlan=plan.id===current.planId;
      const override=input.unitLimitOverride === undefined ? (samePlan ? current.unitLimitOverride : null) : input.unitLimitOverride;
      const limit=override ?? plan.unit_limit;
      if(limit!==null && current.usage>limit)throw new Problem(409,'PLAN_LIMIT_TOO_SMALL',
        `Current usage exceeds the proposed limit by ${current.usage-limit} ${current.usage-limit === 1 ? 'room' : 'rooms'}. Archive rooms or set a sufficient override.`);
      const interval=input.billingInterval ?? (current.billingInterval as 'monthly'|'yearly') ?? 'monthly';
      const catalogPrice=interval==='yearly' ? plan.price_yearly : plan.price_monthly;
      const amount=input.amount ?? (catalogPrice !== null ? Number(catalogPrice) : null);
      if(amount===null)throw bad('Specify the agreed amount for a contact-only plan.');
      const unitSql=interval==='yearly' ? 'YEAR' : 'MONTH';
      const dates=(await tx.query(
        `SELECT CASE WHEN $1='active' AND $2>UTC_TIMESTAMP(6) THEN $2 ELSE UTC_TIMESTAMP(6) END AS period_start,
                DATE_ADD(CASE WHEN $1='active' AND $2>UTC_TIMESTAMP(6) THEN $2 ELSE UTC_TIMESTAMP(6) END, INTERVAL 1 ${unitSql}) AS period_end`,
        [current.status, (current.endsAt ?? new Date().toISOString()).replace('T',' ').replace('Z','')]
      )).rows[0];
      await tx.query(
        `INSERT INTO subscription_payment_references(account_id,plan_id,actor_user_id,payment_reference,request_id,amount,currency,period_start,period_end)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [accountId,plan.id,ctx.userId,input.paymentReference,requestId,amount,plan.currency,dates.period_start,dates.period_end]
      );
      await tx.query(
        `UPDATE account_subscriptions SET plan_id=$2,access_kind='active',status='active',starts_at=$3,ends_at=$4,
           current_period_end=$4,billing_interval=$5,price_at_signup=$6,snapshot_currency=$7,unit_limit_override=$8,
           is_test_backfill=0,assigned_by=$9,version=version+1 WHERE account_id=$1`,
        [accountId,plan.id,dates.period_start,dates.period_end,interval,amount,plan.currency,override,ctx.userId]
      );
      await tx.query(
        `INSERT INTO account_subscription_events(account_id,plan_id,access_kind,starts_at,ends_at,actor_user_id,reason,request_id)
         VALUES($1,$2,'active',$3,$4,$5,$6,$7)`,
        [accountId,plan.id,dates.period_start,dates.period_end,ctx.userId,input.reason ?? ('Payment ref: '+input.paymentReference),requestId]
      );
      const data=await accountPlan(tx,accountId,true);
      await tx.query(
        `INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,old_value,new_value,request_id)
         VALUES('manual',$1,'subscription',$2,'renewal',$3,$4,$5)`,
        [ctx.userId,accountId,JSON.stringify({status:current.status,endsAt:current.endsAt,planId:current.planId}),JSON.stringify({status:data.status,endsAt:data.endsAt,planId:data.planId,paymentReference:input.paymentReference,amount,currency:plan.currency}),requestId]
      );
      await tx.query('INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',[ctx.userId,'account.subscription_renewed',ctx.familyId,requestId]);
      await tx.query('INSERT INTO provisioning_requests(actor_user_id,client_key,request_hash,protected_result) VALUES($1,$2,$3,$4)',[ctx.userId,ledgerKey,hash,JSON.stringify(data)]);
      return data;
    },accountId);
  }
  async sendSupport(ctx: Context, message: string, key: string, requestId: string, subject = 'General support') {
    return this.cmd.run(ctx, requestId, 'support.send', key, subject === 'General support' ? { message } : { message, subject },
      async (tx) => { await this.landlord(tx, ctx); },
      async (tx) => {
        const sender = (await tx.query('SELECT display_name,normalized_login FROM users WHERE id=$1', [ctx.userId])).rows[0];
        const row = (await tx.query(
          'INSERT INTO support_messages(account_id,sender_id,sender_name,sender_email,message) VALUES($1,$2,$3,$4,$5) RETURNING id,created_at AS "createdAt"',
          [ctx.accountId, ctx.userId, sender.display_name, sender.normalized_login, message],
        )).rows[0];
        const ticket = (await tx.query(
          'INSERT INTO support_tickets(account_id,message_id,subject) VALUES($1,$2,$3) RETURNING ticket_number::text AS "ticketNumber"',
          [ctx.accountId, row.id, subject],
        )).rows[0];
        return { data: {...row, ...ticket}, action: 'support.message_sent', targetType: 'support_message', targetId: row.id,
          safeChange: { messageLength: message.length } };
      }, 201);
  }
  async supportInbox(ctx: Context, after: string | undefined, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const rows =
        tx.dialect === 'mariadb'
          ? (
              await tx.query(
                `SELECT m.id,m.account_id AS "accountId",a.name AS "accountName",m.sender_name AS "senderName",m.sender_email AS "senderEmail",
                   m.message,m.created_at AS "createdAt",CAST(t.ticket_number AS CHAR) AS "ticketNumber",t.subject,t.status,t.version,t.reply_count AS "replyCount"
                 FROM support_messages m
                 JOIN landlord_accounts a ON a.id=m.account_id
                 JOIN support_ticket_state t ON t.account_id=m.account_id AND t.message_id=m.id
                 WHERE NOT t.deleted AND ($1 IS NULL OR (m.created_at,m.id) < (SELECT c.created_at,c.id FROM support_messages c WHERE c.id=$1))
                 ORDER BY m.created_at DESC,m.id DESC LIMIT 100`,
                [after ?? null],
              )
            ).rows
          : (
              await tx.query(
                'SELECT id,account_id AS "accountId",account_name AS "accountName",sender_name AS "senderName",sender_email AS "senderEmail",message,created_at AS "createdAt",ticket_number AS "ticketNumber",subject,status,version,reply_count AS "replyCount" FROM platform_support_inbox($1,$2,$3,$4)',
                [ctx.userId, ctx.familyId, ctx.authVersion, after ?? null],
              )
            ).rows;
      await tx.query('INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'platform.support_viewed', ctx.familyId, requestId]);
      return { items: rows, nextAfter: rows.length === 100 ? rows.at(-1)!.id : null };
    });
  }
  async landlordSupportMessages(ctx: Context, after?: string) {
    return this.db.tx(async (tx) => {
      const account = await this.landlord(tx, ctx);
      const rows = (await tx.query(
        `SELECT m.id,m.account_id AS "accountId",$3::text AS "accountName",m.sender_name AS "senderName",m.sender_email AS "senderEmail",m.message,m.created_at AS "createdAt",
          t.ticket_number::text AS "ticketNumber",t.subject,t.status,t.version,t.reply_count AS "replyCount"
         FROM support_messages m JOIN support_ticket_state t ON t.account_id=m.account_id AND t.message_id=m.id
         WHERE m.account_id=$1 AND NOT t.deleted AND ($2::uuid IS NULL OR (m.created_at,m.id)<(
           SELECT c.created_at,c.id FROM support_messages c WHERE c.account_id=$1 AND c.id=$2))
         ORDER BY m.created_at DESC,m.id DESC LIMIT 100`,
        [ctx.accountId, after ?? null, account.name],
      )).rows;
      return { items: rows, nextAfter: rows.length === 100 ? rows.at(-1)!.id : null };
    }, ctx.accountId);
  }
  private async supportTarget(ctx: Context, messageId: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      const account =
        tx.dialect === 'mariadb'
          ? (await tx.query('SELECT account_id AS id FROM support_messages WHERE id=$1', [messageId])).rows[0]?.id
          : (await tx.query('SELECT platform_support_account($1,$2,$3,$4) AS id',
              [ctx.userId, ctx.familyId, ctx.authVersion, messageId])).rows[0]?.id;
      if (!account) throw missing();
      return account as string;
    });
  }
  async supportReplies(ctx: Context, messageId: string, after: string | undefined, platform: boolean, requestId: string) {
    const accountId = platform ? await this.supportTarget(ctx, messageId) : ctx.accountId;
    return this.db.tx(async (tx) => {
      if (platform) await this.operator(tx, ctx);
      else await this.landlord(tx, ctx);
      const parent = await tx.query('SELECT message_id FROM support_ticket_state WHERE account_id=$1 AND message_id=$2 AND NOT deleted', [accountId, messageId]);
      if (!parent.rowCount) throw missing();
      const rows = (await tx.query(
        `SELECT id,support_message_id AS "messageId",responder_name AS "responderName",message,created_at AS "createdAt"
         FROM support_replies WHERE account_id=$1 AND support_message_id=$2 AND ($3::uuid IS NULL OR (created_at,id)<(
           SELECT c.created_at,c.id FROM support_replies c WHERE c.account_id=$1 AND c.support_message_id=$2 AND c.id=$3))
         ORDER BY created_at DESC,id DESC LIMIT 100`,
        [accountId, messageId, after ?? null],
      )).rows;
      if (platform) await tx.query('INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'platform.support_replies_viewed', ctx.familyId, requestId]);
      return { items: rows, nextAfter: rows.length === 100 ? rows.at(-1)!.id : null };
    }, accountId);
  }
  async replySupport(ctx: Context, messageId: string, message: string, key: string, requestId: string) {
    messageId = messageId.toLowerCase();
    const accountId = await this.supportTarget(ctx, messageId);
    const scoped = { ...ctx, accountId };
    return this.cmd.run(scoped, requestId, 'support.reply:' + messageId, key, { message },
      async (tx) => {
        await this.operator(tx, ctx);
        await this.lockSupportTicket(tx, messageId);
        if (!(await tx.query('SELECT message_id FROM support_ticket_state WHERE account_id=$1 AND message_id=$2 AND NOT deleted', [accountId, messageId])).rowCount) throw missing();
      },
      async (tx) => {
        const responder = (await tx.query('SELECT display_name FROM users WHERE id=$1', [ctx.userId])).rows[0];
        const row = (await tx.query(
          'INSERT INTO support_replies(account_id,support_message_id,responder_id,responder_name,message) VALUES($1,$2,$3,$4,$5) RETURNING id,created_at AS "createdAt"',
          [accountId, messageId, ctx.userId, responder.display_name, message],
        )).rows[0];
        const ticket = (await tx.query('SELECT status,version FROM support_ticket_state WHERE account_id=$1 AND message_id=$2', [accountId, messageId])).rows[0];
        if (ticket.status === 'pending') await tx.query(
          "INSERT INTO support_ticket_events(account_id,message_id,version,status,actor_id) VALUES($1,$2,$3,'in_progress',$4)",
          [accountId, messageId, ticket.version + 1, ctx.userId],
        );
        const state = (await tx.query('SELECT status,version,reply_count AS "replyCount" FROM support_ticket_state WHERE account_id=$1 AND message_id=$2', [accountId, messageId])).rows[0];
        return { data: {...row, ...state}, action: 'support.reply_sent', targetType: 'support_reply', targetId: row.id,
          safeChange: { messageId, messageLength: message.length } };
      }, 201);
  }
  private async lockSupportTicket(tx: SqlClient, messageId: string) {
    await tx.lock(71823, messageId);
  }
  async changeSupportTicket(ctx: Context, messageId: string, expectedVersion: number,
    status: 'pending' | 'in_progress' | 'solved' | undefined, deleted: boolean, key: string, requestId: string) {
    messageId = messageId.toLowerCase();
    const accountId = await this.supportTarget(ctx, messageId);
    return this.cmd.run({...ctx, accountId}, requestId, 'support.' + (deleted ? 'delete:' : 'status:') + messageId,
      key, {version: expectedVersion, ...(deleted ? {} : {status})}, async tx => {
        await this.operator(tx, ctx);
        await this.lockSupportTicket(tx, messageId);
        if (!(await tx.query('SELECT message_id FROM support_ticket_state WHERE account_id=$1 AND message_id=$2', [accountId, messageId])).rowCount) throw missing();
      }, async tx => {
        const current = (await tx.query('SELECT status,version,deleted FROM support_ticket_state WHERE account_id=$1 AND message_id=$2', [accountId, messageId])).rows[0];
        if (current.deleted) throw missing();
        this.version(current.version, expectedVersion);
        const nextStatus = status ?? current.status;
        await tx.query('INSERT INTO support_ticket_events(account_id,message_id,version,status,deleted,actor_id) VALUES($1,$2,$3,$4,$5,$6)',
          [accountId, messageId, current.version + 1, nextStatus, deleted, ctx.userId]);
        return {data: {id: messageId, status: nextStatus, version: current.version + 1, deleted},
          action: deleted ? 'support.ticket_deleted' : 'support.ticket_status_changed', targetType: 'support_message', targetId: messageId,
          safeChange: {status: nextStatus, deleted, version: current.version + 1}};
      });
  }
  private async actor(tx: SqlClient, ctx: Context) {
    const r = await tx.query(
      "SELECT u.id FROM users u JOIN session_families f ON f.user_id=u.id WHERE u.id=$1 AND u.status='active' AND u.credential_state='ready' AND u.auth_version=$2 AND f.id=$3 AND f.revoked_at IS NULL AND f.expires_at>now() FOR SHARE OF u,f",
      [ctx.userId, ctx.authVersion, ctx.familyId],
    );
    if (!r.rowCount) throw unauthorized();
  }
  private async operator(tx: SqlClient, ctx: Context) {
    await this.actor(tx, ctx);
    if (
      !(
        await tx.query(
          "SELECT user_id FROM platform_operator_grants WHERE user_id=$1 AND permission_code='accounts.provision' AND state='active'",
          [ctx.userId],
        )
      ).rowCount
    )
      throw denied();
  }
  private async root(tx: SqlClient, ctx: Context, write = false) {
    if (!ctx.accountId) throw denied();
    const a = (
      await tx.query(
        "SELECT * FROM landlord_accounts WHERE id=$1 AND state='active'" +
          (write ? ' FOR UPDATE' : ' FOR SHARE'),
        [ctx.accountId],
      )
    ).rows[0];
    if (!a) throw missing();
    await this.actor(tx, ctx);
    await this.policy.principal(tx, ctx);
    return a;
  }
  private async landlord(tx: SqlClient, ctx: Context) {
    const a = await this.root(tx, ctx, true);
    if (
      ctx.contextType !== 'membership' ||
      (!ctx.isSuperAdmin && (ctx.role !== 'landlord' || a.principal_user_id !== ctx.userId))
    )
      throw denied();
    return a;
  }
  private async partiesAllowed(tx: SqlClient, ctx: Context, write = false) {
    const a = await this.root(tx, ctx, write);
    if (ctx.isSuperAdmin || (ctx.role === 'landlord' && a.principal_user_id === ctx.userId)) return a;
    if (
      ctx.contextType !== 'membership' ||
      !(await tx
        .query(
          'SELECT 1 FROM membership_grants WHERE account_id=$1 AND membership_id=$2 AND resource_id IS NULL AND permission_code=ANY($3::text[])',
          [
            ctx.accountId,
            ctx.contextId,
            write ? ['ownership.manage'] : ['ownership.read', 'ownership.manage'],
          ],
        )
        .then((r) => r.rowCount))
    )
      throw denied();
    return a;
  }
  private version(actual: number, expected: number) {
    if (actual !== expected)
      throw new Problem(412, 'STALE_VERSION', 'Reload the record before making this change.');
  }
  async identity(tx: SqlClient, email: string, name: string, hash: string) {
    await tx.lock(92371, 'account-identity:' + email);
    const old = (
      await tx.query('SELECT id,credential_state,status FROM users WHERE normalized_login=$1', [
        email,
      ])
    ).rows[0];
    if (old) {
      if (old.status !== 'active')
        throw conflict('The intended recipient cannot currently accept an invitation.');
      return old;
    }
    return (
      await tx.query(
        "INSERT INTO users(normalized_login,display_name,password_hash,credential_state) VALUES($1,$2,$3,'invited') RETURNING id,credential_state,status",
        [email, name, hash],
      )
    ).rows[0];
  }
  private async validateGrants(
    tx: SqlClient,
    account: string,
    role: string,
    grants: Grant[],
    partyId: string | null = null,
  ) {
    const seen = new Set<string>();
    if (role === 'coowner') {
      if (!partyId || !grants.length)
        throw bad('Co-owner access requires an ownership party and explicit building permissions.');
      if (
        !(
          await tx.query(
            "SELECT id FROM ownership_parties WHERE account_id=$1 AND id=$2 AND state='active' FOR SHARE",
            [account, partyId],
          )
        ).rowCount
      )
        throw missing();
    } else if (partyId)
      throw bad('An ownership-party access link is only used for an explicitly invited co-owner.');
    for (const grant of grants) {
      const key = grant.permission + ':' + grant.resourceId;
      if (seen.has(key)) throw bad('Duplicate permissions are not allowed.');
      seen.add(key);
      if (
        (grant.permission.startsWith('tenants.') ||
          grant.permission.startsWith('leases.') ||
          grant.permission.startsWith('invoices.') ||
          grant.permission === 'moveouts.manage') &&
        role === 'coowner'
      )
        throw bad('Co-owners cannot receive tenant record or identity permissions.');
      if (grant.resourceId) {
        const parent = (
          await tx.query(
            "SELECT parent_kind FROM protected_resources WHERE account_id=$1 AND id=$2 AND state='active' FOR SHARE",
            [account, grant.resourceId],
          )
        ).rows[0];
        if (!parent) throw missing();
        if (
          role === 'coowner' &&
          (parent.parent_kind !== 'property' ||
            !['files.read', 'properties.read', 'reports.read', 'reports.export'].includes(
              grant.permission,
            ))
        )
          throw bad(
            'Co-owner access must be read-only and restricted to explicitly selected buildings.',
          );
        if (
          ['properties.read', 'properties.manage', 'ownership.activate'].includes(
            grant.permission,
          ) &&
          (parent.parent_kind !== 'property' ||
            !(
              await tx.query(
                "SELECT id FROM properties WHERE account_id=$1 AND id=$2 AND state<>'archived'",
                [account, grant.resourceId],
              )
            ).rowCount)
        )
          throw bad('Select an actual active or draft property.');
        if (
          grant.permission.startsWith('tenants.') &&
          (parent.parent_kind !== 'tenant' ||
            !(
              await tx.query(
                'SELECT id FROM tenants WHERE account_id=$1 AND id=$2 AND archived_at IS NULL',
                [account, grant.resourceId],
              )
            ).rowCount)
        )
          throw bad('Select an actual tenant record.');
        if (
          (grant.permission.startsWith('leases.') || grant.permission === 'moveouts.manage') &&
          !(
            (parent.parent_kind === 'property' &&
              (
                await tx.query(
                  "SELECT 1 FROM properties WHERE account_id=$1 AND id=$2 AND state<>'archived'",
                  [account, grant.resourceId],
                )
              ).rowCount) ||
            (parent.parent_kind === 'lease' &&
              (
                await tx.query(
                  "SELECT 1 FROM leases WHERE account_id=$1 AND id=$2 AND state<>'cancelled'",
                  [account, grant.resourceId],
                )
              ).rowCount)
          )
        )
          throw bad('Select an actual property or lease for lease permissions.');
        if (
          grant.permission.startsWith('invoices.') &&
          !(
            (parent.parent_kind === 'property' &&
              (
                await tx.query(
                  "SELECT 1 FROM properties WHERE account_id=$1 AND id=$2 AND state<>'archived'",
                  [account, grant.resourceId],
                )
              ).rowCount) ||
            (parent.parent_kind === 'lease' &&
              (
                await tx.query(
                  "SELECT 1 FROM leases WHERE account_id=$1 AND id=$2 AND state='active'",
                  [account, grant.resourceId],
                )
              ).rowCount)
          )
        )
          throw bad('Invoice permissions require an actual building or committed lease.');
        if (['audit.read', 'ownership.read', 'ownership.manage'].includes(grant.permission))
          throw bad('This permission is account-scoped.');
      } else if (
        role !== 'landlord' &&
        ['files.read', 'files.upload', 'files.identity'].includes(grant.permission)
      )
        throw bad('Select a parent record for staff file permissions.');
      if (role === 'coowner' && !grant.resourceId)
        throw bad('Co-owner access cannot cover the entire account.');
    }
  }
  private async installGrants(tx: SqlClient, account: string, member: string, grants: Grant[]) {
    await tx.query('DELETE FROM membership_grants WHERE account_id=$1 AND membership_id=$2', [
      account,
      member,
    ]);
    for (const g of grants)
      await tx.query(
        'INSERT INTO membership_grants(account_id,membership_id,permission_code,resource_id) VALUES($1,$2,$3,$4)',
        [account, member, g.permission, g.resourceId],
      );
  }
  private async invitation(
    tx: SqlClient,
    account: string,
    member: string,
    to: string,
    email: string,
    role: string,
    grants: Grant[],
    by: string,
    raw: string,
  ) {
    await tx.query(
      "UPDATE account_invitations SET state='revoked',revoked_at=now(),version=version+1 WHERE account_id=$1 AND to_user_id=$2 AND state='pending'",
      [account, to],
    );
    const id = randomUUID(),
      expires = new Date(Date.now() + this.c.INVITATION_TTL_HOURS * 3600000);
    await tx.query(
      'INSERT INTO account_invitations(id,account_id,membership_id,to_user_id,role_code,email_ciphertext,recipient_lookup,token_hash,grants,expires_at,invited_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [
        id,
        account,
        member,
        to,
        role,
        encrypt(email, this.c),
        tokenHash('recipient:' + email, this.c),
        tokenHash('invitation:' + raw, this.c),
        JSON.stringify(grants),
        expires,
        by,
      ],
    );
    await tx.query(
      'INSERT INTO invitation_deliveries(account_id,invitation_id,encrypted_payload,transport_code) VALUES($1,$2,$3,$4)',
      [
        account,
        id,
        encrypt(JSON.stringify({ email, token: raw, invitationId: id }), this.c),
        this.c.INVITATION_TRANSPORT,
      ],
    );
    return { id, state: 'pending', expiresAt: expires.toISOString() };
  }
  async platformList(ctx: Context, after?: string) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      return (
        await tx.query(
          'SELECT a.id,a.name,a.state,a.version,u.display_name AS "principalName",u.normalized_login AS "principalEmail",a.default_currency AS currency,a.timezone FROM landlord_accounts a JOIN users u ON u.id=a.principal_user_id WHERE ($1::uuid IS NULL OR a.id>$1::uuid) ORDER BY a.id LIMIT 100',
          [after ?? null],
        )
      ).rows;
    });
  }
  async provision(ctx: Context, input: Provision, key: string, requestId: string) {
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw bad('A valid Idempotency-Key is required.');
    const secretHash = await passwordHash(opaque()),
      raw = opaque();
    const result = await this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      await tx.lock(67415, 'provision:' + ctx.userId + ':' + key);
      const ledgerKey = digest('platform.accounts.create:' + key);
      const prior = (
        await tx.query(
          'SELECT request_hash,protected_result FROM provisioning_requests WHERE actor_user_id=$1 AND client_key=$2',
          [ctx.userId, ledgerKey],
        )
      ).rows[0];
      const hash = digest(canonical(input));
      if (prior) {
        if (prior.request_hash !== hash)
          throw conflict('This provisioning key has different input.');
        return parseJson(prior.protected_result);
      }
      if (
        !(await tx.query('SELECT code FROM currencies WHERE code=$1', [input.defaultCurrency]))
          .rowCount
      )
        throw bad('Choose a configured currency.');
      const user = await this.identity(tx, input.principalEmail, input.principalName, secretHash),
        account = randomUUID(),
        member = randomUUID(),
        party = randomUUID();
      await tx.query(
        "INSERT INTO landlord_accounts(id,principal_user_id,name,state,default_currency,timezone,locale) VALUES($1,$2,$3,'draft',$4,$5,$6)",
        [account, user.id, input.name, input.defaultCurrency, input.timezone, input.locale],
      );
      const trial=await startTrial(tx,account,input.planId,input.billingInterval);
      await tx.query("INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,new_value,request_id) VALUES('manual',$1,'subscription',$2,'trial',$3,$4)",[ctx.userId,account,JSON.stringify(trial),requestId]);
      await tx.query("SELECT set_config('app.account_id',$1,true)", [account]);
      await tx.query(
        'INSERT INTO ownership_parties(id,account_id,party_type,legal_name,email) VALUES($1,$2,$3,$4,$5)',
        [party, account, input.partyType, input.landlordLegalName, input.principalEmail],
      );
      await tx.query('UPDATE landlord_accounts SET landlord_party_id=$2 WHERE id=$1', [
        account,
        party,
      ]);
      await tx.query(
        "INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,'landlord','invited')",
        [member, account, user.id],
      );
      for (const [policy, value] of [
        ['R-02', { landlordOwnConfirmation: true, reasonRequired: true, staffSelfApproval: false }],
        ['R-04', { staffApproval: 'landlord', delegationEnabled: false }],
      ] as const)
        await tx.query(
          `INSERT INTO account_policy_versions(account_id,policy_key,${tx.dialect === 'mariadb' ? 'value_json' : 'value'}) VALUES($1,$2,$3)`,
          [account, policy, JSON.stringify(value)],
        );
      const grants = [
        'foundation.read',
        'files.read',
        'files.upload',
        'files.identity',
        'audit.read',
        'ownership.read',
        'ownership.manage',
      ].map((permission) => ({ permission, resourceId: null })) as Grant[];
      const invite = await this.invitation(
        tx,
        account,
        member,
        user.id,
        input.principalEmail,
        'landlord',
        grants,
        ctx.userId,
        raw,
      );
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'account.provisioned', ctx.familyId, requestId],
      );
      await tx.query(
        'INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          account,
          ctx.userId,
          'account.provisioned',
          'account',
          account,
          requestId,
          JSON.stringify({ state: 'draft', principalAcceptanceRequired: true }),
        ],
      );
      const data = {
        id: account,
        name: input.name,
        state: 'draft',
        version: 1,
        invitation: invite,
      };
      await tx.query(
        'INSERT INTO provisioning_requests(actor_user_id,client_key,request_hash,protected_result) VALUES($1,$2,$3,$4)',
        [ctx.userId, ledgerKey, hash, JSON.stringify(data)],
      );
      return data;
    });
    await this.deliverInvitations().catch(() => {});
    return this.principalSetupLink(ctx, result);
  }

  // Reveal only on an authorized provisioning/reissue response. Keep bearer links
  // out of account lists, audit events and the persisted idempotency result.
  private async principalSetupLink(
    ctx: Context,
    result: { id: string; invitation: { id: string; expiresAt: string } },
  ) {
    return this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      await tx.query("SELECT set_config('app.account_id',$1,true)", [result.id]);
      const delivery = (await tx.query(
        "SELECT d.encrypted_payload FROM invitation_deliveries d JOIN account_invitations i ON i.id=d.invitation_id AND i.account_id=d.account_id WHERE i.account_id=$1 AND i.id=$2 AND i.role_code='landlord' AND i.state='pending' AND i.expires_at>now() LIMIT 1",
        [result.id, result.invitation.id],
      )).rows[0];
      const payload = delivery ? JSON.parse(decrypt(delivery.encrypted_payload, this.c)) : null;
      return {
        ...result,
        invitation: {
          ...result.invitation,
          setupUrl: payload ? this.c.WEB_ORIGIN + '/invitation#token=' + payload.token : null,
        },
      };
    }, result.id);
  }

  async capabilities(ctx: Context) {
    return this.db.tx(async (tx) => {
      const a = await this.root(tx, ctx);
      const owner = Boolean(ctx.isSuperAdmin) || (ctx.role === 'landlord' && a.principal_user_id === ctx.userId);
      const grants = (
        await tx.query(
          'SELECT permission_code AS permission,resource_id AS "resourceId" FROM membership_grants WHERE account_id=$1 AND membership_id=$2',
          [ctx.accountId, ctx.contextId],
        )
      ).rows;
      return {
        manageMembers: owner,
        readParties:
          owner ||
          grants.some(
            (g) => !g.resourceId && ['ownership.read', 'ownership.manage'].includes(g.permission),
          ),
        manageParties:
          owner || grants.some((g) => !g.resourceId && g.permission === 'ownership.manage'),
        grants,
      };
    }, ctx.accountId);
  }
  async platformResend(
    ctx: Context,
    account: string,
    version: number,
    key: string,
    requestId: string,
  ) {
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw bad('A valid Idempotency-Key is required.');
    const raw = opaque();
    const data = await this.db.tx(async (tx) => {
      await this.operator(tx, ctx);
      await tx.lock(67415, 'platform-resend:' + ctx.userId + ':' + key);
      const clientKey = digest('platform.accounts.resend:' + key),
        hash = digest(canonical({ account, version }));
      const old = (
        await tx.query(
          'SELECT request_hash,protected_result FROM provisioning_requests WHERE actor_user_id=$1 AND client_key=$2',
          [ctx.userId, clientKey],
        )
      ).rows[0];
      if (old) {
        if (old.request_hash !== hash) throw conflict('This key has different input.');
        return parseJson(old.protected_result);
      }
      const root = (
        await tx.query("SELECT * FROM landlord_accounts WHERE id=$1 AND state='draft' FOR UPDATE", [
          account,
        ])
      ).rows[0];
      if (!root) throw missing();
      this.version(root.version, version);
      await tx.query("SELECT set_config('app.account_id',$1,true)", [account]);
      const invitation = (
        await tx.query(
          "SELECT * FROM account_invitations WHERE account_id=$1 AND role_code='landlord' AND state='pending' FOR UPDATE",
          [account],
        )
      ).rows[0];
      if (!invitation) throw missing();
      const next = await this.invitation(
        tx,
        account,
        invitation.membership_id,
        invitation.to_user_id,
        decrypt(invitation.email_ciphertext, this.c),
        'landlord',
        invitation.grants,
        ctx.userId,
        raw,
      );
      await tx.query('UPDATE landlord_accounts SET version=version+1 WHERE id=$1', [account]);
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,session_id,request_id) VALUES($1,$2,$3,$4)',
        [ctx.userId, 'account.principal_invitation_reissued', ctx.familyId, requestId],
      );
      const result = { id: account, version: version + 1, invitation: next };
      await tx.query(
        'INSERT INTO provisioning_requests(actor_user_id,client_key,request_hash,protected_result) VALUES($1,$2,$3,$4)',
        [ctx.userId, clientKey, hash, JSON.stringify(result)],
      );
      return result;
    }, account);
    await this.deliverInvitations().catch(() => {});
    return this.principalSetupLink(ctx, data);
  }
  async profile(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.root(tx, ctx);
      return (
        await tx.query(
          'SELECT id,name,state,default_currency AS "defaultCurrency",timezone,locale,version,landlord_party_id AS "landlordPartyId" FROM landlord_accounts WHERE id=$1',
          [ctx.accountId],
        )
      ).rows[0];
    }, ctx.accountId);
  }
  async updateProfile(
    ctx: Context,
    input: Profile,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.cmd.run(
      ctx,
      requestId,
      'account.profile',
      key,
      { input, version },
      (tx) => this.landlord(tx, ctx),
      async (tx) => {
        const a = (
          await tx.query('SELECT version FROM landlord_accounts WHERE id=$1', [ctx.accountId])
        ).rows[0];
        this.version(a.version, version);
        if (
          !(await tx.query('SELECT code FROM currencies WHERE code=$1', [input.defaultCurrency]))
            .rowCount
        )
          throw bad('Choose a configured currency.');
        const row =
          tx.dialect === 'mariadb'
            ? (await tx.query(
                'UPDATE landlord_accounts SET name=$2,default_currency=$3,timezone=$4,locale=$5,version=version+1 WHERE id=$1',
                [ctx.accountId, input.name, input.defaultCurrency, input.timezone, input.locale],
              ),
              (await tx.query('SELECT id,name,version FROM landlord_accounts WHERE id=$1', [ctx.accountId])).rows[0])
            : (
                await tx.query(
                  'UPDATE landlord_accounts SET name=$2,default_currency=$3,timezone=$4,locale=$5,version=version+1 WHERE id=$1 RETURNING id,name,version',
                  [ctx.accountId, input.name, input.defaultCurrency, input.timezone, input.locale],
                )
              ).rows[0];
        return {
          data: row,
          action: 'account.profile_updated',
          targetType: 'account',
          targetId: row.id,
          safeChange: { fields: Object.keys(input), previousVersion: version },
        };
      },
    );
  }
  async members(ctx: Context, after?: string) {
    return this.db.tx(async (tx) => {
      await this.landlord(tx, ctx);
      const rows = (
        await tx.query(
          'SELECT m.id,m.role_code AS role,m.state,m.grant_version AS version,m.ownership_party_id AS "ownershipPartyId",u.display_name AS "displayName",u.normalized_login AS email FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.account_id=$1 AND ($2::uuid IS NULL OR m.id>$2::uuid) ORDER BY m.id LIMIT 100',
          [ctx.accountId, after ?? null],
        )
      ).rows;
      for (const row of rows)
        row.grants = (
          await tx.query(
            'SELECT permission_code AS permission,resource_id AS "resourceId" FROM membership_grants WHERE account_id=$1 AND membership_id=$2 ORDER BY permission_code,resource_id',
            [ctx.accountId, row.id],
          )
        ).rows;
      return rows;
    }, ctx.accountId);
  }
  async invitations(ctx: Context, after?: string) {
    return this.db.tx(async (tx) => {
      await this.landlord(tx, ctx);
      return (
        await tx.query(
          'SELECT id,role_code AS role,state,expires_at AS "expiresAt",email_ciphertext,version FROM account_invitations WHERE account_id=$1 AND ($2::uuid IS NULL OR id>$2::uuid) ORDER BY id LIMIT 100',
          [ctx.accountId, after ?? null],
        )
      ).rows.map((row) => ({
        id: row.id,
        role: row.role,
        state:
          row.state === 'pending' && new Date(row.expiresAt).getTime() <= Date.now()
            ? 'expired'
            : row.state,
        expiresAt: row.expiresAt,
        version: row.version,
        email: decrypt(row.email_ciphertext, this.c),
      }));
    }, ctx.accountId);
  }
  async invite(ctx: Context, input: Invite, key: string, requestId: string) {
    const hash = await passwordHash(opaque()),
      raw = opaque();
    const result = await this.cmd.run(
      ctx,
      requestId,
      'account.invite',
      key,
      input,
      (tx) => this.landlord(tx, ctx),
      async (tx) => {
        await this.validateGrants(
          tx,
          ctx.accountId!,
          input.role,
          input.grants,
          input.ownershipPartyId,
        );
        const user = await this.identity(tx, input.email, input.displayName, hash);
        if (user.id === ctx.userId) throw bad('The principal landlord already has access.');
        let m = (
          await tx.query(
            'SELECT * FROM memberships WHERE account_id=$1 AND user_id=$2 FOR UPDATE',
            [ctx.accountId, user.id],
          )
        ).rows[0];
        if (m && m.state !== 'revoked')
          throw conflict('This person already has an active membership or invitation.');
        if (m)
          await tx.query(
            "UPDATE memberships SET role_code=$3,state='invited',grant_version=grant_version+1,revoked_at=NULL,ownership_party_id=$4 WHERE account_id=$1 AND id=$2",
            [ctx.accountId, m.id, input.role, input.ownershipPartyId],
          );
        else
          m = (
            await tx.query(
              "INSERT INTO memberships(account_id,user_id,role_code,state,ownership_party_id) VALUES($1,$2,$3,'invited',$4) RETURNING id",
              [ctx.accountId, user.id, input.role, input.ownershipPartyId],
            )
          ).rows[0];
        const invitation = await this.invitation(
          tx,
          ctx.accountId!,
          m.id,
          user.id,
          input.email,
          input.role,
          input.grants,
          ctx.userId,
          raw,
        );
        return {
          data: { ...invitation, membershipId: m.id },
          action: 'membership.invited',
          targetType: 'membership',
          targetId: m.id,
          safeChange: { role: input.role, grantCount: input.grants.length },
        };
      },
      201,
    );
    await this.deliverInvitations().catch(() => {});
    return result;
  }
  async memberAccess(
    ctx: Context,
    id: string,
    role: string | undefined,
    grants: Grant[],
    partyId: string | null | undefined,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.cmd.run(
      ctx,
      requestId,
      'membership.access:' + id,
      key,
      {
        id,
        role: role ?? null,
        grants,
        partyId: partyId === undefined ? 'unchanged' : partyId,
        version,
      },
      (tx) => this.landlord(tx, ctx),
      async (tx) => {
        const member = (
          await tx.query('SELECT * FROM memberships WHERE account_id=$1 AND id=$2 FOR UPDATE', [
            ctx.accountId,
            id,
          ])
        ).rows[0];
        if (!member) throw missing();
        if (member.role_code === 'landlord') throw denied();
        if (member.state !== 'active') throw conflict('Only an active membership can be changed.');
        this.version(member.grant_version, version);
        const previousGrants = (
          await tx.query(
            'SELECT permission_code AS permission,resource_id AS "resourceId" FROM membership_grants WHERE account_id=$1 AND membership_id=$2',
            [ctx.accountId, id],
          )
        ).rows;
        const nextRole = role ?? member.role_code,
          nextParty = partyId === undefined ? member.ownership_party_id : partyId;
        await this.validateGrants(tx, ctx.accountId!, nextRole, grants, nextParty);
        await this.installGrants(tx, ctx.accountId!, id, grants);
        const data =
          tx.dialect === 'mariadb'
            ? (await tx.query(
                'UPDATE memberships SET role_code=$3,ownership_party_id=$4,grant_version=grant_version+1 WHERE account_id=$1 AND id=$2',
                [ctx.accountId, id, nextRole, nextParty],
              ),
              (await tx.query('SELECT id,grant_version AS version FROM memberships WHERE account_id=$1 AND id=$2', [ctx.accountId, id])).rows[0])
            : (
                await tx.query(
                  'UPDATE memberships SET role_code=$3,ownership_party_id=$4,grant_version=grant_version+1 WHERE account_id=$1 AND id=$2 RETURNING id,grant_version AS version',
                  [ctx.accountId, id, nextRole, nextParty],
                )
              ).rows[0];
        return {
          data,
          action: 'membership.access_changed',
          targetType: 'membership',
          targetId: id,
          safeChange: {
            previousRole: member.role_code,
            role: nextRole,
            previousGrants,
            grants,
            previousVersion: version,
          },
        };
      },
    );
  }
  async revoke(
    ctx: Context,
    id: string,
    reason: string,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.cmd.run(
      ctx,
      requestId,
      'membership.revoke:' + id,
      key,
      { id, reason, version },
      (tx) => this.landlord(tx, ctx),
      async (tx) => {
        const member = (
          await tx.query('SELECT * FROM memberships WHERE account_id=$1 AND id=$2 FOR UPDATE', [
            ctx.accountId,
            id,
          ])
        ).rows[0];
        if (!member) throw missing();
        if (member.role_code === 'landlord') throw denied();
        this.version(member.grant_version, version);
        if (member.state === 'revoked') throw conflict('This membership is already revoked.');
        const data =
          tx.dialect === 'mariadb'
            ? (await tx.query(
                "UPDATE memberships SET state='revoked',revoked_at=UTC_TIMESTAMP(6),grant_version=grant_version+1 WHERE account_id=$1 AND id=$2",
                [ctx.accountId, id],
              ),
              (await tx.query('SELECT id,grant_version AS version FROM memberships WHERE account_id=$1 AND id=$2', [ctx.accountId, id])).rows[0])
            : (
                await tx.query(
                  "UPDATE memberships SET state='revoked',revoked_at=now(),grant_version=grant_version+1 WHERE account_id=$1 AND id=$2 RETURNING id,grant_version AS version",
                  [ctx.accountId, id],
                )
              ).rows[0];
        await tx.query(
          "UPDATE account_invitations SET state='revoked',revoked_at=now(),version=version+1 WHERE account_id=$1 AND membership_id=$2 AND state='pending'",
          [ctx.accountId, id],
        );
        return {
          data,
          action: 'membership.revoked',
          targetType: 'membership',
          targetId: id,
          safeChange: { reason, previousVersion: version },
        };
      },
    );
  }
  async resend(ctx: Context, id: string, version: number, key: string, requestId: string) {
    const raw = opaque();
    const result = await this.cmd.run(
      ctx,
      requestId,
      'invitation.resend:' + id,
      key,
      { id, version },
      (tx) => this.landlord(tx, ctx),
      async (tx) => {
        const invitation = (
          await tx.query(
            'SELECT * FROM account_invitations WHERE account_id=$1 AND id=$2 FOR UPDATE',
            [ctx.accountId, id],
          )
        ).rows[0];
        if (!invitation) throw missing();
        this.version(invitation.version, version);
        if (invitation.state !== 'pending')
          throw conflict('Only a pending invitation can be reissued.');
        const next = await this.invitation(
          tx,
          ctx.accountId!,
          invitation.membership_id,
          invitation.to_user_id,
          decrypt(invitation.email_ciphertext, this.c),
          invitation.role_code,
          invitation.grants,
          ctx.userId,
          raw,
        );
        return {
          data: next,
          action: 'membership.invitation_reissued',
          targetType: 'membership',
          targetId: invitation.membership_id,
        };
      },
      201,
    );
    await this.deliverInvitations().catch(() => {});
    return result;
  }
  private async scopedInvitation(raw: string) {
    const hash = tokenHash('invitation:' + raw, this.c);
    const r =
      this.db.dialect === 'mariadb'
        ? await this.db.query(
            "SELECT account_id AS account FROM account_invitations WHERE token_hash=$1 AND state='pending' AND expires_at>UTC_TIMESTAMP(6) LIMIT 1",
            [hash],
          )
        : await this.db.query('SELECT invitation_scope($1) AS account', [hash]);
    if (!r.rows[0]?.account)
      throw new Problem(422, 'INVALID_INVITATION', 'Invitation is invalid or expired.');
    return r.rows[0].account as string;
  }
  async inspectInvitation(raw: string) {
    const account = await this.scopedInvitation(raw);
    return this.db.tx(async (tx) => {
      const i = (
        await tx.query(
          "SELECT i.role_code,u.credential_state,u.normalized_login,a.name FROM account_invitations i JOIN users u ON u.id=i.to_user_id JOIN landlord_accounts a ON a.id=i.account_id WHERE i.account_id=$1 AND i.token_hash=$2 AND i.state='pending' AND i.expires_at>now() AND a.state IN('draft','active')",
          [account, tokenHash('invitation:' + raw, this.c)],
        )
      ).rows[0];
      if (!i) throw new Problem(422, 'INVALID_INVITATION', 'Invitation is invalid or expired.');
      const [local, domain] = i.normalized_login.split('@');
      return {
        accountName: i.name,
        role: i.role_code,
        recipientHint: local.slice(0, 1) + '***@' + domain,
        requiresSignIn: i.credential_state === 'ready',
      };
    }, account);
  }
  async accept(
    raw: string,
    password: string | undefined,
    ctx: Context | undefined,
    requestId: string,
  ) {
    const account = await this.scopedInvitation(raw),
      hash = password ? await passwordHash(password) : null;
    return this.db.tx(async (tx) => {
      const a = (
        await tx.query(
          "SELECT * FROM landlord_accounts WHERE id=$1 AND state IN('draft','active') FOR UPDATE",
          [account],
        )
      ).rows[0];
      if (!a) throw missing();
      const i = (
        await tx.query(
          'SELECT * FROM account_invitations WHERE account_id=$1 AND token_hash=$2 FOR UPDATE',
          [account, tokenHash('invitation:' + raw, this.c)],
        )
      ).rows[0];
      if (!i || i.state !== 'pending' || new Date(i.expires_at).getTime() <= Date.now())
        throw new Problem(422, 'INVALID_INVITATION', 'Invitation is invalid or expired.');
        if(i.role_code!=='landlord')await requirePlanWrite(tx,account);
      const user = (await tx.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [i.to_user_id]))
        .rows[0];
      if (user.status !== 'active') throw denied();
      if (user.credential_state === 'ready') {
        if (!ctx || ctx.userId !== user.id) throw unauthorized();
        await this.actor(tx, ctx);
        if (password) throw bad('Use your existing password; this invitation cannot reset it.');
      } else {
        if (ctx && ctx.userId !== user.id) throw denied();
        if (!hash) throw bad('Choose a password for your new account.');
        await tx.query(
          "UPDATE users SET password_hash=$2,credential_state='ready',auth_version=auth_version+1 WHERE id=$1",
          [user.id, hash],
        );
      }
      const member = (
        await tx.query(
          "SELECT * FROM memberships WHERE account_id=$1 AND id=$2 AND user_id=$3 AND state='invited' FOR UPDATE",
          [account, i.membership_id, user.id],
        )
      ).rows[0];
      if (!member || member.role_code !== i.role_code)
        throw conflict('The invitation has been superseded.');
      const hasNdaruScope =
        Boolean(member.is_super_admin) ||
        Boolean(
          (
            await tx.query(
              'SELECT 1 FROM membership_building_assignments WHERE account_id=$1 AND membership_id=$2 LIMIT 1',
              [account, member.id],
            )
          ).rowCount,
        );
      if (!hasNdaruScope) {
        await this.validateGrants(tx, account, i.role_code, i.grants, member.ownership_party_id);
        await this.installGrants(tx, account, member.id, i.grants);
      }
      await tx.query(
        "UPDATE memberships SET state='active',grant_version=grant_version+1 WHERE account_id=$1 AND id=$2",
        [account, member.id],
      );
      if (i.role_code === 'landlord') {
        if (a.principal_user_id !== user.id) throw denied();
        await tx.query(
          "UPDATE landlord_accounts SET state='active',version=version+1 WHERE id=$1",
          [account],
        );
      }
      await tx.query(
        "UPDATE account_invitations SET state='accepted',accepted_at=now(),version=version+1 WHERE account_id=$1 AND id=$2",
        [account, i.id],
      );
      await tx.query(
        'INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          account,
          user.id,
          'membership.invitation_accepted',
          'membership',
          member.id,
          requestId,
          JSON.stringify({ role: i.role_code }),
        ],
      );
      await tx.query(
        'INSERT INTO identity_audit_events(actor_user_id,action_code,request_id) VALUES($1,$2,$3)',
        [user.id, 'membership.invitation_accepted', requestId],
      );
      return {
        accountId: account,
        role: i.role_code,
        message: 'Invitation accepted. Sign in to open your account.',
      };
    }, account);
  }
  async parties(ctx: Context, after?: string) {
    return this.db.tx(async (tx) => {
      await this.partiesAllowed(tx, ctx);
      return (
        await tx.query(
          'SELECT id,party_type AS "partyType",legal_name AS "legalName",email,phone,address,state,version FROM ownership_parties WHERE account_id=$1 AND ($2::uuid IS NULL OR id>$2::uuid) ORDER BY id LIMIT 100',
          [ctx.accountId, after ?? null],
        )
      ).rows;
    }, ctx.accountId);
  }
  async createParty(ctx: Context, input: Party, key: string, requestId: string) {
    return this.cmd.run(
      ctx,
      requestId,
      'ownership.party_create',
      key,
      input,
      (tx) => this.partiesAllowed(tx, ctx, true),
      async (tx) => {
        if (input.operatingLandlord) {
          const a = await this.landlord(tx, ctx);
          if (a.landlord_party_id)
            throw conflict('The operating landlord party is already recorded.');
        }
        const row = (
          await tx.query(
            'INSERT INTO ownership_parties(account_id,party_type,legal_name,email,phone,address) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,version',
            [
              ctx.accountId,
              input.partyType,
              input.legalName,
              input.email || null,
              input.phone || null,
              input.address || null,
            ],
          )
        ).rows[0];
        if (input.operatingLandlord)
          await tx.query(
            'UPDATE landlord_accounts SET landlord_party_id=$2,version=version+1 WHERE id=$1',
            [ctx.accountId, row.id],
          );
        return {
          data: row,
          action: 'ownership.party_created',
          targetType: 'ownership_party',
          targetId: row.id,
          safeChange: { operatingLandlord: input.operatingLandlord },
        };
      },
      201,
    );
  }
  async updateParty(
    ctx: Context,
    id: string,
    input: PartyEdit,
    version: number,
    key: string,
    requestId: string,
  ) {
    return this.cmd.run(
      ctx,
      requestId,
      'ownership.party_update:' + id,
      key,
      { id, input, version },
      (tx) => this.partiesAllowed(tx, ctx, true),
      async (tx) => {
        const old = (
          await tx.query(
            'SELECT * FROM ownership_parties WHERE account_id=$1 AND id=$2 FOR UPDATE',
            [ctx.accountId, id],
          )
        ).rows[0];
        if (!old) throw missing();
        this.version(old.version, version);
        const a = (
          await tx.query('SELECT landlord_party_id FROM landlord_accounts WHERE id=$1', [
            ctx.accountId,
          ])
        ).rows[0];
        if (
          input.state === 'archived' &&
          (a.landlord_party_id === id ||
            (
              await tx.query(
                "SELECT 1 FROM memberships WHERE account_id=$1 AND ownership_party_id=$2 AND state IN('active','invited')",
                [ctx.accountId, id],
              )
            ).rowCount)
        )
          throw conflict('An operating landlord or linked access party cannot be archived.');
        if (
          input.state === 'archived' &&
          (
            await tx.query(
              "SELECT 1 FROM ownership_shares s JOIN ownership_arrangements a ON a.account_id=s.account_id AND a.id=s.arrangement_id WHERE s.account_id=$1 AND s.party_id=$2 AND a.state IN('active','retired') LIMIT 1",
              [ctx.accountId, id],
            )
          ).rowCount
        )
          throw conflict('A party with committed ownership history cannot be archived.');
        if (input.operatingLandlord) {
          await this.landlord(tx, ctx);
          if (a.landlord_party_id && a.landlord_party_id !== id)
            throw conflict('The operating landlord party cannot be replaced here.');
          await tx.query(
            'UPDATE landlord_accounts SET landlord_party_id=$2,version=version+1 WHERE id=$1',
            [ctx.accountId, id],
          );
        }
        const row =
          tx.dialect === 'mariadb'
            ? (await tx.query(
                'UPDATE ownership_parties SET party_type=$3,legal_name=$4,email=$5,phone=$6,address=$7,state=$8,version=version+1,updated_at=UTC_TIMESTAMP(6) WHERE account_id=$1 AND id=$2',
                [
                  ctx.accountId,
                  id,
                  input.partyType,
                  input.legalName,
                  input.email || null,
                  input.phone || null,
                  input.address || null,
                  input.state,
                ],
              ),
              (await tx.query('SELECT id,version FROM ownership_parties WHERE account_id=$1 AND id=$2', [ctx.accountId, id])).rows[0])
            : (
                await tx.query(
                  'UPDATE ownership_parties SET party_type=$3,legal_name=$4,email=$5,phone=$6,address=$7,state=$8,version=version+1,updated_at=now() WHERE account_id=$1 AND id=$2 RETURNING id,version',
                  [
                    ctx.accountId,
                    id,
                    input.partyType,
                    input.legalName,
                    input.email || null,
                    input.phone || null,
                    input.address || null,
                    input.state,
                  ],
                )
              ).rows[0];
        return {
          data: row,
          action: 'ownership.party_updated',
          targetType: 'ownership_party',
          targetId: id,
          safeChange: { fields: Object.keys(input), previousVersion: version },
        };
      },
    );
  }
  async deliverInvitations() {
    if (!this.database) return;
    const deliveries =
      this.db.dialect === 'mariadb'
        ? await this.db.tx(async (tx) => {
            const picked = (
              await tx.query(
                `SELECT * FROM invitation_deliveries
                 WHERE state='queued' AND transport_code=$1
                   AND (leased_until IS NULL OR leased_until <= UTC_TIMESTAMP(6))
                 ORDER BY created_at ASC, id ASC
                 LIMIT 10
                 FOR UPDATE SKIP LOCKED`,
                [this.c.INVITATION_TRANSPORT],
              )
            ).rows;
            for (const row of picked) {
              await tx.query(
                `UPDATE invitation_deliveries
                 SET attempts=attempts+1, leased_until=DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 60 SECOND)
                 WHERE account_id=$1 AND id=$2`,
                [row.account_id, row.id],
              );
            }
            return picked;
          })
        : (
            await this.db.query('SELECT * FROM claim_invitation_deliveries($1,$2)', [
              10,
              this.c.INVITATION_TRANSPORT,
            ])
          ).rows;
    for (const item of deliveries) {
      try {
        if (this.c.NODE_ENV === 'production' && this.c.INVITATION_TRANSPORT !== 'smtp')
          throw dependency('Live invitation delivery must be configured at the release gate.');
        const payload = JSON.parse(decrypt(item.encrypted_payload, this.c)),
          folder = resolve(this.c.INVITATION_SPOOL_DIR);
        const body = JSON.stringify({
          kind: 'LOCAL_DEVELOPMENT_INVITATION_NOT_SENT',
          to: payload.email,
          invitationId: payload.invitationId,
          url: this.c.WEB_ORIGIN + '/invitation#token=' + payload.token,
        });
        if (this.c.INVITATION_TRANSPORT === 'smtp') {
          const transport = new SmtpRecovery(this.c).transport;
          await transport.sendMail({
            from: this.c.SMTP_FROM,
            to: payload.email,
            subject: 'Invitation to your rental workspace',
            text:
              'Accept your account invitation using this single-use link:\n' +
              this.c.WEB_ORIGIN +
              '/invitation#token=' +
              payload.token,
          });
        } else {
          await mkdir(folder, { recursive: true, mode: 0o700 });
          const file = resolve(folder, item.id + '.json');
          try {
            await writeFile(file, body, { mode: 0o600, flag: 'wx' });
          } catch (error) {
            if (
              (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
              (await readFile(file, 'utf8')) !== body
            )
              throw error;
          }
        }
        await this.db.tx(
          (tx) =>
            tx.query(
              "UPDATE invitation_deliveries SET state='delivered',delivered_at=now(),leased_until=NULL,last_error_code=NULL WHERE account_id=$1 AND id=$2",
              [item.account_id, item.id],
            ),
          item.account_id,
        );
      } catch {
        await this.db.tx(
          (tx) =>
            tx.query(
              `UPDATE invitation_deliveries SET leased_until=${addSecondsSql(tx, 30)},last_error_code='DELIVERY_UNAVAILABLE' WHERE account_id=$1 AND id=$2`,
              [item.account_id, item.id],
            ),
          item.account_id,
        );
      }
    }
  }
}
