e// QA: unggah sampul penuh di /admin/novel dengan sesi login sementara.
import fs from 'node:fs';

export default async function run(page, ui) {
  const token = fs.readFileSync('/tmp/tok', 'utf8').trim();
  await page.context().addCookies([
    { name: 'session_token', value: token, url: 'http://localhost:3000', httpOnly: true },
  ]);
  await page.goto('http://localhost:3000/admin/novel', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  const report = { step: 'loaded' };
  const before = await ui.snapshot({ full: true });
  report.hasFullCoverHeading = /Sampul penuh buku 3D/i.test(before);

  const picker = page.waitForEvent('filechooser', { timeout: 15000 });
  await page.getByRole('button', { name: /^Unggah sampul penuh$/ }).click();
  const chooser = await picker;
  await chooser.setFiles('frontend/public/images/novel/sampul-utuh.webp');

  // Tunggu sampai section sampul penuh menampilkan status sukses atau error.
  await page
    .waitForFunction(
      () => {
        const el = document.querySelector('.cover-full-editor');
        return el && el.querySelector('.cover-editor-notice');
      },
      { timeout: 45000 }
    )
    .catch(() => { });
  await page.waitForTimeout(1500);

  report.notice = await page.evaluate(() => {
    const el = document.querySelector('.cover-full-editor .cover-editor-notice');
    return el ? { text: el.textContent, isError: el.classList.contains('is-error') } : null;
  });
  report.previewImages = await page.evaluate(
    () => document.querySelectorAll('.cover-full-editor .cover-slice img').length
  );
  report.hasOldGenericMessage = await page.evaluate(() =>
    /Gambar gagal diunggah/.test(document.querySelector('.cover-full-editor')?.textContent || '')
  );
  await page.screenshot({ path: '/tmp/cover-upload.png', fullPage: false });
  return report;
}
