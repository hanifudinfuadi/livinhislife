export default async function run(page) {
  const results = {};
  const capture = async (path, waitFor) => {
    const errors = [];
    const onConsole = (msg) => { if (msg.type() === 'error') errors.push(msg.text()); };
    page.on('console', onConsole);
    await page.goto(`http://localhost:3000${path}`, { waitUntil: 'networkidle' }).catch(() => { });
    if (waitFor) await page.waitForSelector(waitFor, { timeout: 15000 }).catch(() => { });
    await page.waitForTimeout(1000);
    const info = await page.evaluate(() => ({
      url: location.pathname,
      h1: document.querySelector('h1')?.textContent?.trim().slice(0, 70) || null,
      entries: document.querySelectorAll('.journal-entry').length,
      filters: Array.from(document.querySelectorAll('.fragments-filter-btn')).map((b) => b.textContent),
      activeNav: Array.from(document.querySelectorAll('.nav-link.active')).map((a) => a.textContent),
      chars: document.body.innerText.trim().length,
    }));
    page.off('console', onConsole);
    return { ...info, errors: errors.slice(0, 4) };
  };

  results.fragments = await capture('/fragments', '.journal-page');
  results.home = await capture('/portfolio', '.novel-page');
  results.journal = await capture('/journal', '.journal-page');

  // Filter & klik kartu pertama -> halaman detail.
  await page.goto('http://localhost:3000/fragments', { waitUntil: 'networkidle' });
  await page.waitForSelector('.fragments-filter-btn', { timeout: 10000 }).catch(() => { });
  const filterClicked = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.fragments-filter-btn'));
    const target = btns.find((b) => b.textContent !== 'Semua');
    if (target) target.click();
    return target ? target.textContent : null;
  });
  await page.waitForTimeout(400);
  const filtered = await page.evaluate(() => document.querySelectorAll('.journal-entry').length);
  await page.locator('.journal-entry-title a').first().click();
  await page.waitForSelector('.work-detail', { timeout: 10000 }).catch(() => { });
  await page.waitForTimeout(800);
  const afterClick = await page.evaluate(() => ({ path: location.pathname, h1: document.querySelector('h1')?.textContent?.trim().slice(0, 60) }));
  results.filter = { filterClicked, filtered, afterClick };

  // Tombol kembali di halaman detail.
  const backHref = await page.evaluate(() => document.querySelector('.wd-back-link')?.getAttribute('href'));
  results.backLink = backHref;

  await page.goto('http://localhost:3000/fragments', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: '/tmp/qa-fragments.png' });
  return results;
}
