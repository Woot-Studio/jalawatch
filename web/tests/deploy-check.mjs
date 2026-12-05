import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium, expect} from '@playwright/test';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
const failures=[];page.on('pageerror',e=>failures.push(e.message));page.on('response',r=>{if(r.status()>=400)failures.push(`${r.status()} ${r.url()}`)});
const previewUrl=process.env.PREVIEW_URL||'http://localhost:4173/jalawatch/';
await page.goto(previewUrl);await page.evaluate(()=>document.fonts.ready);
const skipLink=page.getByRole('link',{name:'Skip to main content'});
await expect(skipLink).toBeAttached();
await expect(skipLink).not.toBeInViewport();
await page.keyboard.press('Tab');
await expect(skipLink).toBeFocused();
await expect(skipLink).toBeInViewport();
await expect(page.locator('html')).toHaveCSS('scroll-behavior','auto');
await page.keyboard.press('Enter');
const main=page.getByRole('main');
await expect(main).toBeFocused();
await expect(skipLink).not.toBeInViewport();
await page.keyboard.press('Tab');
await expect(main.getByRole('link',{name:/View dashboard/})).toBeFocused();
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
const zoneSelect=page.locator('#zone-select');
const overLimitZone=page.locator('#zone-list button[data-zone="Z-02"]');
await overLimitZone.focus();
await page.keyboard.press('Enter');
await expect(zoneSelect).toHaveValue('Z-02');
await expect(overLimitZone).toBeFocused();
await page.keyboard.press('Tab');
const nextOverLimitZone=page.locator('#zone-list button[data-zone="Z-03"]');
await expect(nextOverLimitZone).toBeFocused();
await page.keyboard.press('Space');
await expect(zoneSelect).toHaveValue('Z-03');
await expect(nextOverLimitZone).toBeFocused();
await zoneSelect.focus();
await overLimitZone.dispatchEvent('click');
await expect(zoneSelect).toHaveValue('Z-02');
await expect(zoneSelect).toBeFocused();
const carousel=page.locator('#carousel');
const dots=page.locator('#carousel-dots');
async function expectCurrentFeature(number, title){
 await expect(carousel.locator('.feature-card.active h3')).toHaveText(title);
 await expect(dots.locator('[aria-current="true"]')).toHaveCount(1);
 await expect(dots.getByRole('button',{name:`View feature ${number}`})).toHaveAttribute('aria-current','true');
 await expect(dots.locator('button.active')).toHaveAccessibleName(`View feature ${number}`);
}
await expectCurrentFeature(3,'Compare dates');
await carousel.press('ArrowRight');
await expectCurrentFeature(4,'Export report');
await carousel.press('ArrowRight');
await expectCurrentFeature(1,'Cage count');
await carousel.press('ArrowLeft');
await expectCurrentFeature(4,'Export report');
await page.getByRole('button',{name:'Previous feature'}).click();
await expectCurrentFeature(3,'Compare dates');
await page.getByRole('button',{name:'Next feature'}).click();
await expectCurrentFeature(4,'Export report');
await dots.getByRole('button',{name:'View feature 2'}).click();
await expectCurrentFeature(2,'Density map');
await expect(page.locator('#snapshot-badge')).toHaveText('Real NISAR data · 6 Nov 2026');
await expect(page.locator('#delta')).toHaveText('Single acquisition · 6 Nov 2026');
const dateSlider=page.locator('#date-slider');
await expect(dateSlider).toHaveAccessibleName('Acquisition date');
await expect(dateSlider).toBeDisabled();
await expect(dateSlider).toHaveAttribute('aria-valuetext','6 Nov 2026');
await expect(page.locator('#current-date')).toHaveText('6 Nov 2026');
async function expectDensityExports(directory, density){
 for(const [extension, signature] of [
  ['png',/^89504e470d0a1a0a/],
  ['tif',/^(49492a00|4d4d002a)/],
 ]){
  const filename=`${density}.${extension}`;
  await expect(page.locator(`#download-${extension}`)).toHaveAttribute('href',`/jalawatch/data/${filename}`);
  const url=new URL(`${directory}/${filename}`,previewUrl).href;
  const response=await page.request.get(url,{maxRedirects:0});
  await expect(response).toBeOK();
  expect((await response.body()).subarray(0,8).toString('hex'),url).toMatch(signature);
 }
}
const realSummary=await page.request.get(new URL('data/summary.json',previewUrl).href);
await expect(realSummary).toBeOK();
await expectDensityExports('data',(await realSummary.json()).density);
const demoSummaryUrl=new URL('../public/data-demo-backup/summary.json',import.meta.url);
const demoSummary=JSON.parse(await fs.readFile(demoSummaryUrl,'utf8'));
await page.route('**/data/*', route=>route.fulfill({path:fileURLToPath(new URL('../public/data-demo-backup/'+route.request().url().split('/').pop(),import.meta.url))}));
await page.reload();
await expect(page.locator('#zone-select')).toHaveValue('Z-01');
await expect(page.locator('#my-zone strong')).toHaveText('5,165 cages');
await expect(trend).toHaveAccessibleName(/^Cilalawi estimated cages\. 14 Oct: 5,165; 16 Oct: 5,180;/);
await expect(page.locator('#snapshot-badge')).toHaveText('Sample data · 14 Oct 2026');
await expect(page.locator('#delta')).toHaveText('Baseline date');
await expect(dateSlider).toBeEnabled();
await expect(dateSlider).toHaveAccessibleName('Acquisition date');
await expect(dateSlider).toHaveAttribute('aria-valuetext','14 Oct 2026');
await dateSlider.press('ArrowRight');
await expect(dateSlider).toBeFocused();
await expect(dateSlider).toHaveAccessibleName('Acquisition date');
await expect(dateSlider).toHaveAttribute('aria-valuetext','16 Oct 2026');
await expect(page.locator('#current-date')).toHaveText('16 Oct 2026');
await expect(page.locator('#delta')).toHaveText('+60 since 14 Oct');
await expect(page.locator('#dashboard [data-provenance]')).toHaveText('Sample data · 16 Oct 2026 · estimate, needs field validation');
await expect(page.locator('#density-image')).toHaveAttribute('alt',/Sample data · 26 Oct 2026$/);
await expect(page.locator('body')).not.toContainText('6 Nov 2026');
await expect(page.locator('body')).not.toContainText('Real NISAR data');
await expectDensityExports('data-demo-backup',demoSummary.density);
await page.route('**/data/summary.json', async route=>{
 const summary=structuredClone(demoSummary);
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
 await page.route('**/data/summary.json',route=>{
  const [first,second]=demoSummary.snapshots;
  return route.fulfill({json:{
   ...demoSummary,
   snapshots:[first,{...second,date:'2027-10-14'}],
  }});
 },{times:1});
 await page.reload();
 await expect(trend).toHaveAccessibleName('Cilalawi estimated cages. 14 Oct 2026: 5,165; 14 Oct 2027: 5,180.');
 await total.click();
 await expect(trend).toHaveAccessibleName('Reservoir total estimated cages. 14 Oct 2026: 17,799; 14 Oct 2027: 17,859.');
 for(const [file,response] of [
  ['zones.geojson',{status:503,json:{error:'Unavailable'}}],
  ['summary.json',{status:200,contentType:'application/json',body:'{'}],
 ]){
  const url=`**/data/${file}`;
  await errorPage.route(url,route=>route.fulfill(response),{times:1});
  const [failedResponse]=await Promise.all([
   errorPage.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/data/'+file)),
   errorPage.goto(new URL('?failed='+file+'#dashboard',previewUrl).href),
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
 const zoneData=/\/data\/(summary\.json|zones\.geojson|cages\.geojson)$/;
 for(const convertId of [id=>'custom-'+id.slice(2),id=>Number(id.slice(2))-1]){
  const [firstId,secondId,thirdId]=['Z-01','Z-02','Z-03'].map(id=>String(convertId(id)));
  await errorPage.route(zoneData,async route=>{
   const response=await route.fetch();
   const json=await response.json();
   if(json.snapshots){
    for(const snapshot of json.snapshots)
     for(const zone of snapshot.zones)zone.id=convertId(zone.id);
   }else{
    const key=route.request().url().endsWith('/zones.geojson')?'id':'zone';
    for(const feature of json.features)feature.properties[key]=convertId(feature.properties[key]);
   }
   await route.fulfill({response,json});
  });
  await errorPage.reload();
  await expect(errorPage.locator('#my-zone strong')).toBeVisible();
  const select=errorPage.locator('#zone-select');
  const count=errorPage.locator('#my-zone strong');
  const chart=errorPage.locator('#trend');
  const layers=errorPage.locator('#map path.zone-over');
  await expect(select).toHaveValue(firstId);
  await expect(count).toHaveText('8,849 cages');
  await expect(chart).toHaveAttribute('aria-label',zoneLabel);
  await expect(errorPage.getByRole('alert')).toBeEmpty();
  await expect(layers).toHaveCount(5);
  await select.selectOption(thirdId);
  const dropdown={
   count:await count.textContent(),
   chart:await chart.getAttribute('aria-label'),
   layer:await layers.nth(2).getAttribute('stroke-width'),
  };
  await errorPage.locator(`#zone-list [data-zone="${secondId}"]`).click();
  const overLimit={
   selected:await select.inputValue(),
   count:await count.textContent(),
   chart:await chart.getAttribute('aria-label'),
   layer:await layers.nth(1).getAttribute('stroke-width'),
  };
  expect({dropdown,overLimit}).toEqual({
   dropdown:{count:'7,219 cages',chart:expect.stringMatching(/^Zone 3 \(Central\) estimated cages/),layer:'2'},
   overLimit:{selected:secondId,count:'6,672 cages',chart:expect.stringMatching(/^Zone 2 \(West-Central\) estimated cages/),layer:'2'},
  });
  await errorPage.unroute(zoneData);
 }
 const zoneName='West <Central> & East';
 await errorPage.route(/\/data\/(summary\.json|zones\.geojson)$/,async route=>{
  const response=await route.fetch();
  const json=await response.json();
  if(json.snapshots){
   for(const snapshot of json.snapshots)snapshot.zones.find(zone=>zone.id==='Z-02').name=zoneName;
  }else{
   json.features.find(feature=>feature.properties.id==='Z-02').properties.name=zoneName;
  }
  await route.fulfill({response,json});
 });
 await errorPage.reload();
 const select=errorPage.locator('#zone-select');
 await expect(select.locator('option[value="Z-02"]')).toHaveText(zoneName);
 await select.selectOption('Z-03');
 const button=errorPage.locator('#zone-list [data-zone="Z-02"]');
 await expect(button.locator('span').first()).toHaveText(zoneName);
 await button.click();
 await expect(select).toHaveValue('Z-02');
 await expect(errorPage.locator('#my-zone strong')).toHaveText('6,672 cages');
 const zoneLayer=errorPage.locator('#map path.zone-over').nth(1);
 await zoneLayer.dispatchEvent('mouseover');
 await expect(errorPage.locator('.zone-tooltip')).toHaveText(zoneName);
 await errorPage.locator('#map .cage-dot').first().dispatchEvent('mouseover');
 await expect(errorPage.locator('.leaflet-tooltip:not(.zone-tooltip)')).toHaveText(zoneName+' · 10 estimated cages');
 console.log(JSON.stringify({pagesSubpath:true,densityExports:true,localFonts:true,overLimitClasses:true,keyboardCarousel:true,dashboardLoadFailures:true,customZoneIds:true,numericZoneIds:true,literalZoneNames:true,failures}));
} finally {
 await browser.close();
}
if(failures.length)process.exit(1);
