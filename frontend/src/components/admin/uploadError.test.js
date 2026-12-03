import { describeUploadError } from './uploadError';

const jsonResponse = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
});

describe('describeUploadError', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { pathname: '/admin', assign: jest.fn() },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    });
  });

  it('menggabungkan detail JSON backend dengan pesan 400', async () => {
    const message = await describeUploadError(jsonResponse(400, { detail: 'Berkas bukan gambar yang valid' }));
    expect(message).toContain('Berkas bukan gambar yang valid');
    expect(message).toContain('Berkas tidak sesuai');
  });

  it('memakai pesan bawaan 400 saat backend tanpa detail', async () => {
    const message = await describeUploadError(jsonResponse(400, {}));
    expect(message).toMatch(/Berkas tidak sesuai/);
  });

  it('mengalihkan ke /login pada 401 dan memberi pesan sesi', async () => {
    const message = await describeUploadError(jsonResponse(401, {}));
    expect(window.location.assign).toHaveBeenCalledWith('/login');
    expect(message).toMatch(/Sesi Anda sudah berakhir/);
  });

  it('tidak mengalihkan saat sudah di halaman login', async () => {
    window.location.pathname = '/login';
    await describeUploadError(jsonResponse(401, {}));
    expect(window.location.assign).not.toHaveBeenCalled();
  });

  it('memakai pesan 403 tentang origin frontend', async () => {
    const message = await describeUploadError(jsonResponse(403, {}));
    expect(message).toMatch(/Akses ditolak/);
  });

  it('menangani 413 HTML dari Vercel tanpa detail JSON', async () => {
    const response = {
      status: 413,
      ok: false,
      json: async () => {
        throw new Error('not json');
      },
    };
    const message = await describeUploadError(response);
    expect(message).toMatch(/terlalu besar/);
  });

  it('menggabungkan detail dan pesan 413 saat keduanya ada', async () => {
    const message = await describeUploadError(jsonResponse(413, { detail: 'Ukuran berkas melebihi batas' }));
    expect(message).toContain('Ukuran berkas melebihi batas');
    expect(message).toContain('terlalu besar');
  });

  it('memakai pesan 429 dan 503', async () => {
    await expect(describeUploadError(jsonResponse(429, {}))).resolves.toMatch(/Terlalu banyak percobaan/);
    await expect(describeUploadError(jsonResponse(503, {}))).resolves.toMatch(/tidak tersedia/);
  });

  it('memakai fallback untuk status tak dikenal tanpa detail', async () => {
    const message = await describeUploadError(jsonResponse(418, {}), 'Gambar gagal diunggah.');
    expect(message).toBe('Gambar gagal diunggah.');
  });

  it('memakai pesan khusus 500 saat server gagal menyimpan tanpa detail', async () => {
    const message = await describeUploadError(jsonResponse(500, {}));
    expect(message).toMatch(/penyimpanan media/i);
  });
});
describe('describeUploadError — kegagalan server tidak boleh tampil sebagai pesan generik', () => {
  const htmlResponse = (status = 500) => ({
    status,
    ok: false,
    json: async () => {
      throw new SyntaxError('Unexpected token < in JSON at position 0');
    },
  });

  it('HTML 500 dari proxy/Vercel diberi penjelasan, bukan "Gambar gagal diunggah."', async () => {
    const message = await describeUploadError(htmlResponse(500));
    expect(message).not.toBe('Gambar gagal diunggah.');
    expect(message).toMatch(/penyimpanan media/i);
  });

  it('502/504 berupa teks biasa memakai pesan statusnya sendiri', async () => {
    await expect(describeUploadError(htmlResponse(502))).resolves.toMatch(/tidak dapat dijangkau/);
    await expect(describeUploadError(htmlResponse(504))).resolves.toMatch(/terlalu lama merespons/);
  });

  it('404 diarahkan ke kemungkinan server belum diperbarui', async () => {
    const message = await describeUploadError(jsonResponse(404, {}));
    expect(message).toMatch(/Endpoint unggah tidak ditemukan/);
  });

  it('detail dari field "message" backend tetap diteruskan', async () => {
    const message = await describeUploadError(jsonResponse(500, { message: 'GridFS bucket penuh' }));
    expect(message).toContain('GridFS bucket penuh');
  });
});
