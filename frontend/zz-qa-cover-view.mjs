 // QA: tampilan section sampul penuh (label terlihat, bukan input melar).
import fs from 'node:fs';

export default async function run(page) {
  const token = fs.readFileSync('/tmp/tok', 'utf8').trim();
  await page.context().addCookies([
    { name: 'session_token', value: token, url: 'http://localhost:3000', httpOnly: true },
  ]);
  await page.goto('http://localhost:3000/admin/novel', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  const info = await page.evaluate(() => {
    const section = document.querySelector('.cover-full-editor');
    if (!section) return { error: 'section tidak ada' };
    return {
      headingVisible: !!section.querySelector('.cover-editor-heading'),
      ranges: Array.from(section.querySelectorAll('input[type=range]')).map((el) => el.getBoundingClientRect().width),
      sectionBox: section.getBoundingClientRect().toJSON(),
    };
  });
  await page.locator('.cover-full-editor').scrollIntoViewIfNeeded();
  await page.locator('.cover-full-editor').screenshot({ path: '/tmp/cover-section.png' });
  return info;
}
