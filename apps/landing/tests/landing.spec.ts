import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {publicCatalog} from './public-catalog-fixture';
test.beforeEach(async({page})=>{await page.route('**/api/v1/public/billing',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:publicCatalog})}));});
import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const captures = resolve(process.env.LANDING_CAPTURE_DIR ?? '../../.cache/landing/screenshots');
mkdirSync(captures, {recursive: true});

test('LAND-001 LP-11: one-page sections, actual dashboard captures and FAQ navigation', async ({page}) => {
  const errors: string[] = [];page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Run every building, tenant and rent payment from one place.');
  for (const id of ['features','how-it-works','pricing','faq']) await expect(page.locator('#' + id)).toBeAttached();
  await expect(page.getByText('Made for independent landlords', {exact:true})).toHaveCount(0);
  await expect(page.getByRole('img', {name:/Landlord dashboard on a laptop/})).toBeVisible();
  await expect(page.getByRole('img', {name:/Landlord dashboard on a phone/})).toBeVisible();
  await expect(page.getByText('Actual dashboard. Demonstration data; no customer records.', {exact:true})).toHaveCount(0);
  expect(await page.locator('.product-mockups img').evaluateAll(images=>images.length===2 && images.every(image=>(image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth>0))).toBe(true);
  await expect(page.locator('.hero-assurance,.capability-strip')).toHaveCount(0);
  await expect(page.locator('header').getByRole('button', {name:'Create an account',exact:true})).toHaveCount(0);
  await expect(page.getByText('Account creation is not available yet.', {exact:true})).toHaveCount(0);
  await expect(page.locator('#features .feature-artwork image[href="/images/rental-management-overview.png"]')).toBeAttached();
  await expect(page.locator('.hero .feature-artwork')).toHaveCount(0);
  await expect(page.locator('.feature-topic')).toHaveCount(3);
  await expect(page.locator('.feature-description')).toHaveCount(6);
  const topics = page.locator('.feature-topic');
  await expect(topics.nth(0)).toHaveAttribute('open','');
  await expect(topics.nth(1)).not.toHaveAttribute('open');
  await expect(topics.nth(2)).not.toHaveAttribute('open');
  await expect(topics.nth(0).locator('.feature-topic-intro')).toBeVisible();
  await expect(topics.nth(0).locator('li')).toHaveCount(2);
  await topics.nth(1).locator('summary').focus();await page.keyboard.press('Enter');
  await expect(topics.nth(1)).toHaveAttribute('open','');
  await expect(topics.nth(0)).not.toHaveAttribute('open');
  await expect(topics.nth(1).getByText('Prepare rent invoices, record cash receipts and follow outstanding balances.')).toBeVisible();
  await topics.nth(2).locator('summary').focus();await page.keyboard.press('Space');
  await expect(topics.nth(2)).toHaveAttribute('open','');
  await expect(topics.nth(1)).not.toHaveAttribute('open');
  await topics.nth(0).locator('summary').click();
  const question = page.getByRole('button', {name: 'Does it support joint ownership?', exact: true});
  await question.click();await expect(question).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#faq-answer-2')).toBeVisible();
  await question.click();await expect(page.locator('#faq-answer-2')).toBeHidden();
  await page.getByRole('navigation', {name: 'Main navigation', exact: true}).getByRole('link', {name: 'Pricing', exact: true}).click();
  await expect(page).toHaveURL(/\/#pricing$/);
  expect(errors).toEqual([]);
});

test('PUB-001 PUB-003: shared auth links and published pricing without account writes', async ({page}) => {
  const writes:string[]=[];page.on('request',request=>{if(request.method()!=='GET')writes.push(request.url());});
  await page.goto('/');
  await expect(page.locator('header').getByRole('link',{name:'Sign in',exact:true})).toHaveAttribute('href','http://127.0.0.1:3000/login');
  await expect(page.locator('.hero-actions').getByRole('link',{name:'Get started free',exact:true})).toHaveAttribute('href','http://127.0.0.1:3000/signup');
  await expect(page.locator('.price-card')).toHaveCount(4);
  const growth = page.getByRole('article', { name: 'Growth' }).locator('.plan-price');
  const enterprise = page.getByRole('article', { name: 'Enterprise' });
  const monthly = page.getByRole('button', { name: 'Monthly', exact: true });
  const annually = page.getByRole('button', { name: 'Annually', exact: true });
  await expect(monthly).toHaveAttribute('aria-pressed', 'true');
  await expect(growth).toHaveText(/UGX 180,000\s*\/ month/);
  await annually.focus();
  await page.keyboard.press('Enter');
  await expect(annually).toHaveAttribute('aria-pressed', 'true');
  await expect(growth).toHaveText(/UGX 1,800,000\s*\/ year/);
  await expect(page.getByRole('article', { name: 'Growth' }).getByRole('link')).toHaveAttribute(
    'href', 'http://127.0.0.1:3000/signup?plan=growth&interval=yearly',
  );
  await expect(enterprise.locator('.plan-price')).toHaveText('Custom');
  await expect(enterprise.getByRole('link', { name: 'Contact sales' })).toHaveAttribute('href', '#contact');
  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const pricesFit = await page.locator('.plan-price').evaluateAll(prices => prices.every(price =>
      price.scrollWidth <= price.clientWidth + 1,
    ));
    expect(pricesFit).toBe(true);
  }
  await monthly.click();
  await expect(growth).toHaveText(/UGX 180,000\s*\/ month/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes).toEqual([]);expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});
});

test('PUB-003: unavailable pricing has an honest error state and keeps free signup accessible',async({page})=>{
  await page.route('**/api/v1/public/billing',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
  await page.goto('/');await expect(page.locator('#pricing').getByRole('alert')).toContainText('Pricing is temporarily unavailable');
  await expect(page.locator('.price-card')).toHaveCount(0);
  await expect(page.locator('#pricing').getByRole('link',{name:'Get started free',exact:true})).toHaveAttribute('href','http://127.0.0.1:3000/signup');
});

test('LAND-004 LP-11 LP-40: responsive page, pricing and signup accessibility at three widths', async ({page}) => {
  const results = [];
  await page.goto('/');
  for (const width of [1440,768,375]) {
    await page.setViewportSize({width, height: width < 768 ? 844 : 1000});
    // Bring the lazy footer logo into view before awaiting image decoding.
    await page.locator('.footer-brand img').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth > 0));
    await page.evaluate(async () => {await document.fonts.ready;await Promise.all([...document.images].map(image => image.decode().catch(() => {})));if (document.activeElement instanceof HTMLElement) document.activeElement.blur();window.scrollTo(0,0);});
    const layout = await page.evaluate(() => {
      const visible = (node: Element) => {const box = node.getBoundingClientRect();return box.width > 0 && box.height > 0 && !node.closest('[hidden]');};
      const smallControls = [...document.querySelectorAll('button,input,select,summary')].filter(visible).filter(node => node.getBoundingClientRect().height < 43.5).map(node => ({tag: node.tagName, text: node.textContent?.slice(0,70)}));
      const overflowingCards = [...document.querySelectorAll('.price-card,.ledger-card,.account-dialog,.device-stage,.rental-workflow>li,.feature-topic,.feature-artwork,.finance-summary,.faq-item,.cta-panel,.footer-group,.finance-system-preview')].flatMap(card => {
        const edge = card.getBoundingClientRect();return [...card.querySelectorAll('*')].filter(visible).filter(node => {
          const box=node.getBoundingClientRect();
          // An SVG viewport clips the source PNG's transparent margins; check its painted bounds.
          const viewport=node instanceof SVGImageElement ? node.ownerSVGElement : null;
          const clip=viewport && getComputedStyle(viewport).overflow === 'hidden' ? viewport.getBoundingClientRect() : null;
          const scroll=node.closest('.finance-records-window')?.getBoundingClientRect();
          return Math.min(box.right,clip?.right ?? Infinity,scroll?.right ?? Infinity) > edge.right+1 || Math.max(box.left,clip?.left ?? -Infinity,scroll?.left ?? -Infinity) < edge.left-1;
        }).map(node=>node.tagName + '.' + node.className);
      });
      return {pageOverflow: document.documentElement.scrollWidth > innerWidth+1, smallControls, overflowingCards};
    });
    const featureLayout = await page.locator('#features').evaluate(section => {
      const header = section.querySelector('.feature-introduction')!, body = section.querySelector('.feature-overview')!;
      const heading = section.querySelector('h2')!.getBoundingClientRect(), subtext = header.querySelector('p')!.getBoundingClientRect();
      const artwork = section.querySelector('.feature-artwork')!.getBoundingClientRect(), image = section.querySelector('.feature-artwork svg')!.getBoundingClientRect();
      const topics = section.querySelector('.feature-topics')!.getBoundingClientRect();
      const styles = getComputedStyle(section), headerStyles = getComputedStyle(header), bodyStyles = getComputedStyle(body);
      return {paddingTop:styles.paddingTop, paddingBottom:styles.paddingBottom, headerGap:headerStyles.marginBottom, bodyGap:bodyStyles.columnGap,
        headerColumns:headerStyles.gridTemplateColumns.split(' ').length, bodyColumns:bodyStyles.gridTemplateColumns.split(' ').length,
        headerBottomDifference:Math.abs(heading.bottom-subtext.bottom), leftDifference:Math.abs(heading.left-image.left), imageHeight:image.height,
        bodyTopDifference:Math.abs(artwork.top-topics.top), imageBeforeTopics:artwork.bottom <= topics.top+1};
    });
    expect(featureLayout.paddingTop).toBe(width < 768 ? '48px' : '72px');
    expect(featureLayout.paddingBottom).toBe(featureLayout.paddingTop);
    expect(featureLayout.headerGap).toBe(width < 768 ? '32px' : '36px');
    expect(featureLayout.bodyGap).toBe(width < 768 ? '32px' : '48px');
    expect(featureLayout.headerColumns).toBe(width < 768 ? 1 : 2);
    expect(featureLayout.bodyColumns).toBe(width < 768 ? 1 : 2);
    expect(featureLayout.leftDifference).toBeLessThanOrEqual(1);
    expect(featureLayout.imageHeight).toBeLessThanOrEqual(width < 768 ? 280 : 400);
    if (width < 768) expect(featureLayout.imageBeforeTopics).toBe(true);
    else {expect(featureLayout.headerBottomDifference).toBeLessThanOrEqual(1);expect(featureLayout.bodyTopDifference).toBeLessThanOrEqual(1);}
    const violations = (await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations;
    results.push({width, layout, featureLayout, violations});
    await page.evaluate(() => {if (document.activeElement instanceof HTMLElement) document.activeElement.blur();window.scrollTo(0,0);});
    await page.mouse.move(0,0);
    await page.screenshot({path: resolve(captures, 'landing-' + width + '.png'), fullPage: true});
    // Fixed navigation can paint over an element-only capture while Playwright scrolls it.
    // The unmodified full-page capture above retains navigation and verifies the actual page.
    await page.locator('#features').screenshot({path: resolve(captures, 'features-' + width + '.png'), style: '.site-header,.skip-link{visibility:hidden!important}'});
    for (const [name, selector] of [['finance','.finance-section'], ['workflow','#how-it-works'], ['faq','#faq'], ['closing','.cta-section'], ['footer','.site-footer']]) await page.locator(selector).screenshot({path:resolve(captures,name+'-'+width+'.png'),style:'.site-header,.skip-link{visibility:hidden!important}'});
    await page.locator('#pricing').screenshot({path: resolve(captures, 'pricing-' + width + '.png'), style: '.site-header,.skip-link{visibility:hidden!important}'});
    expect(layout).toEqual({pageOverflow: false, smallControls: [], overflowingCards: []});
    expect(violations).toEqual([]);
    await expect(page.locator('.preview-disclosure')).toHaveCount(0);
    await expect(page.locator('.laptop-mockup')).toBeVisible();
    await expect(page.locator('.phone-mockup')).toBeVisible();
    if (width === 1440) expect(await page.locator('.laptop-mockup').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(700);
    if (width === 375) expect(await page.locator('.phone-mockup').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(180);
  }
  writeFileSync(resolve(captures,'../layout-results.json'), JSON.stringify(results,null,2));
});

test('PUB-001 LAND-004: every account entry uses canonical pages with accessible touch targets',async({page})=>{
  for(const width of [1440,901,768,375]){
    await page.setViewportSize({width,height:1000});await page.goto('/');await expect(page.locator('.price-card')).toHaveCount(4);
    if (width <= 900) await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
    const headerSignup = page.getByRole('banner').getByRole('link', { name: 'Get started free', exact: true });
    await expect(headerSignup).toBeVisible();
    await expect(headerSignup).toHaveAttribute('href', 'http://127.0.0.1:3000/signup');
    await expect(headerSignup).toHaveCSS('background-color', 'rgb(247, 160, 83)');
    expect(await headerSignup.evaluate(link => {
      const bounds = link.getBoundingClientRect();
      return bounds.height >= 44 && bounds.left >= 0 && bounds.right <= window.innerWidth;
    })).toBe(true);
    for(const selector of ['.hero-actions>a:first-child','.closing-signup>a','.footer-create']){
      const link=page.locator(selector);await expect(link).toHaveText('Get started free');await expect(link).toHaveAttribute('href','http://127.0.0.1:3000/signup');expect(await link.evaluate(node=>node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
    for (const plan of publicCatalog.plans) {
      const link = page.getByRole('article', { name: plan.name }).getByRole('link', { name: plan.ctaLabel });
      await expect(link).toHaveAttribute('href', plan.isContactOnly ? '#contact' : 'http://127.0.0.1:3000/signup?plan=' + plan.id);
      expect(await link.evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('navigation',{name:'Footer navigation'}).getByRole('link',{name:'Platform admin',exact:true})).toHaveAttribute('href','http://127.0.0.1:3000/login');
  }
});

test('LAND-001 LAND-002 LP-11: connected fictional workflow and published pricing', async ({page}) => {
  await page.goto('/');
  const workflow = page.locator('.rental-workflow');
  await expect(workflow.locator('dt')).toHaveText(['Building','Unit','Tenant','Lease','Rent invoice','Cash payment','Receipt / record']);
  await expect(workflow).toContainText('Bukoto Court');
  await expect(workflow).toContainText('Example tenant · Unit A-01');
  await expect(workflow).toContainText('UGX 800,000 recorded against the invoice');
  await expect(workflow).toContainText('invoice balance UGX 0');
  await expect(workflow).toHaveAccessibleDescription(/Illustrative example only\. These fictional records/);
  await expect(page.locator('#pricing')).toContainText('There are no automatic charges.');
  await expect(page.locator('#pricing')).not.toContainText('All units count toward your limit');
  await expect(page.locator('#faq').getByRole('heading', { level: 2 })).toHaveText('FAQs');
  const backToTop = page.getByRole('link', { name: 'Back to top' });
  await expect(backToTop.locator('svg')).toHaveClass(/lucide-arrow-up/);
  await backToTop.click();
  await expect(page).toHaveURL(/\/#home$/);
});

test('LAND-004 LP-11: mobile navigation, section anchors and Escape close', async ({page}) => {
  await page.setViewportSize({width:390,height:844});await page.goto('/');
  await page.getByRole('button', {name:'Open navigation',exact:true}).click();
  const nav=page.getByRole('navigation',{name:'Mobile navigation',exact:true});await expect(nav).toBeVisible();
  await nav.getByRole('link',{name:'Features',exact:true}).focus();await page.keyboard.press('Escape');
  await expect(nav).toHaveCount(0);await expect(page.getByRole('button',{name:'Open navigation',exact:true})).toBeFocused();
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();await nav.getByRole('link',{name:'Pricing',exact:true}).click();await expect(nav).toHaveCount(0);await expect(page).toHaveURL(/\/#pricing$/);
});
