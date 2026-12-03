import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import PortfolioManager from './PortfolioManager';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const okJson = (body) => ({ ok: true, status: 200, json: async () => body });

const renderNovelManager = async () => {
  global.fetch = jest.fn(async (url) => {
    const value = String(url);
    if (value.includes('/api/portfolio/content')) return okJson([]);
    return okJson({});
  });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<PortfolioManager channel="novel" />);
  });
  return container;
};

const slot = (container, key) => container.querySelector(`.cover-fold-editor [data-slot="${key}"]`);

const chooseFile = async (container, key, file) => {
  const input = slot(container, key)?.querySelector('input[type="file"]');
  expect(input).toBeTruthy();
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
};

const makeImage = (name = 'sampul-depan.png') => new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' });

const fillForm = async (container) => {
  const [title, category] = container.querySelectorAll('.portfolio-form input');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(title, 'Jiwa yang Pulang');
    title.dispatchEvent(new Event('input', { bubbles: true }));
    setter.call(category, 'Fiksi');
    category.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return { title, category };
};

describe('menu unggah sampul buku 3D', () => {
  beforeEach(() => {
    URL.createObjectURL = jest.fn(() => 'blob:preview');
    URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    global.fetch = undefined;
    document.body.innerHTML = '';
  });

  it('menampilkan tiga slot unggah: depan, punggung, belakang', async () => {
    const container = await renderNovelManager();
    expect(slot(container, 'front_cover')).toBeTruthy();
    expect(slot(container, 'spine_cover')).toBeTruthy();
    expect(slot(container, 'back_cover')).toBeTruthy();
    const text = container.querySelector('.cover-fold-editor').textContent;
    expect(text).toMatch(/Sampul depan/);
    expect(text).toMatch(/Punggung buku/);
    expect(text).toMatch(/Sampul belakang/);
  });

  it('memilih gambar hanya menampilkan pratinjau lokal — belum diunggah', async () => {
    const container = await renderNovelManager();
    const uploadsBefore = global.fetch.mock.calls.length;
    await chooseFile(container, 'front_cover', makeImage());

    expect(slot(container, 'front_cover').querySelector('img').getAttribute('src')).toBe('blob:preview');
    expect(slot(container, 'front_cover').textContent).toMatch(/sedang dipratinjau|Pratinjau/i);
    // Belum ada request upload selama pratinjau.
    const uploadCalls = global.fetch.mock.calls
      .slice(uploadsBefore)
      .filter(([url]) => String(url).includes('upload-'));
    expect(uploadCalls).toHaveLength(0);
  });

  it('menolak berkas yang bukan gambar tanpa membuat pratinjau', async () => {
    const container = await renderNovelManager();
    await chooseFile(container, 'back_cover', new File(['x'], 'catatan.txt', { type: 'text/plain' }));
    expect(slot(container, 'back_cover').querySelector('img')).toBeNull();
    expect(slot(container, 'back_cover').textContent).toMatch(/bukan gambar/i);
  });

  it('menerapkan tiap slot memakai URL tersendiri dan sampul depan menjadi images[0]', async () => {
    const container = await renderNovelManager();
    await fillForm(container);

    const uploadedUrls = {
      'upload-part': { ok: true },
    };
    global.fetch.mockImplementation(async (url) => {
      const value = String(url);
      if (value.includes('upload-particle') || value.includes('upload-part')) return okJson(uploadedUrls['upload-part']);
      if (value.includes('upload-finish')) {
        const body = JSON.parse(global.fetch.mock.calls.at(-1)[1].body);
        return okJson({ url: `/api/media/${body.filename}`, name: body.filename });
      }
      if (value.includes('/api/portfolio/content')) return okJson([]);
      return okJson({});
    });

    for (const key of ['front_cover', 'spine_cover', 'back_cover']) {
      await chooseFile(container, key, makeImage(`${key}.png`));
      const apply = slot(container, key).querySelector('.cover-slot-apply');
      expect(apply).toBeTruthy();
      await act(async () => {
        apply.click();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }

    // Simpan konten dan periksa payload yang dikirim ke backend.
    await act(async () => {
      container.querySelector('.portfolio-form-actions button').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const saveCall = global.fetch.mock.calls.find(
      ([url, options]) => String(url).includes('/api/portfolio/content?') && options?.method === 'POST'
    );
    expect(saveCall).toBeTruthy();
    const payload = JSON.parse(saveCall[1].body);
    expect(payload.metadata.front_cover).toBe('/api/media/front_cover.png');
    expect(payload.metadata.spine_cover).toBe('/api/media/spine_cover.png');
    expect(payload.metadata.back_cover).toBe('/api/media/back_cover.png');
    expect(payload.metadata.cover_type).toBe('split');
    expect(payload.images[0]).toBe('/api/media/front_cover.png');
  });

  it('menghapus satu slot tidak ikut menghapus slot lain', async () => {
    const container = await renderNovelManager();
    global.fetch.mockImplementation(async (url) => {
      const value = String(url);
      if (value.includes('upload-part')) return okJson({ ok: true });
      if (value.includes('upload-finish')) {
        const body = JSON.parse(global.fetch.mock.calls.at(-1)[1].body);
        return okJson({ url: `/api/media/${body.filename}`, name: body.filename });
      }
      return okJson([]);
    });

    for (const key of ['front_cover', 'back_cover']) {
      await chooseFile(container, key, makeImage(`${key}.png`));
      await act(async () => {
        slot(container, key).querySelector('.cover-slot-apply').click();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(slot(container, 'front_cover').querySelector('img')).toBeTruthy();
    expect(slot(container, 'back_cover').querySelector('img')).toBeTruthy();

    const remove = Array.from(slot(container, 'back_cover').querySelectorAll('button')).find((b) => b.textContent === 'Hapus');
    await act(async () => {
      remove.click();
    });
    expect(slot(container, 'back_cover').querySelector('img')).toBeNull();
    expect(slot(container, 'front_cover').querySelector('img')).toBeTruthy();
  });
});
