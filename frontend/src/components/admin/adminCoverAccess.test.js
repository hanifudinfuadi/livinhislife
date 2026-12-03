import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import PortfolioManager from './PortfolioManager';
import { ADMIN_MENU } from './adminMenu';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mockFetch = (url) => {
  const value = String(url);
  if (value.includes('/api/portfolio/content')) {
    return Promise.resolve({ ok: true, status: 200, json: async () => [] });
  }
  return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
};

const renderManager = async (channel) => {
  global.fetch = jest.fn(mockFetch);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<PortfolioManager channel={channel} />);
  });
  return container;
};

describe('akses menu unggah sampul di /admin', () => {
  afterEach(() => {
    global.fetch = undefined;
    document.body.innerHTML = '';
  });

  it('mendaftarkan menu "Koleksi novel" (slug novel) yang dibangun menjadi rute /admin/novel', () => {
    const novel = ADMIN_MENU.find((item) => item.slug === 'novel');
    expect(novel).toBeTruthy();
    expect(novel.label).toMatch(/Koleksi novel/i);
  });

  it('merender tiga slot unggah sampul pada section novel', async () => {
    const container = await renderManager('novel');
    const labels = Array.from(container.querySelectorAll('button')).map((button) => button.textContent || '');
    expect(labels.some((text) => /Unggah sampul novel/i.test(text))).toBe(true);
    const slots = Array.from(container.querySelectorAll('.cover-fold-editor [data-slot]')).map((el) => el.getAttribute('data-slot'));
    expect(slots).toEqual(['front_cover', 'spine_cover', 'back_cover']);
    const slotText = container.querySelector('.cover-fold-editor').textContent;
    expect(slotText).toMatch(/Sampul depan/i);
    expect(slotText).toMatch(/Punggung buku/i);
    expect(slotText).toMatch(/Sampul belakang/i);
  });
});