// CR-007 SUP-004–SUP-007 / LP-13, LP-40. All support fixture rows roll back.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{Pool}=require('pg');
require('reflect-metadata');
process.loadEnvFile('.env.migration');
const {config}=require('../dist/src/config.js'),{createApplication}=require('../dist/src/http.js');
const ownerFixture=JSON.parse(fs.readFileSync('../../.cache/phase2/fixtures.json','utf8'));
const foundation=JSON.parse(fs.readFileSync('../../.cache/phase1/fixtures.json','utf8'));
assert.match(ownerFixture.label,/^SYNTHETIC_/);assert.match(foundation.label,/^SYNTHETIC_/);
assert.equal(new URL(process.env.MIGRATION_DATABASE_URL).hostname,'127.0.0.1');
test('SUP-004–SUP-007: ticket numbers, subjects, status, isolation, retries and retained deletion (rolled-back fixtures)',async()=>{
  const pool=new Pool({connectionString:process.env.MIGRATION_DATABASE_URL});
  const client=await pool.connect();let made;
  const counts=(await client.query('SELECT (SELECT count(*) FROM support_messages)::text AS messages,(SELECT count(*) FROM support_ticket_events)::text AS events')).rows[0];
  try {
    made=await createApplication(config({...process.env,NODE_ENV:'test'}),{queue:{async ready(){return false},async enqueue(){throw Error('No provider')},async close(){}}});
    await made.app.listen(0,'127.0.0.1');
    const api='http://127.0.0.1:'+made.app.getHttpServer().address().port+'/api/v1';
    async function request(path,token,body,key=crypto.randomUUID()){
      const response=await fetch(api+path,{method:body===undefined?'GET':'POST',headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json','Idempotency-Key':key,...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
      return {status:response.status,...await response.json()};
    }
    async function login(credentials,accountId){
      const login=await request('/auth/login',undefined,{email:credentials.email,password:credentials.password});assert.equal(login.status,200);
      if(!accountId)return login.data.accessToken;
      const ctx=login.data.contexts.find(c=>c.accountId===accountId);assert(ctx);
      const active=await request('/auth/active-account',login.data.accessToken,{accountId:ctx.accountId,contextId:ctx.contextId,contextType:ctx.contextType});assert.equal(active.status,200);return active.data.accessToken;
    }
    const admin=await login(foundation.users.operator);
    const owner=await login(ownerFixture,ownerFixture.accountId);
    const otherLogin=await request('/auth/login',undefined,{email:foundation.users.landlord2.email,password:foundation.users.landlord2.password});assert.equal(otherLogin.status,200);
    const otherCtx=otherLogin.data.contexts.find(c=>c.role==='landlord');assert(otherCtx);
    const otherActive=await request('/auth/active-account',otherLogin.data.accessToken,{accountId:otherCtx.accountId,contextId:otherCtx.contextId,contextType:otherCtx.contextType});assert.equal(otherActive.status,200);
    const other=otherActive.data.accessToken;
    await client.query('BEGIN');
    // Execute only the account service's support work through a least-privilege transaction
    // nested inside this outer rollback. Real auth/session checks still run normally.
    let savepoint=0;
    made.services.accounts.database.tx=async(fn,accountId)=>{
      const name='support_test_'+(++savepoint);await client.query('SAVEPOINT '+name);
      try {
        await client.query('SET LOCAL ROLE rental_accounts');
        await client.query("SELECT set_config('app.account_id',$1,true)",[accountId||'']);
        const result=await fn(client);await client.query('RESET ROLE');await client.query('RELEASE SAVEPOINT '+name);return result;
      } catch(error){await client.query('ROLLBACK TO SAVEPOINT '+name);await client.query('RELEASE SAVEPOINT '+name);throw error;}
    };
    const own='/accounts/'+ownerFixture.accountId+'/support-messages';
    const input={subject:'Fixture subject '+crypto.randomUUID(),message:'<b>Plain text</b>\nPrivate fixture content'};
    const sendKey=crypto.randomUUID();const sent=await request(own,owner,input,sendKey);assert.equal(sent.status,201);assert.match(sent.data.ticketNumber,/^[0-9]+$/);
    const id=sent.data.id,platform='/platform/support-messages/'+id;
    assert.deepEqual((await request(own,owner,input,sendKey)).data,sent.data);
    assert.equal((await request(own,owner,{...input,subject:'Changed subject'},sendKey)).status,409);
    assert.equal((await request(own,owner,{...input,subject:' '})).status,400);
    const legacy=await request(own,owner,{message:'Legacy fixture'});assert.equal(legacy.status,201);assert.notEqual(legacy.data.ticketNumber,sent.data.ticketNumber);
    const ownList=()=>request(own,owner);
    let ownItem=(await ownList()).data.items.find(m=>m.id===id);assert.equal(ownItem.subject,input.subject);assert.equal(ownItem.status,'pending');assert.equal(ownItem.replyCount,0);
    assert.equal((await request('/platform/support-messages',admin)).data.items.find(m=>m.id===id).ticketNumber,sent.data.ticketNumber);
    assert.equal((await request(platform+'/status',owner,{status:'solved',version:0})).status,403);
    assert.equal((await request(platform+'/status',undefined,{status:'solved',version:0})).status,401);
    assert.equal((await request(platform+'/status',admin,{status:'unsupported',version:0})).status,400);
    assert.equal((await request(platform+'/status',admin,{status:'pending',version:-1})).status,400);
    assert.equal((await request(own+'/'+id+'/replies',other)).status,404);
    assert.equal((await request('/accounts/'+otherCtx.accountId+'/support-messages/'+id+'/replies',other)).status,404);
    const replyKey=crypto.randomUUID();const reply=await request(platform+'/replies',admin,{message:'Safe reply <b>Plain text</b>'},replyKey);assert.equal(reply.status,201);assert.equal(reply.data.status,'in_progress');assert.equal(reply.data.version,1);assert.equal(reply.data.replyCount,1);
    assert.deepEqual((await request(platform+'/replies',admin,{message:'Safe reply <b>Plain text</b>'},replyKey)).data,reply.data);
    ownItem=(await ownList()).data.items.find(m=>m.id===id);assert.equal(ownItem.status,'in_progress');assert.equal(ownItem.replyCount,1);
    const statusKey=crypto.randomUUID();const solved=await request(platform+'/status',admin,{status:'solved',version:1},statusKey);assert.equal(solved.status,201);assert.equal(solved.data.version,2);
    assert.deepEqual((await request(platform+'/status',admin,{status:'solved',version:1},statusKey)).data,solved.data);
    assert.equal((await request(platform+'/status',admin,{status:'pending',version:1})).status,412);
    assert.equal((await request(platform+'/replies',admin,{message:'Final answer'})).data.status,'solved');
    assert.equal((await ownList()).data.items.find(m=>m.id===id).replyCount,2);
    assert.equal((await request(platform+'/status',admin,{status:'pending',version:2})).data.version,3);
    assert.equal((await request(platform+'/status',admin,{status:'in_progress',version:3})).data.version,4);
    assert.equal((await request(platform+'/delete',admin,{version:1})).status,412);
    const deleteKey=crypto.randomUUID();const deleted=await request(platform+'/delete',admin,{version:4},deleteKey);assert.equal(deleted.status,201);assert.equal(deleted.data.deleted,true);
    assert.deepEqual((await request(platform+'/delete',admin,{version:4},deleteKey)).data,deleted.data);
    assert(!(await ownList()).data.items.some(m=>m.id===id));assert(!(await request('/platform/support-messages',admin)).data.items.some(m=>m.id===id));
    assert.equal((await request(platform+'/replies',admin)).status,404);assert.equal((await request(own+'/'+id+'/replies',owner)).status,404);
    assert.equal((await request(platform+'/replies',admin,{message:'After deletion'})).status,404);
    assert.equal((await request(platform+'/status',admin,{status:'solved',version:5})).status,404);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM support_messages WHERE id=$1',[id])).rows[0].n,1);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM support_replies WHERE support_message_id=$1',[id])).rows[0].n,2);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM support_ticket_events WHERE message_id=$1',[id])).rows[0].n,5);
    const audit=(await client.query('SELECT safe_change FROM audit_events WHERE target_id=$1 OR target_id IN (SELECT id FROM support_replies WHERE support_message_id=$1)',[id])).rows;
    assert(!JSON.stringify(audit).includes('Private fixture content'));assert(!JSON.stringify(audit).includes(input.subject));
    const operatorId=(await client.query('SELECT id FROM users WHERE normalized_login=$1',[foundation.users.operator.email])).rows[0].id;
    await client.query('SAVEPOINT authority_test');
    await client.query("UPDATE platform_operator_grants SET state='revoked' WHERE user_id=$1 AND permission_code='accounts.provision'",[operatorId]);
    assert.equal((await request(platform+'/delete',admin,{version:4},deleteKey)).status,403);
    await client.query('ROLLBACK TO SAVEPOINT authority_test');await client.query('RELEASE SAVEPOINT authority_test');
    await client.query('ROLLBACK');
    const after=(await client.query('SELECT (SELECT count(*) FROM support_messages)::text AS messages,(SELECT count(*) FROM support_ticket_events)::text AS events')).rows[0];
    assert.deepEqual(after,counts,'All support fixture records must roll back');
  } finally {
    await client.query('ROLLBACK').catch(()=>{});client.release();await pool.end();
    await made?.app.close();await made?.services.accounts.close();await made?.services.db.close();
  }
});
