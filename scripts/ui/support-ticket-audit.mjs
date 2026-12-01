// CR-007: live read-only captures + browser-only workflow fixtures. No support DB seeding.
import {chromium, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
const output=resolve('.cache/support-tickets/screenshots');mkdirSync(output,{recursive:true});
const workflowOnly=process.argv.includes('--workflow-only');
const browser=await chromium.launch({executablePath:join(process.env.USERPROFILE,'AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe')});
const results=[],checks=[];
const labels=['pending','in_progress','solved'];
async function login(page,role){
  const fixture=JSON.parse(readFileSync(role==='admin'?'.cache/phase1/fixtures.json':'.cache/phase2/fixtures.json','utf8'));if(!fixture.label.startsWith('SYNTHETIC_'))throw Error('Synthetic accounts only');
  const credentials=role==='admin'?fixture.users.operator:fixture;
  await page.goto('http://127.0.0.1:3000/login');
  await page.getByLabel('Email address',{exact:true}).fill(credentials.email);await page.getByLabel('Password',{exact:true}).fill(credentials.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL('**/connected');
  if(role==='admin')await page.getByRole('button',{name:'Support messages',exact:true}).click();else{await page.locator('#landlord-content').waitFor();await page.evaluate(()=>location.hash='support')}
  const root=page.getByRole('region',{name:role==='admin'?'Support inbox':'Your support messages',exact:true});
  await expect(root.getByRole('button',{name:'Refresh messages',exact:true})).toBeEnabled({timeout:30000});
  await root.locator('tbody tr').first().waitFor();return root;
}
async function capture(page,root,label,width){
  if(workflowOnly)return;
  await page.setViewportSize({width,height:width===390?844:1000});
  await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0)});
  const layout=await root.evaluate(root=>{
    const visible=n=>!n.closest('[hidden]')&&n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0&&getComputedStyle(n).visibility!=='hidden';
    const overflow=[],controls=[],rows=[];
    for(const card of root.querySelectorAll('.card')){
      const bounds=card.getBoundingClientRect();
      for(const node of card.querySelectorAll('*')){
        if(!visible(node)||node.closest('svg')||node.closest('[role="menu"]'))continue;
        const rect=node.getBoundingClientRect();
        if(rect.right>bounds.right+1||rect.left<bounds.left-1)overflow.push(node.tagName+'.'+node.className);
      }
    }
    for(const node of root.querySelectorAll('input,textarea,select,button'))if(visible(node)&&node.getBoundingClientRect().height<43.5)controls.push({tag:node.tagName,text:node.textContent?.slice(0,60),height:node.getBoundingClientRect().height});
    for(const row of root.querySelectorAll('.support-ticket-table tbody tr'))if(row.getBoundingClientRect().height>(innerWidth<651?440:150))rows.push(row.getBoundingClientRect().height);
    return {pageOverflow:document.documentElement.scrollWidth>innerWidth+1,cardOverflow:[...new Set(overflow)],smallControls:controls,tallRows:rows,pageHeight:document.documentElement.scrollHeight};
  });
  const a11y=(await new AxeBuilder({page}).include(label.includes('admin')?'.support-inbox-page':'.support-tickets-page').withTags(['wcag2a','wcag2aa']).analyze()).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));
  const screenshot=resolve(output,label+'-'+width+'.png');await page.screenshot({path:screenshot,fullPage:true});
  const result={label,width,...layout,a11y,screenshot};results.push(result);console.log(JSON.stringify(result));
}
try {
  for(const role of workflowOnly?[]:['admin','landlord']){
    const context=await browser.newContext({viewport:{width:1366,height:1000}});const page=await context.newPage();
    await page.route('**/api/v1/**/support-messages**',route=>route.request().method()==='GET'?route.continue():route.abort());
    const root=await login(page,role);
    for(const width of [1366,1024,390])await capture(page,root,'live-'+role,width);
    if(role==='admin'){
      await page.setViewportSize({width:1366,height:1000});await root.getByRole('button',{name:/^Actions for SUP-/}).first().click();
      await expect(page.getByRole('menuitem',{name:'Reply',exact:true})).toBeVisible();await page.getByRole('menuitem',{name:'Reply',exact:true}).click();
      await page.getByRole('region',{name:'Support conversation',exact:true}).getByRole('button',{name:'Refresh replies',exact:true}).waitFor();
      await capture(page,root,'live-admin-thread',1366);await capture(page,root,'live-admin-thread',390);
    }
    await context.close();
  }
  for(const role of ['admin','landlord']){
    const messages=Array.from({length:65},(_,i)=>({id:randomUUID(),ticketNumber:String(123+i),accountId:'browser-only-account',accountName:i%2?'Demo · Kibuli Heights':'Demo · Bukoto Gardens',senderName:i%2?'Grace Namutebi':'Daniel Kato',senderEmail:i%2?'grace@example.test':'daniel@example.test',subject:i===0?'Help with a tenant invoice':i%2?'Updating building details':'Help recording a rent payment',message:i===0?'<b>Plain text</b>\nPlease help me check the invoice date.':'Example support request '+i,status:labels[i%3],version:0,replyCount:i%3===0?0:1,createdAt:new Date(Date.UTC(2026,10,26,12,0)-i*60000).toISOString()}));
    const replies=new Map(messages.map(m=>[m.id,m.replyCount?[{id:randomUUID(),messageId:m.id,responderName:'Support Administrator',message:'Thank you for reaching out. We are reviewing your request.',createdAt:m.createdAt}]:[]]));
    let writes=0,deletes=0,reads=0,replyReads=0,failSend=true,failReply=true,failDelete=true;
    const context=await browser.newContext({viewport:{width:1366,height:1000}});const page=await context.newPage();
    await page.route('**/api/v1/**/support-messages**',async route=>{
      const request=route.request(),url=new URL(request.url()),parts=url.pathname.split('/'),kind=parts.at(-1),isReply=kind==='replies',id=parts.at(-2),parent=messages.find(m=>m.id===id);
      if(request.method()==='GET'){
        if(isReply)replyReads++;else reads++;
        return route.fulfill({json:{data:{items:isReply?(replies.get(id)||[]):messages,nextAfter:null}}});
      }
      expect(request.method()).toBe('POST');writes++;const body=request.postDataJSON();
      if(kind==='delete'){
        deletes++;if(failDelete){failDelete=false;return route.fulfill({status:503,json:{error:{message:'Fixture delete retry'}}})}
        expect(body.version).toBe(parent.version);messages.splice(messages.indexOf(parent),1);return route.fulfill({json:{data:{id,status:parent.status,version:parent.version+1,deleted:true}}});
      }
      if(kind==='status'){
        expect(body.version).toBe(parent.version);expect(labels).toContain(body.status);parent.status=body.status;parent.version++;return route.fulfill({json:{data:{id,status:parent.status,version:parent.version,deleted:false}}});
      }
      if(isReply){
        if(failReply){failReply=false;return route.fulfill({status:503,json:{error:{message:'Fixture reply retry'}}})}
        expect(body.message).toBe(body.message.trim());const reply={id:randomUUID(),messageId:id,responderName:'Support Administrator',message:body.message,createdAt:'2026-11-26T12:30:00.000Z'};
        replies.set(id,[reply,...(replies.get(id)||[])]);parent.replyCount++;if(parent.status==='pending'){parent.status='in_progress';parent.version++}
        return route.fulfill({json:{data:{...reply,status:parent.status,version:parent.version,replyCount:parent.replyCount}}});
      }
      if(failSend){failSend=false;return route.fulfill({status:503,json:{error:{message:'Fixture send retry'}}})}
      expect(body.subject).toBe(body.subject.trim());expect(body.message).toBe(body.message.trim());const record={...messages[0],...body,id:randomUUID(),ticketNumber:'999',status:'pending',version:0,replyCount:0};messages.unshift(record);replies.set(record.id,[]);
      return route.fulfill({json:{data:{id:record.id,createdAt:record.createdAt,ticketNumber:record.ticketNumber}}});
    });
    const root=await login(page,role);
    if(role==='admin'){
      const beforeRefresh=reads;await root.getByRole('button',{name:'Refresh messages',exact:true}).click();await expect.poll(()=>reads).toBe(beforeRefresh+1);await expect(root.getByRole('button',{name:'Refresh messages',exact:true})).toBeEnabled();
      await expect(root.locator('tbody tr')).toHaveCount(25);await root.getByRole('button',{name:'Next page',exact:true}).click();await expect(root.locator('.table-footer')).toContainText('26–50');await root.getByRole('button',{name:'Next page',exact:true}).click();await expect(root.locator('tbody tr')).toHaveCount(15);
      await root.getByRole('button',{name:/^Pending\s+22$/}).click();await expect(root.locator('tbody tr')).toHaveCount(22);await expect(root.locator('td[data-label="Status"]')).toHaveText(Array(22).fill('Pending'));
      await root.getByRole('button',{name:'Clear filters',exact:true}).click();
      const search=page.getByLabel('Search tickets',{exact:true});
      for(const term of ['SUP-000123','Daniel Kato','daniel@example.test','Bukoto Gardens','Help with a tenant invoice','<b>Plain text</b>']){await search.fill(term);await expect(root.locator('tbody tr').first()).toBeVisible();}
      await search.fill('missing-ticket-xyz');await expect(root.getByRole('heading',{name:"No results for 'missing-ticket-xyz'",exact:true})).toBeVisible();await root.getByRole('button',{name:'Clear search',exact:true}).click();
      await root.getByRole('button',{name:'Status',exact:true}).click();await expect(root.locator('td[data-label="Status"]').first()).toHaveText('Pending');await root.getByRole('button',{name:'Status',exact:true}).click();await expect(root.locator('td[data-label="Status"]').first()).toHaveText('Solved');
      await root.getByRole('button',{name:'Status',exact:true}).click();
      for(const width of [1366,1024,390])await capture(page,root,'demo-admin-table',width);
      await page.setViewportSize({width:390,height:844});await page.getByLabel('Sort tickets',{exact:true}).selectOption('4:true');await expect(root.locator('td[data-label="Status"]').first()).toHaveText('Solved');await page.getByLabel('Sort tickets',{exact:true}).selectOption('default');await expect(root.locator('td[data-label="Status"]').first()).toHaveText('Pending');
      await page.setViewportSize({width:1366,height:1000});await search.fill('SUP-000126');await root.getByRole('button',{name:'Actions for SUP-000126',exact:true}).click();await page.getByRole('menuitem',{name:'Mark as solved',exact:true}).click();await expect(root.locator('td[data-label="Status"]')).toHaveText('Solved');await root.getByRole('button',{name:'Clear filters',exact:true}).click();
      await page.setViewportSize({width:1366,height:1000});const actions=root.getByRole('button',{name:'Actions for SUP-000123',exact:true});await actions.click();
      await expect(page.getByRole('menuitem',{name:'Reply',exact:true})).toBeFocused();
      await page.keyboard.press('ArrowDown');await expect(page.getByRole('menuitem',{name:'Mark as solved',exact:true})).toBeFocused();
      await page.keyboard.press('Escape');await expect(actions).toBeFocused();await actions.click();
      const menuBounds=await page.getByRole('menu').boundingBox();expect(menuBounds.x).toBeGreaterThanOrEqual(0);expect(menuBounds.y).toBeGreaterThanOrEqual(0);expect(menuBounds.x+menuBounds.width).toBeLessThanOrEqual(1366);expect(menuBounds.y+menuBounds.height).toBeLessThanOrEqual(1000);
      await page.screenshot({path:resolve(output,'demo-admin-menu-1366.png'),fullPage:true});await page.getByRole('menuitem',{name:'Reply',exact:true}).click();
      const conversation=root.getByRole('region',{name:'Support conversation',exact:true});await expect(root.locator('.support-detail .support-message-text')).toHaveText('<b>Plain text</b>\nPlease help me check the invoice date.');expect(await root.locator('b').count()).toBe(0);
      const send=conversation.getByRole('button',{name:'Send reply',exact:true});await expect(send).toBeDisabled();await conversation.getByLabel('Your reply',{exact:true}).fill('  Reply <b>Plain text</b>\nSecond line  ');await send.click();await expect(conversation.getByRole('alert')).toContainText('Fixture reply retry');await expect(conversation.getByLabel('Your reply',{exact:true})).not.toHaveValue('');await send.click();await expect(conversation.getByRole('status').filter({hasText:'Reply sent'})).toBeVisible();await expect(root.getByLabel('Ticket status',{exact:true})).toHaveValue('in_progress');
      await expect(conversation.locator('.support-reply-text')).toHaveText('Reply <b>Plain text</b>\nSecond line');
      const before=replyReads;await conversation.getByRole('button',{name:'Refresh replies',exact:true}).click();await expect.poll(()=>replyReads).toBe(before+1);
      await root.getByLabel('Ticket status',{exact:true}).selectOption('solved');await expect(root.getByLabel('Ticket status',{exact:true})).toHaveValue('solved');
      for(const width of [1366,1024,390])await capture(page,root,'demo-admin-thread',width);
      await root.getByRole('button',{name:'Back to tickets',exact:true}).click();await search.fill('SUP-000123');await root.getByRole('button',{name:'Actions for SUP-000123',exact:true}).click();await page.getByRole('menuitem',{name:'Delete',exact:true}).click();await page.getByRole('button',{name:'Cancel',exact:true}).click();expect(deletes).toBe(0);
      await root.getByRole('button',{name:'Actions for SUP-000123',exact:true}).click();await page.getByRole('menuitem',{name:'Delete',exact:true}).click();await page.getByRole('button',{name:'Delete ticket',exact:true}).click();await expect(page.getByRole('alertdialog')).toContainText('Fixture delete retry');await page.getByRole('button',{name:'Delete ticket',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);expect(deletes).toBe(2);await expect(root.locator('.metric').first()).toContainText('64');
      checks.push('Admin PASS: 65 browser-only tickets; 25/25/15 pagination; instant status filters and status sorting; all search fields; no-results/clear; 3-dot Reply/Solved/Delete; reply retry; auto In progress; status change; delete confirmation/cancel/retry; plain-text safety.');
    }else{
      await expect(root.locator('tbody tr')).toHaveCount(10);
      const compose=page.locator('.landlord-support'),send=compose.getByRole('button',{name:'Send message',exact:true});await expect(send).toBeDisabled();await compose.getByLabel('Subject',{exact:true}).fill('  Help updating building details  ');await expect(send).toBeDisabled();await compose.getByLabel('Your message',{exact:true}).fill('  Please help. <b>Plain text</b>\nSecond line  ');
      await send.click();await expect(compose.getByRole('alert')).toContainText('Fixture send retry');await expect(compose.getByLabel('Subject',{exact:true})).not.toHaveValue('');await expect(compose.getByLabel('Your message',{exact:true})).not.toHaveValue('');await send.click();await expect(compose.getByRole('status')).toContainText('SUP-000999');await expect(compose.getByLabel('Subject',{exact:true})).toHaveValue('');await expect(compose.getByLabel('Your message',{exact:true})).toHaveValue('');
      await root.getByRole('button',{name:'View replies',exact:true}).first().click();await expect(root.locator('.support-message-text')).toHaveText('Please help. <b>Plain text</b>\nSecond line');expect(await root.locator('b').count()).toBe(0);
      for(const width of [1366,1024,390])await capture(page,page.locator('.support-tickets-page'),'demo-landlord',width);
      await root.getByRole('button',{name:'Close conversation',exact:true}).click();await expect(root.getByRole('region',{name:'Support conversation',exact:true})).toHaveCount(0);
      const before=reads;await root.getByRole('button',{name:'Refresh messages',exact:true}).click();await expect.poll(()=>reads).toBe(before+1);
      checks.push('Landlord PASS: subject + message required; trimmed payload; failure retains both fields; success shows ticket number and clears fields; history/status/reply counts; 10/page; View replies/Close/Refresh; escaped text.');
    }
    await context.close();
  }
}finally{await browser.close();writeFileSync(resolve(output,workflowOnly?'../workflow-validation.json':'../validation.json'),JSON.stringify({results,checks},null,2));}
if(results.some(r=>r.pageOverflow||r.cardOverflow.length||r.smallControls.length||r.tallRows.length||r.a11y.length))throw Error('Ticket layout checks failed; see validation.json');
console.log(checks.join('\n'));
