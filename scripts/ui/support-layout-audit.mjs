// Local, read-only screenshots and layout checks. Support mutations are never sent.
import { chromium } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
const stage = process.argv[2];
if (!['before', 'after'].includes(stage)) throw Error('Specify before or after');
const output = resolve('.cache/support-redesign', stage);
mkdirSync(output, {recursive:true});
if (stage === 'before') for (const file of ['support.tsx','ui.tsx','platform-workspace.tsx']) copyFileSync('apps/web/src/components/'+file, resolve(output,'../'+file+'.baseline'));
const browser = await chromium.launch({executablePath:join(process.env.USERPROFILE,'AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe')});
const results = [], inventory = {};
try {
  for (const role of ['landlord','admin']) {
    const fixture = JSON.parse(readFileSync(role === 'admin' ? '.cache/phase1/fixtures.json' : '.cache/phase2/fixtures.json','utf8'));
    if(!String(fixture.label).startsWith('SYNTHETIC_'))throw Error('Only explicitly synthetic login fixtures are allowed');
    const credentials = role === 'admin' ? fixture.users.operator : fixture;
    const context = await browser.newContext({viewport:{width:1366,height:1000}});
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    // No support data writes, even if a test accidentally presses Send.
    await page.route('**/api/v1/**/support-messages**',route => route.request().method() === 'GET' ? route.continue() : route.abort());
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:3000/login');
    await page.getByLabel('Email address',{exact:true}).fill(credentials.email);
    await page.getByLabel('Password',{exact:true}).fill(credentials.password);
    const loginResponse=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    const login=(await (await loginResponse).json()).data;
    await page.waitForURL('**/connected');
    if(role==='admin') {
      // Count existing records only; never seed the database.
      const records=[]; let after;
      do {
        const response=await context.request.get('http://127.0.0.1:4000/api/v1/platform/support-messages'+(after?'?after='+encodeURIComponent(after):''),{headers:{Authorization:'Bearer '+login.accessToken}});
        if(!response.ok()) throw Error('Cannot read support inventory: '+response.status());
        const data=(await response.json()).data; records.push(...data.items); after=data.nextAfter;
      } while(after);
      const synthetic=records.filter(r=>/^Synthetic support account [0-9a-f-]{36}$/i.test(r.accountName));
      Object.assign(inventory,{totalConversations:records.length,syntheticConversations:synthetic.length,syntheticAccounts:new Set(synthetic.map(r=>r.accountId)).size,loadedFirstPage:Math.min(100,records.length)});
      await page.getByRole('button',{name:'Support messages',exact:true}).click();
      await page.locator('.support-inbox-list .support-message-text, .support-inbox-layout .support-message-text').first().waitFor();
      await page.getByRole('button',{name:'Reply',exact:true}).first().click();
    } else {
      await page.locator('#landlord-content').waitFor();
      await page.evaluate(()=>location.hash='support');
    }
    await page.getByRole('button',{name:'Refresh messages',exact:true}).waitFor();
    const supportRoot=page.getByRole('region',{name:role==='admin'?'Support inbox':'Your support messages',exact:true});
    await supportRoot.locator(stage==='after'?'.support-list-table tbody tr':role==='admin'?'.support-inbox-list article':'.support-history-item').first().waitFor();
    await supportRoot.getByRole('button',{name:'Refresh replies',exact:true}).waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll('button')].find(button=>button.textContent==='Refresh replies'&&!button.disabled));
    for(const width of [1366,1024,390]) {
      await page.setViewportSize({width,height:width===390?844:1000});
      await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0)});
      await page.waitForTimeout(150);
      const checks=await page.evaluate(role=>{
        const root=document.querySelector(role==='admin'?'#platform-content':'#landlord-content');
        const visible=n=>!n.closest('[hidden]')&&n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0&&getComputedStyle(n).visibility!=='hidden';
        const description=n=>n.tagName+'.'+String(n.className).slice(0,80);
        const cardOverflow=[],clippedInputs=[],tallRows=[],smallControls=[];
        for(const card of root.querySelectorAll('.card')) {
          if(!visible(card))continue;
          const b=card.getBoundingClientRect();
          for(const n of card.querySelectorAll('*')) {
            if(!visible(n)||n.closest('svg')||n.tagName==='OPTION')continue;
            const scroll=n.parentElement?.closest('.table-scroll');
            if(scroll&&getComputedStyle(scroll).overflowX==='auto'&&!scroll.closest('.support-inbox-layout'))continue;
            const r=n.getBoundingClientRect();
            if(r.right>b.right+1||r.left<b.left-1)cardOverflow.push(description(n));
          }
        }
        for(const n of root.querySelectorAll('input,textarea,select'))if(visible(n)&&n.getBoundingClientRect().right>root.getBoundingClientRect().right+1)clippedInputs.push(description(n));
        for(const n of root.querySelectorAll('.support-inbox-layout tbody tr'))if(n.getBoundingClientRect().height>300)tallRows.push(n.getBoundingClientRect().height);
        for(const n of root.querySelectorAll('button,input,select'))if(visible(n)&&n.getBoundingClientRect().height<43.5)smallControls.push({element:description(n),height:n.getBoundingClientRect().height,markup:n.outerHTML.slice(0,200)});
        return {pageOverflow:document.documentElement.scrollWidth>innerWidth+1,cardOverflow:[...new Set(cardOverflow)],clippedInputs,tallRows,smallControls,pageHeight:document.documentElement.scrollHeight,visibleRows:[...root.querySelectorAll('.data-table tbody tr')].filter(visible).length};
      },role);
      const accessibility=stage==='after' ? (await new AxeBuilder({page}).include(role==='admin'?'#platform-content':'.landlord-support').withTags(['wcag2a','wcag2aa']).analyze()).violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})) : [];
      const screenshot=resolve(output,`${role}-${width}.png`);
      await page.screenshot({path:screenshot,fullPage:true});
      results.push({role,width,...checks,accessibility,errors:[...errors],screenshot});
      console.log(JSON.stringify(results.at(-1)));
    }
    if(stage==='after'&&role==='admin') {
      const search=page.getByLabel('Search conversations',{exact:true});
      await search.fill('no-results-support-audit');
      await page.getByRole('heading',{name:"No results for 'no-results-support-audit'"}).waitFor();
      await page.getByRole('button',{name:'Clear search',exact:true}).click();
      await page.setViewportSize({width:1366,height:1000});
      if(await page.locator('.support-inbox-layout tbody tr').count()!==25)throw Error('Expected 25 inbox rows');
      const first=await page.locator('.support-inbox-layout tbody tr').first().innerText();
      await page.getByRole('button',{name:'Next page',exact:true}).click();
      if(first===await page.locator('.support-inbox-layout tbody tr').first().innerText())throw Error('Pagination did not advance');
      await page.getByRole('button',{name:'Previous page',exact:true}).click();
      if(first!==await page.locator('.support-inbox-layout tbody tr').first().innerText())throw Error('Pagination did not restore order');
      await search.fill('<b>Plain text</b>');
      await page.waitForTimeout(100);
      if(await page.locator('.support-inbox-layout b').count())throw Error('User text rendered as HTML');
      inventory.searchPagination='PASS: no results, clear, next/previous, literal text search; existing loaded records';
    }
    await context.close();
  }
} finally {
  writeFileSync(resolve(output,'results.json'),JSON.stringify({results,inventory},null,2));
  await browser.close();
}
if(stage==='after'&&results.some(r=>r.pageOverflow||r.cardOverflow.length||r.clippedInputs.length||r.tallRows.length||r.smallControls.length||r.accessibility.length||r.errors.length))throw Error('Support layout audit failed; see results.json');
