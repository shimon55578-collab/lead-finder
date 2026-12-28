// Run: node tests/app.test.js  (needs Playwright). Searches run on made-up data; data.json is only checked for coverage.
const { chromium } = require('playwright'), assert = require('assert'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('dialog', d => d.accept());
  const data = { date: '2026-12-16', cats: ['event_venue', 'restaurant', 'hotel', 'jewelry_store', 'barber', 'nail_salon'], places: [['חיפה', 32.8, 35, 0], ['תל אביב-יפו', 32.08, 34.78, 0], ['קריית אתא', 32.81, 35.1, 0]], items: [
    ['a1', 'אולמי הגן', 0, 32.81, 35, '+972-52-123-4567;04-8123456', 'הרצל 5', 'חיפה', '', '123'],
    ['a2', '=<img src=x onerror=alert(1)>', 0, 32.8, 35, '', '', '', 'javascript:alert(1)', ''],
    ['a3', 'מלון הים', 0, 32.8, 35.03, '*2700', '', '', 'example.com', ''],
    ['a4', 'אולם רחוק', 0, 32.8, 35.12, '', '', '', '', ''],
    ['a5', 'מסעדת הנמל', 1, 32.8, 35, '0527654321', '', '', '', ''],
    ['a6', 'צימר בכרמל', 2, 32.8, 35, '0527654322', '', '', '', ''],
    ['a7', 'תכשיטי נועה', 3, 32.8, 35, '0527654323', '', '', '', ''],
    ['a8', 'Carmel Hostel', 2, 32.8, 35.01, '0527654324', '', '', '', ''],
    ['a9', 'מספרת רון', 4, 32.8, 35, '0527654325', '', '', '', ''],
    ['b1', 'ציפורני מיה', 5, 32.8, 35, '0527654326', '', '', '', '']] };
  let down = false;
  await ctx.route('http://localhost:8124/**', r => {
    const u = new URL(r.request().url()).pathname;
    if (u === '/data.json') return down ? r.fulfill({ status: 503, body: '' }) : r.fulfill({ json: data });
    return r.fulfill({ path: path.resolve(__dirname, '../index.html'), contentType: 'text/html' });
  });
  const real = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data.json')));
  await p.goto('http://localhost:8124/');
  const used = await p.evaluate(() => Object.values(KINDS).flatMap(k => k[1].map(b => b[1])));
  for (const group of used) assert.ok(real.items.some(i => group.split('|').includes(real.cats[i[2]])), 'no data for ' + group);
  const go = async c => { await p.fill('#city', c); await p.click('#go'); await p.waitForFunction(() => !document.getElementById('go').disabled); };
  await go('חיפה');
  assert.equal(await p.locator('article').count(), 3);
  assert.equal(await p.locator('article img').count(), 0);
  assert.equal(await p.locator('a[href^="javascript"]').count(), 0);
  const hall = p.locator('article', { hasText: 'אולמי הגן' });
  await hall.getByText('וואטסאפ').click();
  assert.match(await p.innerText('#msg'), /שם וקישור/); assert.equal(ctx.pages().length, 1);
  await p.fill('#myName', 'דנה $& כהן'); await p.fill('#myLink', 'https://example.com/me'); await p.locator('#myLink').blur();
  const wa = await hall.getByText('וואטסאפ').getAttribute('href');
  assert.ok(wa.startsWith('https://wa.me/972521234567?text=')); assert.ok(decodeURIComponent(wa).includes('אולמי הגן'));
  assert.ok(decodeURIComponent(wa).includes('שיתוף פעולה'));
  assert.ok(decodeURIComponent(wa).includes('דנה $& כהן') && decodeURIComponent(wa).includes('https://example.com/me') && !decodeURIComponent(wa).includes('{'));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8124' });
  await p.click('#copyReply');
  assert.match(await p.evaluate(() => navigator.clipboard.readText()), /מזל טוב.*דנה \$& כהן/s);
  assert.deepEqual(await p.evaluate(() => Object.keys(KINDS).filter(k => MESSAGES[k]?.length !== 2 || MESSAGES[k].some(m => !m.includes('{שם}') || !m.includes('{קישור}')))), []);
  for (const k of await p.locator('#kind option').evaluateAll(o => o.map(x => x.value))) {
    await p.selectOption('#kind', k);
    assert.ok(await p.locator('#biz option').count() >= 3, k);
    const hrefs = await p.locator('#demand a').evaluateAll(a => a.map(x => x.href));
    assert.ok(hrefs.length >= 4 && hrefs.every(h => decodeURIComponent(h).includes('חיפה')), k);
  }
  await p.selectOption('#kind', 'food'); await go('חיפה');
  assert.equal(await p.locator('article').count(), 1);
  assert.ok(decodeURIComponent(await p.locator('article').getByText('וואטסאפ').getAttribute('href')).includes('היי מסעדת הנמל'));
  // An edited couples message must not hide the separate hotels message.
  const sent = async () => decodeURIComponent(await p.locator('article').getByText('וואטסאפ').getAttribute('href'));
  await p.selectOption('#kind', 'couples'); await p.selectOption('#biz', { label: 'תכשיטים' });
  await p.locator('#messages').evaluate(d => { d.open = true; });
  await p.fill('#outreach', 'נוסח לתכשיטים {עסק}'); await go('חיפה'); assert.match(await sent(), /נוסח לתכשיטים תכשיטי נועה/);
  await p.selectOption('#biz', { label: 'צימרים ומלונות' }); assert.match(await p.inputValue('#outreach'), /מנוי תוכן/);
  // Hostels get their own message in the general lodging list, and have their own search.
  const sentTo = async name => decodeURIComponent(await p.locator('article', { hasText: name }).getByText('וואטסאפ').getAttribute('href'));
  await go('חיפה'); assert.equal(await p.locator('article').count(), 2);
  assert.match(await sentTo('צימר בכרמל'), /היי צימר בכרמל.*לצימרים ולמלונות/s); assert.match(await sentTo('Carmel Hostel'), /היי Carmel Hostel.*להוסטלים מנוי תוכן/s);
  for (const k of ['couples', 'property']) {
    await p.selectOption('#kind', k); await p.selectOption('#biz', { label: 'הוסטלים ואכסניות' }); assert.match(await p.inputValue('#outreach'), /להוסטלים/);
    await go('חיפה'); assert.equal(await p.locator('article').count(), 1); assert.match(await sent(), /היי Carmel Hostel.*להוסטל שלכם/s);
  }
  for (const [label, text] of [['מספרות', /היי מספרת רון.*למספרה שלכם/s], ['מכוני יופי וציפורניים', /היי ציפורני מיה.*צלם מוצרים ואופנה/s]]) {
    await p.selectOption('#kind', 'product'); await p.selectOption('#biz', { label });
    await go('חיפה'); assert.equal(await p.locator('article').count(), 1); assert.match(await sent(), text);
  }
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
  await p.fill('#outreach', 'נוסח שלי {עסק}'); await p.reload();
  assert.equal(await p.inputValue('#outreach'), 'נוסח שלי {עסק}'); assert.equal(await p.inputValue('#myName'), 'דנה $& כהן');
  await p.click('#tabSaved');
  assert.equal(await p.locator('article select').inputValue(), 'פניתי');
  assert.equal(await p.locator('article textarea').inputValue(), 'לחזור ביום ראשון');
  if (process.argv[3]) await p.screenshot({ path: process.argv[3], fullPage: true });
  await p.selectOption('#filter', 'חדש'); assert.equal(await p.locator('article').count(), 0);
  await p.selectOption('#filter', ''); await p.getByText('הסרה').click(); assert.equal(await p.innerText('#savedCount'), '0');
  await p.click('#tabSearch');
  await p.selectOption('#radius', '15'); await go('חיפה'); assert.equal(await p.locator('article').count(), 4);
  await go('קרית אתא'); assert.equal(await p.locator('article h2').first().innerText(), 'מלון הים');
  await go('תל אביב'); assert.match(await p.innerText('#msg'), /לא נמצאו/);
  assert.ok(decodeURIComponent(await p.locator('#maps a').getAttribute('href')).includes('אולמות והפקת אירועים תל אביב'));
  await go('zzz'); assert.match(await p.innerText('#msg'), /לא מצאתי/);
  down = true; await p.reload(); await go('חיפה'); assert.match(await p.innerText('#msg'), /נכשלה/);
  down = false; await go('חיפה'); assert.equal(await p.locator('article').count(), 3);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await b.close(); console.log('all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
