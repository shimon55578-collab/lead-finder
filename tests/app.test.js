// Run: node tests/app.test.js  (needs Playwright). Map services are mocked.
const { chromium } = require('playwright'), assert = require('assert'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('dialog', d => d.accept());
  let query, mode = 'ok', calls = 0;
  await ctx.route('https://nominatim.openstreetmap.org/**', r => r.fulfill({ json: r.request().url().includes('zzz') ? [] : [{ osm_type: 'relation', osm_id: 123, name: 'חיפה', boundingbox: ['1','2','3','4'] }], headers: { 'access-control-allow-origin': '*' } }));
  await ctx.route(/overpass/, r => {
    calls++;
    query = new URLSearchParams(r.request().postData()).get('data');
    if (mode === 'down' || (mode === 'fallback' && r.request().url().includes('overpass-api.de'))) return r.fulfill({ status: 504, body: '' });
    r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { elements: [
      { type: 'node', id: 1, tags: { name: 'אולמי הגן', phone: '+972-52-123-4567; 04-8123456', 'contact:phone': '0521234567', 'addr:street': 'הרצל', 'addr:housenumber': '5' } },
      { type: 'way', id: 2, tags: { name: '=<img src=x onerror=alert(1)>', website: 'javascript:alert(1)' } },
      { type: 'node', id: 3, tags: { name: 'מלון הים', website: 'example.com', phone: '*2700' } },
      { type: 'node', id: 4, tags: {} }] } });
  });
  await p.goto('file://' + path.resolve(__dirname, '../index.html'));
  const go = async c => { await p.fill('#city', c); await p.click('#go'); await p.waitForFunction(() => !document.getElementById('go').disabled); };
  await go('חיפה');
  assert.match(query, /area\(3600000123\)/); assert.match(query, /events_venue/);
  assert.equal(await p.locator('article').count(), 3);
  assert.equal(await p.locator('article img').count(), 0);
  assert.equal(await p.locator('a[href^="javascript"]').count(), 0);
  const hall = p.locator('article', { hasText: 'אולמי הגן' });
  const wa = await hall.getByText('וואטסאפ').getAttribute('href');
  assert.ok(wa.startsWith('https://wa.me/972521234567?text=')); assert.ok(decodeURIComponent(wa).includes('אולמי הגן'));
  assert.ok(decodeURIComponent(wa).includes('שיתוף פעולה'));
  for (const k of await p.locator('#kind option').evaluateAll(o => o.map(x => x.value))) {
    await p.selectOption('#kind', k);
    assert.ok(await p.locator('#biz option').count() >= 3, k);
    const hrefs = await p.locator('#demand a').evaluateAll(a => a.map(x => x.href));
    assert.ok(hrefs.length >= 4 && hrefs.every(h => decodeURIComponent(h).includes('חיפה')), k);
  }
  await p.selectOption('#kind', 'food'); await go('חיפה');
  assert.ok(decodeURIComponent(await hall.getByText('וואטסאפ').getAttribute('href')).includes('לשלוח לאולמי הגן'));
  await p.selectOption('#kind', 'events'); await go('חיפה');
  assert.equal(await hall.locator('bdi').innerText(), '+972-52-123-4567 / 04-8123456');
  assert.equal(await p.locator('a[href="tel:*2700"]').count(), 1);
  await p.check('#onlyPhone'); assert.equal(await p.locator('article').count(), 2);
  await p.check('#onlyNoSite'); assert.equal(await p.locator('article').count(), 1);
  await p.uncheck('#onlyPhone'); await p.uncheck('#onlyNoSite');
  if (process.argv[2]) await p.screenshot({ path: process.argv[2], fullPage: true });
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]);
  const csv = fs.readFileSync(await d.path(), 'utf8');
  assert.ok(csv.startsWith('\uFEFF"שם"')); assert.ok(csv.includes('"\'=<img')); assert.ok(csv.includes('0521234567 / 048123456'));
  await hall.getByText('שמירה').click();
  await hall.locator('select').selectOption('פניתי'); await hall.locator('textarea').fill('לחזור ביום ראשון');
  await p.reload(); await p.click('#tabSaved');
  assert.equal(await p.locator('article select').inputValue(), 'פניתי');
  assert.equal(await p.locator('article textarea').inputValue(), 'לחזור ביום ראשון');
  if (process.argv[3]) await p.screenshot({ path: process.argv[3], fullPage: true });
  await p.selectOption('#filter', 'חדש'); assert.equal(await p.locator('article').count(), 0);
  await p.selectOption('#filter', ''); await p.getByText('הסרה').click(); assert.equal(await p.innerText('#savedCount'), '0');
  await p.click('#tabSearch');
  mode = 'fallback'; calls = 0; await go('חיפה'); assert.equal(calls, 2); assert.equal(await p.locator('article').count(), 3);
  mode = 'down'; await go('חיפה'); assert.match(await p.innerText('#msg'), /לא הגיב/); assert.equal(await p.locator('article').count(), 0);
  await go('zzz'); assert.match(await p.innerText('#msg'), /לא מצאתי/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await b.close(); console.log('all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
