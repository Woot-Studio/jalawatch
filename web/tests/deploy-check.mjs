import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium, expect} from '@playwright/test';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
const failures=[];page.on('pageerror',e=>failures.push(e.message));page.on('response',r=>{if(r.status()>=400)failures.push(`${r.status()} ${r.url()}`)});
await page.goto('http://localhost:4173/jalawatch/');await page.evaluate(()=>document.fonts.ready);
await page.locator('#dashboard').scrollIntoViewIfNeeded();await page.waitForTimeout(500);
if(await page.locator('#total').textContent()!=='34,248')throw Error('Pages subpath data failed');
const zone=page.getByRole('button',{name:'Zone trend'});
const total=page.getByRole('button',{name:'Reservoir total'});
const trend=page.locator('#trend');
await expect(page.locator('#zone-select')).toHaveValue('Z-01');
await expect(page.locator('#my-zone strong')).toHaveText('8,849 cages');
const zoneLabel=await trend.getAttribute('aria-label');
await expect(zone).toHaveAttribute('aria-pressed','true');
await expect(total).toHaveAttribute('aria-pressed','false');
await zone.focus();
await page.keyboard.press('Tab');
await expect(total).toBeFocused();
await page.keyboard.press('Enter');
await expect(total).toHaveAttribute('aria-pressed','true');
await expect(zone).toHaveAttribute('aria-pressed','false');
await expect(trend).toHaveAttribute('aria-label',/^Reservoir total estimated cages/);
await page.keyboard.press('Shift+Tab');
await expect(zone).toBeFocused();
await page.keyboard.press('Space');
await expect(zone).toHaveAttribute('aria-pressed','true');
await expect(total).toHaveAttribute('aria-pressed','false');
await expect(trend).toHaveAttribute('aria-label',zoneLabel);
if(!await page.evaluate(()=>document.fonts.check('600 20px Unbounded')))throw Error('Local display font not loaded');
if(await page.locator('.zone-over').count()!==5)throw Error('Over-limit pulse class not applied');
await page.locator('#features').scrollIntoViewIfNeeded();await page.locator('#carousel').focus();await page.keyboard.press('ArrowRight');
if(!((await page.locator('.feature-card.active').textContent()).includes('Export report')))throw Error('Keyboard carousel failed');
await expect(page.locator('#snapshot-badge')).toHaveText('Real NISAR data · 6 Nov 2026');
await expect(page.locator('#delta')).toHaveText('Single acquisition · 6 Nov 2026');
await page.route('**/data/*', route=>route.fulfill({path:fileURLToPath(new URL('../public/data-demo-backup/'+route.request().url().split('/').pop(),import.meta.url))}));
await page.reload();
await expect(page.locator('#zone-select')).toHaveValue('Z-01');
await expect(page.locator('#my-zone strong')).toHaveText('5,165 cages');
await expect(page.locator('#snapshot-badge')).toHaveText('Sample data · 14 Oct 2026');
await expect(page.locator('#delta')).toHaveText('Baseline date');
await page.locator('#date-slider').fill('1');
await expect(page.locator('#delta')).toHaveText('+60 since 14 Oct');
await expect(page.locator('#dashboard [data-provenance]')).toHaveText('Sample data · 16 Oct 2026 · estimate, needs field validation');
await expect(page.locator('#density-image')).toHaveAttribute('alt',/Sample data · 26 Oct 2026$/);
await expect(page.locator('body')).not.toContainText('6 Nov 2026');
await expect(page.locator('body')).not.toContainText('Real NISAR data');
await page.route('**/data/summary.json', async route=>{
 const summary=JSON.parse(await fs.readFile(new URL('../public/data-demo-backup/summary.json',import.meta.url),'utf8'));
 summary.snapshots[1].total=summary.snapshots[0].total;
 await route.fulfill({json:summary});
},{times:1});
await page.reload();
await expect(page.locator('#delta')).toHaveText('Baseline date');
await page.locator('#date-slider').fill('1');
await expect(page.locator('#current-date')).toHaveText('16 Oct 2026');
await expect(page.locator('#delta')).toHaveText('0 since 14 Oct');
await page.locator('#date-slider').fill('0');
await expect(page.locator('#delta')).toHaveText('Baseline date');
const errorPage=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
errorPage.on('pageerror',e=>failures.push(e.message));
try {
 for(const [file,response] of [
  ['zones.geojson',{status:503,json:{error:'Unavailable'}}],
  ['summary.json',{status:200,contentType:'application/json',body:'{'}],
 ]){
  const url=`**/data/${file}`;
  await errorPage.route(url,route=>route.fulfill(response),{times:1});
  const [failedResponse]=await Promise.all([
   errorPage.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/data/'+file)),
   errorPage.goto('http://localhost:4173/jalawatch/?failed='+file+'#dashboard'),
  ]);
  expect(failedResponse.status()).toBe(response.status);
  const dashboard=errorPage.locator('#dashboard');
  const alert=dashboard.getByRole('alert');
  await expect(alert).toHaveText('Dashboard data could not load. Reload the page to try again.');
  await expect(alert).toBeInViewport();
  await expect(dashboard.locator('#total')).toBeHidden();
  await expect(dashboard.getByRole('button',{name:'Zone trend'})).toHaveCount(0);
  await expect(errorPage.locator('#carousel .feature-card.active')).toBeVisible();
 }
 await errorPage.reload();
 await expect(errorPage.locator('#total')).toHaveText('34,248');
 await expect(errorPage.getByRole('alert')).toBeEmpty();
 await errorPage.route(/\/data\/(summary\.json|zones\.geojson|cages\.geojson)$/,async route=>{
  const response=await route.fetch();
  const json=await response.json();
  const customId=id=>'custom-'+id.slice(2);
  if(json.snapshots){
   for(const snapshot of json.snapshots)
    for(const zone of snapshot.zones)zone.id=customId(zone.id);
  }else{
   const key=route.request().url().endsWith('/zones.geojson')?'id':'zone';
   for(const feature of json.features)feature.properties[key]=customId(feature.properties[key]);
  }
  await route.fulfill({response,json});
 });
 await errorPage.reload();
 await expect(errorPage.locator('#my-zone strong')).toBeVisible();
 await expect(errorPage.locator('#zone-select')).toHaveValue('custom-01');
 await expect(errorPage.locator('#my-zone strong')).toHaveText('8,849 cages');
 await expect(errorPage.locator('#trend')).toHaveAttribute('aria-label',zoneLabel);
 await expect(errorPage.getByRole('alert')).toBeEmpty();
 console.log(JSON.stringify({pagesSubpath:true,localFonts:true,overLimitClasses:true,keyboardCarousel:true,dashboardLoadFailures:true,customZoneIds:true,failures}));
} finally {
 await browser.close();
}
if(failures.length)process.exit(1);
