// Browser-only fixtures: no support POST or fixture is sent to the database.
import {chromium, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
const output=resolve('.cache/support-redesign');mkdirSync(output,{recursive:true});
const checks=[];
// Protect the existing domain boundary using the captured pre-redesign source.
function contracts(source){
  const ast=ts.createSourceFile('support.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const printer=ts.createPrinter({removeComments:true});const result=[];
  function walk(node){
    if((ts.isFunctionDeclaration(node)&&node.name?.text==='send') ||
      (ts.isCallExpression(node)&&(['useState','useEffect'].includes(node.expression.getText(ast))||node.expression.getText(ast).startsWith('supportClient.'))))result.push(printer.printNode(ts.EmitHint.Unspecified,node,ast));
    ts.forEachChild(node,walk);
  }walk(ast);return result.sort();
}
expect(contracts(readFileSync('apps/web/src/components/support.tsx','utf8'))).toEqual(contracts(readFileSync(output+'/support.tsx.baseline','utf8')));
checks.push('PASS: existing send functions, hooks, state declarations and supportClient calls match the pre-redesign source');
const browser=await chromium.launch({executablePath:join(process.env.USERPROFILE,'AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe')});
try {
  for(const role of ['landlord','admin']){
    const fixture=JSON.parse(readFileSync(role==='admin'?'.cache/phase1/fixtures.json':'.cache/phase2/fixtures.json','utf8'));
    if(!String(fixture.label).startsWith('SYNTHETIC_'))throw Error('Only explicitly synthetic login fixtures are allowed');
    const credentials=role==='admin'?fixture.users.operator:fixture;
    const accountId=fixture.accountId||randomUUID();
    const messages=Array.from({length:65},(_,i)=>({id:randomUUID(),accountId:i<35?accountId:'another-test-account',accountName:i<35?'Alpha Estate':'Beta Court',senderName:'Sample Landlord '+i,senderEmail:i===0?'a'.repeat(180)+'@example.test':'sample'+i+'@example.test',message:i===0?'<b>Plain text</b>\nSecond line, kept as text.':'Example inquiry '+i,createdAt:new Date(Date.UTC(2026,10,26,12,0)-i*60000).toISOString()}));
    let replies=[{id:randomUUID(),messageId:messages[0].id,responderName:'Platform Administrator',message:'<b>Plain text</b>\nSupport response',createdAt:messages[0].createdAt}];
    let reads=0,replyReads=0,sends=0,replySends=0,failSend=true,failReply=true;
    const context=await browser.newContext({viewport:{width:1366,height:1000}});const page=await context.newPage();
    let confirmations=0;page.on('dialog',async dialog=>{confirmations++;await dialog.accept()});
    await page.route('**/api/v1/**/support-messages**',async route=>{
      const request=route.request(),isReply=/\/replies(?:\?|$)/.test(request.url());
      if(request.method()==='GET'){
        if(isReply)replyReads++;else reads++;
        return route.fulfill({json:{data:{items:isReply?replies:messages,nextAfter:null}}});
      }
      if(request.method()!=='POST')throw Error('Unexpected support mutation');
      const body=request.postDataJSON();
      expect(body.message).toBe(body.message.trim());
      if(isReply){replySends++;if(failReply){failReply=false;return route.fulfill({status:503,json:{error:{message:'Fixture reply retry'}}})}}
      else {sends++;if(failSend){failSend=false;return route.fulfill({status:503,json:{error:{message:'Fixture send retry'}}})}}
      const record={id:randomUUID(),messageId:messages[0].id,responderName:'Platform Administrator',message:body.message,createdAt:'2026-11-26T12:30:00.000Z'};
      if(isReply)replies=[record,...replies];else messages.unshift({...messages[0],...record});
      return route.fulfill({json:{data:{id:record.id,createdAt:record.createdAt}}});
    });
    await page.goto('http://127.0.0.1:3000/login');
    await page.getByLabel('Email address',{exact:true}).fill(credentials.email);await page.getByLabel('Password',{exact:true}).fill(credentials.password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL('**/connected');
    if(role==='admin')await page.getByRole('button',{name:'Support messages',exact:true}).click();
    else {await page.locator('#landlord-content').waitFor();await page.evaluate(()=>location.hash='support')}
    const root=page.getByRole('region',{name:role==='admin'?'Support inbox':'Your support messages',exact:true});
    await expect(root.getByRole('button',{name:'Refresh messages',exact:true})).toBeEnabled();
    const oldReads=reads;await root.getByRole('button',{name:'Refresh messages',exact:true}).click();await expect.poll(()=>reads).toBe(oldReads+1);
    if(role==='admin'){
      await expect(root.getByRole('heading',{name:'Select a conversation to read and reply',exact:true})).toBeVisible();
      await expect(page.locator('.support-inbox-layout tbody tr')).toHaveCount(25);
      const search=page.getByLabel('Search conversations',{exact:true});
      for(const term of ['Beta Court','Sample Landlord 42','sample42@example.test','Example inquiry 42']){
        await search.fill(term);await expect(root.locator('.support-inbox-list')).toContainText(term);
      }
      await search.fill('missing-xyz');await expect(root.getByRole('heading',{name:"No results for 'missing-xyz'",exact:true})).toBeVisible();
      await root.getByRole('button',{name:'Clear search',exact:true}).click();await expect(page.locator('.support-inbox-layout tbody tr')).toHaveCount(25);
      await root.getByRole('button',{name:'Next page',exact:true}).click();await expect(root.locator('.table-footer')).toContainText('26–50');
      await root.getByRole('button',{name:'Next page',exact:true}).click();await expect(page.locator('.support-inbox-layout tbody tr')).toHaveCount(15);
      await root.getByRole('button',{name:'Previous page',exact:true}).click();await root.getByRole('button',{name:'Previous page',exact:true}).click();
      await expect(root.locator('.support-message-text').first()).toHaveText('<b>Plain text</b>\nSecond line, kept as text.');
      await root.getByRole('button',{name:'Reply',exact:true}).first().click();
      await expect(root.locator('.support-detail .support-message-text')).toHaveText('<b>Plain text</b>\nSecond line, kept as text.');
      checks.push('PASS: admin 65 browser-only conversations; 25/25/15 pages; account/name/email/message search; no-results; clear search; literal preview/thread text');
    } else {
      await expect(page.locator('.support-history tbody tr')).toHaveCount(10);
      const compose=page.locator('.landlord-support');const send=compose.getByRole('button',{name:'Send message',exact:true});
      await expect(send).toBeDisabled();await expect(send).toHaveAttribute('title','Type a message to send');
      await compose.getByLabel('Your message',{exact:true}).fill('   ');await expect(send).toBeDisabled();
      await compose.getByLabel('Your message',{exact:true}).fill('  Fixture message\n<b>Plain text</b>  ');await send.click();
      await expect(compose.getByRole('alert')).toContainText('Fixture send retry');await expect(compose.getByLabel('Your message',{exact:true})).not.toHaveValue('');
      await send.click();await expect(compose.getByRole('status')).toContainText('Your message has been sent');await expect(compose.getByLabel('Your message',{exact:true})).toHaveValue('');
      expect(sends).toBe(2);checks.push('PASS: landlord Send unchanged: whitespace disabled; trimmed payload; failure retains draft; success clears draft and refreshes history; 10 per page');
    }
    const conversation=root.getByRole('region',{name:'Support conversation',exact:true});
    await expect(conversation.locator('.support-reply-text').first()).toHaveText('<b>Plain text</b>\nSupport response');
    const oldReplyReads=replyReads;await conversation.getByRole('button',{name:'Refresh replies',exact:true}).click();await expect.poll(()=>replyReads).toBe(oldReplyReads+1);
    if(role==='admin'){
      const send=conversation.getByRole('button',{name:'Send reply',exact:true});await expect(send).toBeDisabled();
      await conversation.getByLabel('Your reply',{exact:true}).fill('  Fixture reply\n<b>Plain text</b>  ');await send.click();
      await expect(conversation.getByRole('alert')).toContainText('Fixture reply retry');await expect(conversation.getByLabel('Your reply',{exact:true})).not.toHaveValue('');
      await send.click();await expect(conversation.getByRole('status').filter({hasText:'Reply sent to the landlord'})).toBeVisible();
      await expect(conversation.getByLabel('Your reply',{exact:true})).toHaveValue('');await expect(conversation.locator('.support-reply-text').last()).toHaveText('Fixture reply\n<b>Plain text</b>');
      expect(replySends).toBe(2);checks.push('PASS: admin Reply unchanged: failure retains draft; trimmed payload; success clears draft and refreshes replies');
    }
    expect(await root.locator('b').count()).toBe(0);
    for(const width of [1366,1024,390]){
      await page.setViewportSize({width,height:1000});
      const violations=(await new AxeBuilder({page}).include(role==='admin'?'.support-inbox-page':'.support-history').withTags(['wcag2a','wcag2aa']).analyze()).violations;
      expect(violations).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    }
    await root.getByRole('button',{name:'Close conversation',exact:true}).first().click();await expect(root.getByRole('region',{name:'Support conversation',exact:true})).toHaveCount(0);expect(confirmations).toBe(0);
    await root.getByRole('button',{name:role==='admin'?'Reply':'View replies',exact:true}).first().click();await expect(root.getByRole('region',{name:'Support conversation',exact:true})).toBeVisible();
    checks.push('PASS: '+role+' Refresh messages, Refresh replies, Close conversation, '+(role==='admin'?'Reply selection':'View replies')+'; no confirmation existed; WCAG A/AA axe and no horizontal scroll at all 3 widths');
    await context.close();
  }
} finally {await browser.close();writeFileSync(output+'/interactions.json',JSON.stringify(checks,null,2));}
console.log(checks.join('\n'));
