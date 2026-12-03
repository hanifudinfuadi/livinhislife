ah dile // QA: server gagal saat upload-finish (500 + HTML dari proxy) -> pesan harus jelas.
import fs from 'node:fs';

export default async function run(page, ui) {
  const token = fs.readFileSync('/tmp/tok', 'utf8').trim();
  await page.context().addCookies([
    { name: 'session_token', value: token, url: 'http://localhost:3000', httpOnly: true },
  ]);

  // Simulasi Vercel/proxy: 500 dengan body HTML, bukan JSON.
  await page.route('**/api/portfolio/upload-finish', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'text/html',
      body: '<html><body>Internal Server Error</body></html>',
    })
  );

  await page.goto('http://localhost:3000/admin/novel', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  const picker = page.waitForEvent('filechooser', { timeout: 15000 });
  await page.getByRole('button', { name: /^Unggah sampul penuh$/ }).click();
  const chooser = await picker;
  await chooser.setFiles('frontend/public/images/novel/sampul-utuh.webp');

  await page
    .waitForFunction(() => !!document.querySelector('.cover-full-editor .cover-editor-notice'), { timeout: 45000 })
    .catch(() => {});
  await page.waitForTimeout(800);

  const notice = await page.evaluate(() => {
    const el = document.querySelector('.cover-full-editor .cover-editor-notice');
    return el ? { text: el.textContent, isError: el.classList.contains('is-error') } : null;
  });

  // Tombol harus aktif lagi supaya admin bisa mencoba ulang.
  const button = await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('.cover-full-editor button')).find((b) =>
      /sampul penuh/i.test(b.textContent || '')
    );
    return btn ? { text: btn.textContent, disabled: btn.disabled } : null;
  });

  await page.screenshot({ path: '/tmp/cover-upload-error.png' });
  return { notice, button };
}
