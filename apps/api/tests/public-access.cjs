// PUB-001–004 / LP-08/11/13/40. Every fixture is confined to a disposable database.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg'),{randomUUID,randomBytes}=require('node:crypto');
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
require('reflect-metadata');
process.loadEnvFile('.env.migration');
const {config}=require('../dist/src/config.js'),{createApplication}=require('../dist/src/http.js'),{passwordHash,tokenHash}=require('../dist/src/crypto.js');

test('PUB-001–004: signup isolation, shared authentication, public catalog and current admin pricing authority', {timeout:300000},async()=>{
  const original=new URL(process.env.MIGRATION_DATABASE_URL);assert.equal(original.hostname,'127.0.0.1');
  const database='rental_public_test_'+randomBytes(6).toString('hex');assert.match(database,/^rental_public_test_[a-f0-9]{12}$/);
  const admin=new Pool({connectionString:original.href});let made,ownerPool,created=false;
  const target=value=>{const url=new URL(value);url.pathname='/'+database;return url.href;};
  const env={...process.env,NODE_ENV:'test',WEB_ORIGIN:'http://127.0.0.1:3000',DATABASE_URL:target(process.env.DATABASE_URL),ACCOUNTS_DATABASE_URL:target(process.env.ACCOUNTS_DATABASE_URL),MIGRATION_DATABASE_URL:target(original.href),INVITATION_SPOOL_DIR:path.resolve('../../.cache/public-access/invitations',database),INVITATION_TRANSPORT:'dev-spool'};
  const checks=[];const check=(name)=>checks.push(name);
  try{
    await admin.query('CREATE DATABASE '+database);created=true;
    const migrate=spawnSync(process.execPath,['scripts/migrate.cjs'],{env,encoding:'utf8'});assert.equal(migrate.status,0,migrate.stderr);
    ownerPool=new Pool({connectionString:env.MIGRATION_DATABASE_URL});
    assert.equal((await ownerPool.query('SELECT current_database() AS name')).rows[0].name,database);
    made=await createApplication(config(env),{queue:{async ready(){return false;},async enqueue(){throw Error('No external providers in test');},async close(){}}});
    await made.app.listen(0,'127.0.0.1');const api='http://127.0.0.1:'+made.app.getHttpServer().address().port+'/api/v1';
    async function request(route,token,body,key=randomUUID(),origin=env.WEB_ORIGIN,extra={}){
      const response=await fetch(api+route,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json','Idempotency-Key':key,...(token?{Authorization:'Bearer '+token}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});
      return {status:response.status,headers:response.headers,...await response.json()};
    }
    let catalog=await request('/public/billing');assert.equal(catalog.status,200);assert.equal(catalog.headers.get('access-control-allow-origin'),'*');assert.equal(catalog.headers.get('access-control-allow-credentials'),null);assert.equal(catalog.data.plans.length,1);assert.equal(catalog.data.plans[0].monthly,null);assert.equal(catalog.data.plans[0].trialMonths,1);assert.equal(catalog.data.plans[0].ctaLabel,'Try free');check('anonymous finite-trial catalog; no private or unpublished data');
    const input={name:'Synthetic public landlord',email:'public-'+randomUUID()+'@example.test',phone:'+256 700 000 001',password:randomBytes(24).toString('base64url')},key=randomUUID();
    for(const invalid of [{...input,role:'admin'},{...input,accountId:randomUUID()},{...input,plan:'paid'},{...input,password:'short'},{...input,phone:'invalid'}])assert.equal((await request('/auth/signup',null,invalid)).status,400);
    assert.equal((await request('/auth/signup',null,input,randomUUID(),'http://127.0.0.1:3001')).status,403);check('validation, role/account injection and untrusted signup origin rejected');
    const signup=await request('/auth/signup',null,input,key);assert.equal(signup.status,201);const token=signup.data.accessToken,ctx=signup.data.contexts[0];assert.equal(ctx.role,'landlord');assert.equal(signup.data.contexts.length,1);
    assert(signup.headers.getSetCookie().every(cookie=>cookie.includes('HttpOnly')&&cookie.includes('SameSite=Strict')));
    const retry=await request('/auth/signup',null,input,key);assert.equal(retry.status,201);assert.equal(retry.data.user.id,signup.data.user.id);
    assert.equal((await request('/auth/signup',null,{...input,name:'Changed'},key)).status,409);
    assert.equal((await request('/auth/signup',null,input)).status,409);
    const me=await request('/auth/me',token);assert.deepEqual(me.data.platformPermissions,[]);
    const saved=(await ownerPool.query('SELECT u.password_hash,p.phone FROM users u JOIN landlord_accounts a ON a.principal_user_id=u.id JOIN ownership_parties p ON p.id=a.landlord_party_id WHERE u.id=$1',[signup.data.user.id])).rows[0];assert.match(saved.password_hash,/^scrypt\$/);assert.equal(saved.phone,input.phone);
    assert.equal((await ownerPool.query('SELECT count(*)::int AS count FROM landlord_accounts')).rows[0].count,1);
    assert(!JSON.stringify((await ownerPool.query('SELECT * FROM public_signup_requests')).rows).includes(input.password));check('atomic private registration, password hashing, automatic session and idempotent retry');
    const secondInput={...input,email:'other-'+randomUUID()+'@example.test'};
    const second=await request('/auth/signup',null,secondInput);assert.equal(second.status,201);
    const active=await request('/auth/active-account',token,{accountId:ctx.accountId,contextId:ctx.contextId,contextType:ctx.contextType});assert.equal(active.status,200);
    assert.equal((await request('/accounts/'+second.data.contexts[0].accountId+'/foundation',active.data.accessToken)).status,404);check('independent landlord accounts and cross-account access denied');
    const accountRoute='/accounts/'+ctx.accountId,accountToken=active.data.accessToken;
    const trial=(await request(accountRoute+'/subscription',accountToken)).data;assert.equal(trial.state,'trial');assert.equal(trial.planId,'starter');assert.equal(trial.readOnly,false);
    assert.equal((await ownerPool.query("SELECT ends_at=((starts_at AT TIME ZONE 'UTC')+interval '1 month') AT TIME ZONE 'UTC' AS correct FROM account_subscriptions WHERE account_id=$1",[ctx.accountId])).rows[0].correct,true);
    assert.equal((await ownerPool.query("SELECT ('2027-01-31 12:00:00'::timestamp+interval '1 month')::text AS end")).rows[0].end,'2027-02-28 12:00:00');
    for(const suffix of ['/members','/reports/performance','/audit-events'])assert.equal((await request(accountRoute+suffix,accountToken)).status,403);
    assert.equal((await request('/AcCoUnTs/'+ctx.accountId+'/MeMbErS/',accountToken)).status,403);
    assert.equal((await request(accountRoute+'/properties',accountToken)).status,200);check('one calendar-month trial including month-end clamp; included core access and excluded team/report/audit access');
    const staffEmail='staff-'+randomUUID()+'@example.test',staffId=randomUUID(),staffMember=randomUUID();
    await ownerPool.query("INSERT INTO users(id,normalized_login,display_name,password_hash,credential_state) VALUES($1,$2,'Synthetic plan-bound assistant',$3,'ready')",[staffId,staffEmail,saved.password_hash]);
    await ownerPool.query("INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,'assistant','active')",[staffMember,ctx.accountId,staffId]);
    for(const permission of ['foundation.read','properties.read'])await ownerPool.query('INSERT INTO membership_grants(account_id,membership_id,permission_code) VALUES($1,$2,$3)',[ctx.accountId,staffMember,permission]);
    const staffLogin=await request('/auth/login',null,{email:staffEmail,password:input.password});assert.equal(staffLogin.status,200);
    const staffActive=await request('/auth/active-account',staffLogin.data.accessToken,{accountId:ctx.accountId,contextId:staffMember,contextType:'membership'});assert.equal(staffActive.status,200);
    assert.equal((await request(accountRoute+'/properties',staffActive.data.accessToken)).error.code,'PLAN_FEATURE_UNAVAILABLE');check('existing staff credentials cannot bypass a plan without team access');
    const login=await request('/auth/login',null,{email:input.email,password:input.password});assert.equal(login.status,200);assert.equal(login.data.user.id,signup.data.user.id);
    const cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
    assert.equal((await request('/auth/refresh',null,{},randomUUID(),env.WEB_ORIGIN,{Cookie:cookie,'X-CSRF-Token':login.data.csrfToken})).status,200);check('existing dashboard login, CSRF-protected refresh and cookie sessions');
    assert.equal((await request('/platform/billing')).status,401);assert.equal((await request('/platform/billing',token)).status,403);
    const adminEmail='operator-'+randomUUID()+'@example.test',adminPassword=randomBytes(24).toString('base64url');
    const operator=(await ownerPool.query("INSERT INTO users(normalized_login,display_name,password_hash) VALUES($1,'Synthetic pricing operator',$2) RETURNING id",[adminEmail,await passwordHash(adminPassword)])).rows[0];
    await ownerPool.query("INSERT INTO platform_operator_grants(user_id,permission_code,state) VALUES($1,'accounts.provision','active')",[operator.id]);
    const adminLogin=await request('/auth/login',null,{email:adminEmail,password:adminPassword}),adminToken=adminLogin.data.accessToken;
    const {availableFeatures,...editableCatalog}=(await request('/platform/billing',adminToken)).data;catalog=editableCatalog;assert.equal(availableFeatures.length,21);
    const change={...catalog,plans:catalog.plans.map(plan=>plan.id==='growth'?{...plan,published:true,name:'Growth fixture',description:'Fixture plan <b>Plain text</b>',monthly:50000,annually:500000,features:['Fixture feature']}:plan)};
    const priceKey=randomUUID(),updated=await request('/platform/billing',adminToken,change,priceKey);assert.equal(updated.status,201);assert.equal(updated.data.version,catalog.version+1);
    assert.deepEqual((await request('/platform/billing',adminToken,change,priceKey)).data,updated.data);
    assert.equal((await request('/platform/billing',adminToken,change)).status,412);
    assert.equal((await request('/platform/billing',adminToken,{...updated.data,plans:updated.data.plans.map(plan=>plan.id==='starter'?{...plan,monthly:0}:plan)})).status,400);
    assert.equal((await request('/platform/billing',adminToken,{...updated.data,currency:'ZZZ'})).status,400);
    assert.equal((await request('/platform/billing',adminToken,{...updated.data,plans:updated.data.plans.map(plan=>plan.id==='growth'?{...plan,monthly:0.000001}:plan)})).status,400);
    const published=(await request('/public/billing')).data;assert.equal(published.plans.length,2);assert.equal(published.plans.find(plan=>plan.id==='growth').monthly,50000);assert(!JSON.stringify(published).includes(operator.id));check('admin pricing publication, finite Starter trial, stale versions, retries and public projection');
    const editFeatures={...updated.data,plans:updated.data.plans.map(plan=>plan.id==='starter'?{...plan,trialMonths:2,ctaLabel:'Try Starter free',capabilities:[...plan.capabilities,{key:'audit',label:'Custom audit history'}]}:plan)};
    const configured=await request('/platform/billing',adminToken,editFeatures);assert.equal(configured.status,201);
    assert.equal((await request(accountRoute+'/audit-events',accountToken)).status,200);
    assert.equal((await request(accountRoute+'/subscription',accountToken)).data.endsAt,trial.endsAt);
    assert.equal((await request('/auth/signup',null,input,key)).status,201);assert.equal((await request(accountRoute+'/subscription',accountToken)).data.endsAt,trial.endsAt);
    const third=await request('/auth/signup',null,{...input,email:'new-duration-'+randomUUID()+'@example.test'});assert.equal(third.status,201);
    assert.equal((await ownerPool.query("SELECT ends_at=((starts_at AT TIME ZONE 'UTC')+interval '2 months') AT TIME ZONE 'UTC' AS correct FROM account_subscriptions WHERE account_id=$1",[third.data.contexts[0].accountId])).rows[0].correct,true);
    assert((await request('/public/billing')).data.plans[0].capabilities.some(item=>item.label==='Custom audit history'));
    let currentCatalog=configured.data;
    currentCatalog=(await request('/platform/billing',adminToken,{...currentCatalog,plans:currentCatalog.plans.map(plan=>plan.id==='starter'?{...plan,trialMonths:1,ctaLabel:'Try free',capabilities:plan.capabilities.filter(item=>item.key!=='audit')}:plan)})).data;
    assert.equal((await request(accountRoute+'/audit-events',accountToken)).status,403);check('admin feature edits grant and revoke real access; custom labels published; catalog edits and signup retries never reset existing trial dates');
    await ownerPool.query("UPDATE account_subscriptions SET starts_at=now()-interval '2 months',ends_at=now()-interval '1 second' WHERE account_id=$1",[ctx.accountId]);
    assert.equal((await request(accountRoute+'/subscription',accountToken)).data.readOnly,true);
    assert.equal((await request(accountRoute+'/properties',accountToken)).status,200);
    assert.equal((await request(accountRoute+'/properties',accountToken,{})).error.code,'PLAN_EXPIRED');
    assert.equal((await request(accountRoute+'/support-messages',accountToken)).status,200);
    currentCatalog=(await request('/platform/billing',adminToken,{...currentCatalog,expiryMode:'blocked'})).data;
    assert.equal((await request(accountRoute+'/properties',accountToken)).error.code,'PLAN_EXPIRED');assert.equal((await request(accountRoute+'/subscription',accountToken)).status,200);
    currentCatalog=(await request('/platform/billing',adminToken,{...currentCatalog,expiryMode:'notice'})).data;
    assert.equal((await request(accountRoute+'/properties',accountToken)).status,200);assert.equal((await request(accountRoute+'/subscription',accountToken)).data.readOnly,false);
    currentCatalog=(await request('/platform/billing',adminToken,{...currentCatalog,expiryMode:'read_only'})).data;check('expiry modes: read-only, blocked and notice-only; existing data retained and support/status remain accessible');
    const assignment={version:trial.version,planId:'growth',months:1,reason:'Synthetic billing review'},assignmentKey=randomUUID();
    assert.equal((await request('/platform/accounts/'+ctx.accountId+'/subscription',accountToken,assignment)).status,403);
    const assigned=await request('/platform/accounts/'+ctx.accountId+'/subscription',adminToken,assignment,assignmentKey);assert.equal(assigned.status,201);assert.equal(assigned.data.state,'active');assert.equal(assigned.data.planId,'growth');
    assert.deepEqual((await request('/platform/accounts/'+ctx.accountId+'/subscription',adminToken,assignment,assignmentKey)).data,assigned.data);
    assert.equal((await request('/platform/accounts/'+ctx.accountId+'/subscription',adminToken,assignment)).status,412);
    assert.equal((await request(accountRoute+'/members',accountToken)).status,200);
    assert.equal((await request(accountRoute+'/properties',staffActive.data.accessToken)).status,200);
    const withoutTeam=await request('/platform/billing',adminToken,{...currentCatalog,plans:currentCatalog.plans.map(plan=>plan.id==='growth'?{...plan,capabilities:plan.capabilities.filter(feature=>!['team','approvals'].includes(feature.key))}:plan)});assert.equal(withoutTeam.status,201);
    assert.equal((await request(accountRoute+'/properties',staffActive.data.accessToken)).error.code,'PLAN_FEATURE_UNAVAILABLE');assert.equal((await request(accountRoute+'/properties',accountToken)).status,200);
    currentCatalog=(await request('/platform/billing',adminToken,{...currentCatalog,version:withoutTeam.data.version})).data;check('staff access follows the current plan; removing team access blocks existing staff sessions without revoking landlord permissions');
    assert.equal((await ownerPool.query('SELECT count(*)::int AS count FROM account_subscription_events WHERE account_id=$1',[ctx.accountId])).rows[0].count,1);check('current operator assignment, protected version/idempotency, no duplicate activation, access restored without restarting trial');
    await ownerPool.query("UPDATE platform_operator_grants SET state='revoked' WHERE user_id=$1",[operator.id]);
    assert.equal((await request('/platform/billing',adminToken,change,priceKey)).status,403);
    assert.equal((await request('/platform/accounts/'+ctx.accountId+'/subscription',adminToken,assignment,assignmentKey)).status,403);
    await ownerPool.query("UPDATE platform_operator_grants SET state='active' WHERE user_id=$1",[operator.id]);check('revoked admin cannot replay a previously successful pricing write');
    const provision=await request('/platform/accounts',adminToken,{name:'Synthetic provision retained',defaultCurrency:'UGX',timezone:'Africa/Nairobi',locale:'en-UG',principalEmail:'invited-'+randomUUID()+'@example.test',principalName:'Synthetic invited principal',landlordLegalName:'Synthetic invited principal'});assert.equal(provision.status,201);assert.equal(provision.data.state,'draft');check('existing administrator provisioning preserved');
    assert.equal((await request('/platform/accounts/'+provision.data.id+'/subscription',adminToken)).data.state,'legacy');check('existing admin-provisioned accounts retain administrator-managed access');
    const limited={...input,email:'limit-'+randomUUID()+'@example.test'};for(let i=0;i<5;i++)assert.equal((await request('/auth/signup',null,limited,'bad')).status,400);assert.equal((await request('/auth/signup',null,limited,'bad')).status,429);check('signup abuse throttling');
    if(process.env.PUBLIC_ACCESS_BROWSER==='1'){
      const {chromium,expect}=require('@playwright/test'),AxeBuilder=require('@axe-core/playwright').default;
      const browser=await chromium.launch({executablePath:path.join(process.env.USERPROFILE,'AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe')});
      try{
        const context=await browser.newContext();
        await context.route('**/api/v1/**',async route=>{const url=new URL(route.request().url());const response=await route.fetch({url:api+url.pathname.replace('/api/v1','')+url.search});await route.fulfill({response});});
        const page=await context.newPage(),captures=path.resolve('../../.cache/plan-trials/screenshots');fs.mkdirSync(captures,{recursive:true});
        const withoutJs=await browser.newContext({javaScriptEnabled:false});const staticLogin=await withoutJs.newPage();await staticLogin.goto('http://127.0.0.1:3000/login');await expect(staticLogin.locator('form')).toHaveAttribute('method','post');await expect(staticLogin.getByRole('button',{name:'Sign in',exact:true})).toBeDisabled();await withoutJs.close();
        await page.goto('http://127.0.0.1:3001');await page.locator('header').getByRole('link',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL('http://127.0.0.1:3000/login');await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();
        await page.getByRole('link',{name:'Get started free',exact:true}).click();await expect(page).toHaveURL('http://127.0.0.1:3000/signup');await expect(page.getByLabel('Full name',{exact:true})).toBeVisible();await page.evaluate(()=>document.fonts.ready);
        for(const width of [1440,768,375]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations,[]);await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();scrollTo(0,0);});await page.mouse.move(0,0);await page.screenshot({path:path.join(captures,'signup-'+width+'.png'),fullPage:true});}
        const browserEmail='browser-'+randomUUID()+'@example.test';await page.getByLabel('Full name',{exact:true}).fill('Synthetic browser landlord');await page.getByLabel('Email address',{exact:true}).fill(browserEmail);await page.getByLabel('Phone number',{exact:true}).fill('+256700000001');await page.getByLabel('Password',{exact:true}).fill(input.password);await page.getByRole('button',{name:'Start free trial',exact:true}).click();await expect(page).toHaveURL(/\/connected$/);await expect(page.locator('#landlord-content')).toBeVisible({timeout:30000});await expect(page.getByText(/Starter free trial ends/)).toBeVisible();await expect(page.getByRole('button',{name:'Team',exact:true})).toHaveCount(0);
        await page.goto('http://127.0.0.1:3001');await page.locator('header').getByRole('link',{name:'Sign in',exact:true}).click();await page.getByLabel('Email address',{exact:true}).fill(browserEmail);await page.getByLabel('Password',{exact:true}).fill(input.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/connected$/);await expect(page.locator('#landlord-content')).toBeVisible();
        await page.goto('http://127.0.0.1:3000/login');await page.getByLabel('Email address',{exact:true}).fill(adminEmail);await page.getByLabel('Password',{exact:true}).fill(adminPassword);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/connected$/);await page.getByRole('button',{name:'Billing & pricing',exact:true}).click();
        const growth=page.locator('.platform-billing-grid .card').nth(1);await growth.getByLabel('Monthly price',{exact:true}).fill('75000');await growth.getByLabel('Annual price',{exact:true}).fill('750000');await page.getByRole('button',{name:'Save and publish pricing',exact:true}).click();await expect(page.getByText('Pricing saved and published.',{exact:false})).toBeVisible();
        const starter=page.locator('.platform-billing-grid .card').first();await starter.locator('summary').click();await starter.getByRole('checkbox',{name:'Detailed activity and audit history',exact:true}).check();await starter.getByLabel('Display label for Detailed activity and audit history',{exact:true}).fill('Administrator-configured audit feature');await page.getByRole('button',{name:'Save and publish pricing',exact:true}).click();await expect(page.getByText('Pricing saved and published.',{exact:false})).toBeVisible();
        for(const width of [1440,768,375]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations,[]);await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();scrollTo(0,0);});await page.mouse.move(0,0);await page.screenshot({path:path.join(captures,'billing-'+width+'.png'),fullPage:true});}
        await page.goto('http://127.0.0.1:3001/#pricing');const publicPlan=page.locator('.price-card').filter({hasText:'Growth fixture'});await expect(publicPlan).toContainText('75,000');await expect(publicPlan).toContainText('<b>Plain text</b>');await expect(publicPlan.locator('b')).toHaveCount(0);await page.getByRole('button',{name:'Annually',exact:true}).click();await expect(publicPlan).toContainText('750,000');
        await expect(page.locator('.price-card').first()).toContainText('Administrator-configured audit feature');await expect(page.locator('.price-card').first().getByRole('link',{name:'Try free',exact:true})).toBeVisible();
        for(const width of [1440,768,375]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.locator('#pricing').screenshot({path:path.join(captures,'pricing-'+width+'.png'),style:'.site-header{visibility:hidden!important}'});}
        await page.setViewportSize({width:1440,height:1000});await page.goto('http://127.0.0.1:3000/connected');await page.getByRole('button',{name:'Landlord accounts',exact:true}).click();const accountRow=page.getByRole('row').filter({hasText:browserEmail});await accountRow.getByRole('button',{name:'Manage plan',exact:true}).click();await page.getByLabel('Plan',{exact:true}).selectOption('growth');await page.getByLabel('Reason',{exact:true}).fill('Synthetic browser activation review');await page.getByRole('button',{name:'Activate plan access',exact:true}).click();await expect(page.getByText('Plan access activated. The trial was not restarted.',{exact:true})).toBeVisible();
        for(const width of [1440,768,375]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations,[]);await page.screenshot({path:path.join(captures,'plan-access-'+width+'.png'),fullPage:true});}
        check('browser: editable feature labels appear publicly; Starter Try free; per-account plan activation drawer at desktop/tablet/mobile');
        check('browser: landing links to canonical login/signup; real isolated signup reaches landlord dashboard; admin edits appear publicly; responsive and axe checks');
      }finally{await browser.close();}
    }
    fs.mkdirSync('../../.cache/plan-trials',{recursive:true});fs.writeFileSync('../../.cache/plan-trials/results.json',JSON.stringify({database:'disposable_test_database',checks,browser:process.env.PUBLIC_ACCESS_BROWSER==='1'},null,2));
  }finally{
    await made?.app.close();await made?.services.accounts.close();await made?.services.db.close();await ownerPool?.end();
    if(created)await admin.query('DROP DATABASE '+database+' WITH (FORCE)');await admin.end();
  }
});
