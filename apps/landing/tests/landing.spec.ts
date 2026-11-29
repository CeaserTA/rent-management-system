import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const captures = resolve(process.env.LANDING_CAPTURE_DIR ?? '../../.cache/landing/screenshots');
mkdirSync(captures, {recursive: true});

test('LAND-001 LP-11: one-page sections, actual dashboard captures and FAQ navigation', async ({page}) => {
  const errors: string[] = [];page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Run every building, tenant and rent payment from one place.');
  for (const id of ['features','how-it-works','pricing','faq','contact']) await expect(page.locator('#' + id)).toBeAttached();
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

test('LAND-002 LAND-003 LP-11: annual preference, plan selection and honest signup preview without writes', async ({page}) => {
  const writes: string[] = [];page.on('request', request => {if (request.method() !== 'GET') writes.push(request.method() + ' ' + request.url());});
  await page.goto('/');
  await expect(page.locator('.price-card')).toHaveCount(3);
  await expect(page.locator('#pricing .section-heading')).toContainText('plan differences are awaiting confirmation');
  await expect(page.locator('.price-card.featured')).toHaveCount(0);
  await expect(page.locator('.price-pending')).toHaveText(['Price not set', 'Price not set', 'Price not set']);
  await expect(page.locator('.pricing-capabilities li')).toHaveCount(6);
  await expect(page.locator('#pricing')).not.toContainText('Featured plan');
  await expect(page.locator('#pricing')).not.toContainText('no charge today');
  await page.getByRole('button', {name: 'Annually', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Annually', exact: true})).toHaveAttribute('aria-pressed', 'true');
  const growth = page.locator('.price-card').filter({hasText: 'Growth'}).getByRole('button', {name: 'Create an account', exact: true});
  await growth.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Draft plan preference', {exact: true})).toHaveValue('growth');
  await expect(dialog).toContainText('Annual billing preference');
  await dialog.getByRole('button', {name: 'Preview sign-up', exact: true}).click();
  await expect(dialog.getByRole('status')).toHaveCount(0);
  await dialog.getByLabel('Full name', {exact: true}).fill('Example Landlord');
  await dialog.getByLabel('Email address', {exact: true}).fill('landlord@example.test');
  await dialog.getByLabel('Phone number', {exact: true}).fill('not-a-number');
  await dialog.getByRole('button', {name: 'Preview sign-up', exact: true}).click();
  await expect(dialog.getByRole('alert')).toContainText('Enter a phone number');
  await expect(dialog.getByLabel('Phone number', {exact: true})).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByLabel('Phone number', {exact: true})).toHaveAccessibleDescription(/Enter a phone number/);
  await expect(dialog.getByLabel('Phone number', {exact: true})).toBeFocused();
  await expect(dialog.getByLabel('Full name', {exact: true})).toHaveValue('Example Landlord');
  await dialog.getByLabel('Phone number', {exact: true}).fill('+256 700 000 000');
  await dialog.getByLabel('Full name', {exact: true}).fill('  ');
  await dialog.getByRole('button', {name: 'Preview sign-up', exact: true}).click();
  await expect(dialog.getByLabel('Full name', {exact: true})).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByLabel('Full name', {exact: true})).toHaveAccessibleDescription('Enter your full name.');
  await expect(dialog.getByLabel('Full name', {exact: true})).toBeFocused();
  await expect(dialog.getByLabel('Phone number', {exact: true})).not.toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByLabel('Phone number', {exact: true})).not.toHaveAttribute('aria-describedby');
  expect((await new AxeBuilder({page}).include('[role="dialog"]').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
  await dialog.getByLabel('Full name', {exact: true}).fill('Example Landlord');
  await dialog.getByRole('button', {name: 'Preview sign-up', exact: true}).click();
  await expect(dialog.getByRole('status')).toContainText('Your details have not been sent or saved');
  await expect(dialog).toContainText('No account was created');
  await dialog.getByRole('button', {name: 'Back to the page', exact: true}).click();
  await expect(growth).toBeFocused();
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => ({local: localStorage.length, session: sessionStorage.length}))).toEqual({local: 0, session: 0});
});

test('LAND-003 LP-11: landlord and platform administrator sign-in remain disconnected previews', async ({page}) => {
  const writes: string[] = [];page.on('request', request => {if (request.method() !== 'GET') writes.push(request.url());});
  await page.goto('/');
  for (const name of ['Sign in','Platform admin']) {
    await (name === 'Sign in' ? page.locator('header').getByRole('button', {name, exact:true}) : page.getByRole('navigation', {name:'Footer navigation'}).getByRole('button', {name, exact:true})).click();
    const dialog = page.getByRole('dialog');
    if (name === 'Platform admin') await expect(dialog.getByRole('heading', {name: 'Platform administrator', exact: true})).toBeVisible();
    await dialog.getByLabel('Email address', {exact: true}).fill('example@example.test');
    await dialog.getByLabel('Password', {exact: true}).fill('EXAMPLE-PREVIEW-ONLY');
    await dialog.getByRole('button', {name: 'Preview sign-in', exact: true}).click();
    await expect(dialog).toContainText('No account was created, no sign-in took place');
    await dialog.getByRole('button', {name: 'Back to the page', exact: true}).click();
    await expect(name === 'Sign in' ? page.locator('header').getByRole('button', {name, exact:true}) : page.getByRole('navigation', {name:'Footer navigation'}).getByRole('button', {name, exact:true})).toBeFocused();
  }
  expect(writes).toEqual([]);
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
      const overflowingCards = [...document.querySelectorAll('.price-card,.ledger-card,.account-dialog,.device-stage,.rental-workflow>li,.feature-topic,.feature-artwork,.finance-summary,.faq-item,.cta-panel,.footer-group,.finance-system-preview,.contact-card')].flatMap(card => {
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
    for (const [name, selector] of [['finance','.finance-section'], ['workflow','#how-it-works'], ['faq','#faq'], ['contact','#contact'], ['closing','.cta-section'], ['footer','.site-footer']]) await page.locator(selector).screenshot({path:resolve(captures,name+'-'+width+'.png'),style:'.site-header,.skip-link{visibility:hidden!important}'});
    await page.locator('#pricing').screenshot({path: resolve(captures, 'pricing-' + width + '.png'), style: '.site-header,.skip-link{visibility:hidden!important}'});
    expect(layout).toEqual({pageOverflow: false, smallControls: [], overflowingCards: []});
    expect(violations).toEqual([]);
    await expect(page.locator('.preview-disclosure')).toHaveCount(0);
    await expect(page.locator('.laptop-mockup')).toBeVisible();
    await expect(page.locator('.phone-mockup')).toBeVisible();
    if (width === 1440) {
      // Laptop sits to the right of the hero copy, and its screen is large and fully inside the viewport.
      const geometry = await page.evaluate(() => {const copy = document.querySelector('.hero-copy')!.getBoundingClientRect(); const screen = document.querySelector('.laptop-mockup .device-screen')!.getBoundingClientRect(); return {copyRight: copy.right, screenLeft: screen.left, screenRight: screen.right, screenWidth: screen.width};});
      expect(geometry.screenLeft).toBeGreaterThan(geometry.copyRight);
      expect(geometry.screenRight).toBeLessThanOrEqual(1440);
      expect(geometry.screenWidth).toBeGreaterThan(750);
    }
    if (width === 375) expect(await page.locator('.phone-mockup').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(180);
    const growth = page.locator('.price-card').filter({hasText: 'Growth'}).getByRole('button', {name: 'Create an account', exact: true});
    await growth.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Full name', {exact: true})).toBeFocused();
    expect((await new AxeBuilder({page}).include('[role="dialog"]').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
    await page.screenshot({path: resolve(captures, 'signup-' + width + '.png'), fullPage: true});
    await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(growth).toBeFocused();
  }
  writeFileSync(resolve(captures,'../layout-results.json'), JSON.stringify(results,null,2));
});

test('LAND-003 LAND-004 LP-11 LP-40: signup entry and focus return after navigation cleanup', async ({page}) => {
  for (const width of [1366,1024,390]) {
    await page.setViewportSize({width,height:width === 390 ? 844 : 1000});
    await page.goto('/');
    const selectors = ['.hero-actions>button', '.price-card:nth-child(1) button', '.price-card:nth-child(2) button', '.price-card:nth-child(3) button', '.closing-signup>button', '.footer-create'];
    for (const [index, selector] of selectors.entries()) {
      const trigger = page.locator(selector);
      await expect(trigger).toHaveText('Create an account');
      await trigger.click();
      await expect(page.getByRole('dialog')).toContainText('Preview only. Use example details; nothing is sent or saved.');
      await expect(page.getByRole('dialog').getByLabel('Full name', {exact:true})).toBeFocused();
      if (index % 2) await page.getByRole('button', {name:'Close dialog',exact:true}).click();
      else await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
    if (width === 390) {
      await page.getByRole('button', {name:'Open navigation',exact:true}).click();
      await page.getByRole('navigation', {name:'Mobile navigation',exact:true}).getByRole('button', {name:'Sign in',exact:true}).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', {name:'Open navigation',exact:true})).toBeFocused();
    }
  }
});

test('LAND-001 LAND-002 LP-11: connected fictional workflow and provisional pricing', async ({page}) => {
  await page.goto('/');
  const workflow = page.locator('.rental-workflow');
  await expect(workflow.locator('dt')).toHaveText(['Building','Unit','Tenant','Lease','Rent invoice','Cash payment','Receipt / record']);
  await expect(workflow).toContainText('Bukoto Court');
  await expect(workflow).toContainText('Example tenant · Unit A-01');
  await expect(workflow).toContainText('UGX 800,000 recorded against the invoice');
  await expect(workflow).toContainText('invoice balance UGX 0');
  await expect(workflow).toHaveAccessibleDescription(/Illustrative example only\. These fictional records/);
  for (const cycle of ['Monthly','Annually']) {
    await page.getByRole('button', {name:cycle,exact:true}).click();
    await expect(page.locator('#pricing')).toContainText('No subscriptions are available here.');
    await expect(page.locator('.plan-price')).toHaveText(['Price not set','Price not set','Price not set']);
  }
});

test('LAND-004 LP-11: mobile navigation, section anchors and Escape close', async ({page}) => {
  await page.setViewportSize({width:390,height:844});await page.goto('/');
  await page.getByRole('button', {name:'Open navigation',exact:true}).click();
  const nav=page.getByRole('navigation',{name:'Mobile navigation',exact:true});await expect(nav).toBeVisible();
  await nav.getByRole('link',{name:'Features',exact:true}).focus();await page.keyboard.press('Escape');
  await expect(nav).toHaveCount(0);await expect(page.getByRole('button',{name:'Open navigation',exact:true})).toBeFocused();
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();await nav.getByRole('link',{name:'Pricing',exact:true}).click();await expect(nav).toHaveCount(0);await expect(page).toHaveURL(/\/#pricing$/);
});

test('contact form validates and stays a disconnected preview', async ({page}) => {
  const writes: string[] = [];
  page.on('request', request => {if (request.method() !== 'GET') writes.push(request.url());});
  await page.goto('/#contact');
  const contact = page.locator('#contact');
  await expect(contact.getByRole('heading', {level: 2})).toHaveText('Questions before you start?');
  await expect(contact.getByText('Preview only. Use example details; nothing is sent or saved.')).toBeVisible();
  await contact.getByLabel('Full name').fill('Example Landlord');
  await contact.getByLabel('Email address').fill('landlord@example.com');
  await contact.getByLabel('Message').fill('Too short');
  await contact.getByRole('button', {name: 'Preview message'}).click();
  await expect(contact.getByLabel('Message')).toBeFocused();
  await contact.getByLabel('Message').fill('I manage two buildings and would like to know more.');
  await contact.getByRole('button', {name: 'Preview message'}).click();
  await expect(contact.getByRole('status')).toContainText('Your message has not been sent or saved.');
  await expect(contact.getByRole('button', {name: 'Write another message'})).toBeFocused();
  // The contact section sits directly before the closing call to action.
  expect(await page.evaluate(() => document.querySelector('#contact')?.nextElementSibling?.classList.contains('cta-section'))).toBe(true);
  expect(writes).toEqual([]);
});
