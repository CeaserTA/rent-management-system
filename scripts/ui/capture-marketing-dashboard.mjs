// Capture the actual connected dashboard with browser-only demonstration fixtures.
// Every API request is intercepted. No login, database seeding or business writes.
import {chromium, expect} from '@playwright/test';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

const output = resolve('apps/landing/public/screenshots');
mkdirSync(output, {recursive:true});
const accountId = '22222222-2222-4222-8222-222222222222';
const context = {accountId,accountName:'Bukoto Portfolio (demo)',contextId:'33333333-3333-4333-8333-333333333333',contextType:'membership',role:'landlord'};
const user = {id:'11111111-1111-4111-8111-111111111111',displayName:'Sarah Demo'};
const properties = [
  {id:'demo-building-1',name:'Bukoto Court',units:8,occupied:7,cash:6200000},
  {id:'demo-building-2',name:'Kibuli Heights',units:10,occupied:9,cash:7800000},
  {id:'demo-building-3',name:'Garden Apartments',units:6,occupied:5,cash:4600000},
].map(row => ({...row,addressLine1:'Example Road',city:'Kampala',district:'Kampala',countryCode:'UG',propertyType:'residential',currency:'UGX',timezone:'Africa/Kampala',state:'active',version:1,totalFloors:3,totalParkingSlots:8,vacant:row.units-row.occupied,reserved:0,manage:true,manageOwnership:true,ownershipReady:true}));
const financial = {currency:'UGX',totalInvoiced:21000000,cashReceived:18600000,totalAllocated:18600000,outstandingBalance:2400000,unappliedOrdinaryCredit:0,designatedAdvanceRent:0,securityDepositsHeld:12000000,recordedExpenses:1200000,authorizedExpenses:1200000,collectedLessAuthorizedExpenses:17400000};
const invoices = [1,2,3].map(index => ({id:'demo-invoice-'+index,currency:'UGX',documentState:'issued',balanceDue:'800000',periodStart:'2026-11-01',invoiceNumber:'DEMO-INV-00'+index}));
const receipts = [800000,900000,650000,750000].map((amount,index) => ({id:'demo-receipt-'+index,propertyId:properties[index%3].id,propertyName:properties[index%3].name,tenantName:'Example tenant '+(index+1),unitName:'A-0'+(index+1),amountReceived:amount,currency:'UGX',receivedAt:'2026-11-26T09:00:00Z',method:'cash',receiptNumber:'DEMO-RCT-00'+(index+1),state:'posted'}));
const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || join(process.env.USERPROFILE,'AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe')});
const requests = [], unexpected = [], pageErrors = [];
let lastPage;
try {
  for (const [name,width,height] of [['desktop',1100,688],['phone',390,786]]) {
    const browserContext = await browser.newContext({viewport:{width,height},deviceScaleFactor:2,locale:'en-UG',timezoneId:'Africa/Kampala',serviceWorkers:'block'});
    const page = await browserContext.newPage();
    lastPage = page;
    page.on('pageerror',error=>pageErrors.push(error.message));
    await page.clock.install({time:new Date('2026-11-27T08:00:00Z')});
    await page.route('**/api/v1/**',async route => {
      const url=new URL(route.request().url()), path=url.pathname.replace('/api/v1','');
      requests.push({path,method:route.request().method(),intercepted:true});
      const headers={'Access-Control-Allow-Origin':'http://127.0.0.1:3000','Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type, Authorization, X-CSRF-Token','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
      if (route.request().method()==='OPTIONS') return route.fulfill({status:204,headers});
      let data;
      if(path==='/auth/me') data={user,contexts:[context],platformPermissions:[],activeContext:context};
      else if(path==='/auth/sessions') data=[];
      else if(path==='/auth/active-account') data={accessToken:'demonstration-only-not-a-credential'};
      else if(path===`/accounts/${accountId}/foundation`) data={account:{id:accountId,name:context.accountName,currency:'UGX',timezone:'Africa/Kampala'},role:'landlord',services:{database:true,queue:true,storageAvailable:true,storageDriver:'local',recoveryTransport:'dev-spool'},domainModulesConnected:true};
      else if(path.endsWith('/foundation/resources') || path.endsWith('/files')) data=[];
      else if(path.endsWith('/reports/dashboard')) data={periodStart:'2026-11-01',periodEnd:'2026-11-27',portfolio:{propertiesCount:3,totalUnits:24,occupiedUnits:21,reservedUnits:0,vacantUnits:3,occupancyRatePercent:87.5},financialByCurrency:[financial],overdueSummary:{overdueInvoicesCount:3,totalsByCurrency:{UGX:2400000}},upcomingLeaseExpiries:[{leaseId:'demo-lease-1'},{leaseId:'demo-lease-2'}]};
      else if(path.endsWith('/reports/rental-summary')) {
        const day=Number((url.searchParams.get('periodEnd')??'2026-11-27').slice(-2));
        const cash=day===27?18600000:Math.round(18600000*Math.min(day/27,1)/100000)*100000;
        data={byCurrency:[{...financial,cashReceived:cash}],byProperty:properties.map(property=>({...financial,propertyId:property.id,propertyName:property.name,cashReceived:property.cash}))};
      }
      else if(path.endsWith('/properties')) data={items:properties,nextAfter:null};
      else if(path.endsWith('/invoices')) data={items:invoices,nextAfter:null};
      else if(path.endsWith('/payments')) data={items:receipts};
      else {unexpected.push(path);return route.fulfill({status:404,headers,json:{error:{message:'Unrecognized demonstration fixture'}}});}
      return route.fulfill({status:200,headers,json:{data}});
    });
    await page.goto('http://127.0.0.1:3000/connected');
    await expect(page.locator('#landlord-content .metric')).toHaveCount(4,{timeout:30000});
    await expect(page.getByRole('heading',{name:'Good morning, Sarah.',exact:true})).toBeVisible();
    await expect(page.locator('.chart-summary')).toContainText('18,600,000');
    await expect(page.locator('#landlord-content [role="alert"]')).toHaveCount(0);
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(image=>image.decode().catch(()=>{})));window.scrollTo(0,0);});
    await page.screenshot({path:join(output,'dashboard-'+name+'.png'),animations:'disabled'});
    await browserContext.close();
  }
  if(unexpected.length || pageErrors.length) throw Error(JSON.stringify({unexpected,pageErrors}));
  mkdirSync('.cache/landing/hero',{recursive:true});
  writeFileSync('.cache/landing/hero/capture-provenance.json',JSON.stringify({kind:'ACTUAL_DASHBOARD_BROWSER_ONLY_DEMONSTRATION_DATA',source:'apps/web/src/components/landlord-dashboard.tsx',route:'/connected',capturedAt:new Date().toISOString(),viewports:[{name:'desktop',width:1100,height:688,dpr:2},{name:'phone',width:390,height:786,dpr:2}],requests,unexpected,pageErrors,realApiRequests:0,databaseSeeded:false},null,2));
  console.log('Captured actual dashboard at laptop and phone sizes. All API traffic intercepted; no database writes.');
} catch (error) {
  console.error(JSON.stringify({requests,unexpected,pageErrors,url:lastPage?.url(),text:await lastPage?.locator('body').innerText().catch(()=>'' )}));
  throw error;
} finally {await browser.close();}
