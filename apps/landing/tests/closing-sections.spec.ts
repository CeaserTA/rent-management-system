import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {publicCatalog} from './public-catalog-fixture';
import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

test('LAND-001 LAND-003 LAND-004 LP-11 LP-40: closing sections, themes and keyboard interaction', async ({page}) => {
  const results = [];
  await page.route('**/api/v1/public/billing',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:publicCatalog})}));
  const captures = resolve(process.env.LANDING_CAPTURE_DIR ?? '../../.cache/landing/screenshots');
  mkdirSync(captures, {recursive:true});
  for (const colorScheme of ['light','dark'] as const) {
    await page.emulateMedia({colorScheme});
    for (const width of [1440,768,375]) {
      await page.setViewportSize({width,height:width < 768 ? 844 : 1000});
      await page.goto('/');
      await expect(page.locator('.finance-stats-preview')).toHaveAttribute('href','/screenshots/finance-quick-stats.png');
      await expect(page.locator('.finance-records-preview')).toHaveAttribute('href','/screenshots/finance-cash-records.png');
      await expect(page.locator('.finance-records-preview')).toHaveAttribute('target','_blank');
      await expect(page.locator('.finance-records-preview img')).toBeVisible();
      await expect(page.locator('.workflow-step')).toHaveText(['Step 1','Step 2']);
      await expect(page.locator('.workflow-settled')).toHaveText('Settled');
      const geometry = await page.evaluate(() => {
        const steps = [...document.querySelectorAll('.rental-workflow > li')];
        const cardHeights=steps.map(step=>step.getBoundingClientRect().height);
        const preview=document.querySelector('.finance-system-preview')!.getBoundingClientRect();
        const stats=document.querySelector('.finance-stats-preview')!.getBoundingClientRect();
        const cash=document.querySelector('.finance-records-window')!.getBoundingClientRect();
        const cashWindow=document.querySelector('.finance-records-window')!;
        const workflow = document.querySelector('.rental-workflow')!;
        const footer = document.querySelector('.footer-main nav')!;
        const paddings = ['.finance-section','.how-section','.faq-section','.cta-section','.site-footer'].map(selector=> {
          const css=getComputedStyle(document.querySelector(selector)!);return [css.paddingTop,css.paddingBottom];
        });
        return {cardHeights,previewWidth:preview.width,statsBeforeCash:stats.bottom <= cash.top+1,cashWindowWidth:cash.width,cashContentWidth:cashWindow.scrollWidth,connector:getComputedStyle(workflow,'::before').display,
          footerColumns:getComputedStyle(footer).gridTemplateColumns.split(' ').length,
          faqColumns:getComputedStyle(document.querySelector('.faq-grid')!).gridTemplateColumns.split(' ').length,
          pageOverflow:document.documentElement.scrollWidth>innerWidth+1,paddings,
          colorScheme:getComputedStyle(document.documentElement).colorScheme};
      });
      expect(geometry.pageOverflow).toBe(false);
      expect(geometry.statsBeforeCash).toBe(true);
      expect(geometry.cashWindowWidth).toBeLessThanOrEqual(geometry.previewWidth);
      expect(geometry.footerColumns).toBe(width < 768 ? 1 : 3);
      expect(geometry.faqColumns).toBe(width < 768 ? 1 : 2);
      expect(geometry.paddings).toEqual(width < 768 ? [['48px','48px'],['48px','48px'],['48px','48px'],['0px','48px'],['48px','48px']] : [['72px','72px'],['72px','72px'],['72px','72px'],['0px','64px'],['72px','72px']]);
      expect(geometry.colorScheme).toBe('light'); // Preserve the existing light-only landing theme under both OS preferences.
      expect(geometry.connector).toBe('none');
      if (width >= 768) expect(Math.max(...geometry.cardHeights)-Math.min(...geometry.cardHeights)).toBeLessThanOrEqual(1);
      else expect(geometry.cashContentWidth).toBeGreaterThan(geometry.cashWindowWidth);
      await expect(page.locator('.how-section .section-heading > #workflow-disclosure')).toBeVisible();
      const faq=page.locator('#faq'), questions=faq.getByRole('button');
      await expect(questions.nth(0)).toHaveAttribute('aria-expanded','true');
      await questions.nth(1).focus();await page.keyboard.press('Enter');
      await expect(questions.nth(1)).toHaveAttribute('aria-expanded','true');
      await expect(questions.nth(0)).toHaveAttribute('aria-expanded','false');
      await expect(page.locator('#faq-answer-0')).toBeHidden();
      await expect(page.locator('#faq-answer-1')).toBeVisible();
      await expect(faq.locator('button[aria-expanded=true]')).toHaveCount(1);
      expect(await questions.nth(1).evaluate(el=>getComputedStyle(el).outlineStyle)).toBe('solid');
      await page.keyboard.press('Space');
      await expect(faq.locator('button[aria-expanded=true]')).toHaveCount(0);
      await questions.nth(0).click();
      const footer=page.getByRole('navigation',{name:'Footer navigation'});
      await expect(footer.getByRole('link',{name:'Sign in',exact:true})).toHaveAttribute('href','http://127.0.0.1:3000/login');
      await expect(footer.getByRole('link',{name:'Platform admin',exact:true})).toHaveAttribute('href','http://127.0.0.1:3000/login');
      await expect(footer.getByRole('link',{name:'Get started free',exact:true})).toHaveAttribute('href','http://127.0.0.1:3000/signup');
      const violations=colorScheme === 'dark' ? (await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations : [];
      expect(violations).toEqual([]);
      results.push({colorScheme,width,geometry,violations});
      if (colorScheme === 'dark' && width === 375) {
        await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
        await page.screenshot({path:resolve(captures,'landing-dark-preference-375.png'),fullPage:true});
      }
    }
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator('.faq-answer').first()).toHaveCSS('transition-property','none');
  writeFileSync(resolve(captures,'../closing-results.json'),JSON.stringify(results,null,2));
});
