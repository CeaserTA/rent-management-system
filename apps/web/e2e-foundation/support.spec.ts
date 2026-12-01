import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const fixture = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
if (fixture.label !== 'SYNTHETIC_PHASE_1_ONLY') throw Error('Synthetic fixtures only.');
const api = 'http://127.0.0.1:4000/api/v1';
const run = randomUUID(), email = 'support-' + run + '@example.test', password = randomUUID() + randomUUID();
let accountId: string;
async function command(path: string, body: unknown, token?: string) {
  const response = await fetch(api + path, {
    method: 'POST', headers: {'Content-Type':'application/json',Origin:'http://127.0.0.1:3000','Idempotency-Key':randomUUID(),...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(body),
  });
  expect(response.ok).toBeTruthy();
  return (await response.json()).data;
}
test.beforeAll(async () => {
  const admin = await command('/auth/login',{email:fixture.users.operator.email,password:fixture.users.operator.password});
  const account = await command('/platform/accounts',{
    name:'Synthetic support account '+run,principalEmail:email,principalName:'Synthetic Support Landlord',landlordLegalName:'Synthetic Support Landlord',partyType:'person',defaultCurrency:'UGX',timezone:'Africa/Kampala',locale:'en-UG',
  },admin.accessToken);
  accountId=account.id;
  const token=new URLSearchParams(new URL(account.invitation.setupUrl).hash.slice(1)).get('token');
  await command('/invitations/accept',{token,password});
});
async function login(page: Page, loginEmail = email, loginPassword = password) {
  await page.goto('/login');
  await page.getByLabel('Email address',{exact:true}).fill(loginEmail);
  await page.getByLabel('Password',{exact:true}).fill(loginPassword);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.waitForURL('**/connected');
}

test('SUP-001 SUP-002 SUP-003 ACC-002 LP-11 LP-13 LP-40: sidebar support delivers admin replies back to the landlord',async ({page,browser}) => {
  // A dashboard report error must not prevent opening the separate Support page.
  await page.route('**/reports/rental-summary?**',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Synthetic report unavailable'}})}));
  let failOnce=true;
  await page.route('**/accounts/'+accountId+'/support-messages',route=>{
    if(route.request().method()==='POST' && failOnce){failOnce=false;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Synthetic support retry'}})});}
    return route.continue();
  });
  await login(page);
  const navigation=page.getByRole('navigation',{name:'Landlord workspace'});
  await expect(page.locator('.landlord-support')).toHaveCount(0);
  await expect(navigation.getByRole('link',{name:'Support',exact:true})).toBeVisible();
  await navigation.getByRole('link',{name:'Support',exact:true}).click();
  await expect(page).toHaveURL(/\/connected#support$/);
  await expect(page.getByRole('region',{name:'Support workspace',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region',{name:'Support workspace',exact:true})).toBeVisible();
  const support=page.locator('.landlord-support');
  await expect(support.getByRole('heading',{name:'Support',exact:true})).toBeVisible();
  await expect(support).toContainText('For Support, Feedback or any inquiries please send us a message and we will get back to you in 24 hours.');
  const send=support.getByRole('button',{name:'Send message',exact:true});
  await expect(send).toBeDisabled();
  const message='SYNTHETIC SUPPORT '+run+'\nPlease help with this example. <b>Plain text</b>';
  await support.getByLabel('Your message',{exact:true}).fill(message);
  await send.click();
  await expect(support.getByRole('alert')).toContainText('Synthetic support retry');
  await expect(support.getByLabel('Your message',{exact:true})).toHaveValue(message);
  await send.click();
  await expect(support.getByRole('status')).toContainText('Your message has been sent to the platform admin.');
  await expect(support.getByLabel('Your message',{exact:true})).toHaveValue('');
  await page.setViewportSize({width:390,height:844});
  await support.scrollIntoViewIfNeeded();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  expect((await new AxeBuilder({page}).include('.landlord-support').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
  await support.screenshot({path:'../../.cache/support-replies-form-mobile.png'});
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  await navigation.getByRole('link',{name:'Dashboard',exact:true}).click();
  await expect(page).toHaveURL(/\/connected#overview$/);
  await expect(page.locator('.landlord-support')).toHaveCount(0);
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  await navigation.getByRole('link',{name:'Support',exact:true}).click();
  await expect(page.getByRole('region',{name:'Support workspace',exact:true})).toBeVisible();

  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  try {
    const admin=await context.newPage();
    await login(admin,fixture.users.operator.email,fixture.users.operator.password);
    await admin.getByRole('button',{name:'Support messages',exact:true}).click();
    const inbox=admin.getByRole('region',{name:'Support inbox',exact:true});
    await expect(inbox.locator('.support-message-text').filter({hasText:run})).toHaveText(message);
    await expect(inbox).toContainText(email);
    await expect(inbox).toContainText('Synthetic support account '+run);
    await expect(inbox.locator('b',{hasText:'Plain text'})).toHaveCount(0);
    await admin.reload();
    await admin.getByRole('button',{name:'Support messages',exact:true}).click();
    await expect(admin.getByRole('region',{name:'Support inbox'}).locator('.support-message-text').filter({hasText:run})).toHaveText(message);
    const article=admin.getByRole('region',{name:'Support inbox'}).locator('article.support-body').filter({hasText:run});
    await article.getByRole('button',{name:'Reply',exact:true}).click();
    const conversation=article.getByRole('region',{name:'Support conversation',exact:true});
    await expect(conversation.getByRole('button',{name:'Send reply',exact:true})).toBeDisabled();
    let replyFailure=true;
    await admin.route('**/platform/support-messages/*/replies',route=>{
      if(route.request().method()==='POST' && replyFailure){replyFailure=false;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Synthetic reply retry'}})});}
      return route.continue();
    });
    const reply='SYNTHETIC ADMIN RESPONSE '+run+'\nHere is the response. <b>Plain text only</b>';
    await conversation.getByLabel('Your reply',{exact:true}).fill(reply);
    await conversation.getByRole('button',{name:'Send reply',exact:true}).click();
    await expect(conversation.getByRole('alert')).toContainText('Synthetic reply retry');
    await expect(conversation.getByLabel('Your reply',{exact:true})).toHaveValue(reply);
    await conversation.getByRole('button',{name:'Send reply',exact:true}).click();
    await expect(conversation.getByRole('status').filter({hasText:'Reply sent to the landlord.'})).toBeVisible();
    await expect(conversation.getByLabel('Your reply',{exact:true})).toHaveValue('');
    await expect(conversation.locator('.support-reply-text')).toHaveText(reply);
    await expect(conversation.locator('b',{hasText:'Plain text only'})).toHaveCount(0);

    const history=page.getByRole('region',{name:'Your support messages',exact:true});
    await history.getByRole('button',{name:'Refresh messages',exact:true}).click();
    await expect(history.locator('.support-reply-text')).toHaveText(reply);
    await expect(history.getByLabel('Your reply',{exact:true})).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('region',{name:'Your support messages',exact:true}).locator('.support-reply-text')).toHaveText(reply);
    await page.getByRole('region',{name:'Your support messages',exact:true}).screenshot({path:'../../.cache/support-replies-landlord-mobile.png'});
    expect((await new AxeBuilder({page}).include('.support-history').withTags(['wcag2a','wcag2aa']).analyze()).violations).toEqual([]);
    await admin.reload();
    await admin.getByRole('button',{name:'Support messages',exact:true}).click();
    await article.getByRole('button',{name:'Reply',exact:true}).click();
    await expect(article.locator('.support-reply-text')).toHaveText(reply);
    await admin.screenshot({path:'../../.cache/support-replies-admin-desktop.png',fullPage:false});
  } finally {await context.close();}
});
