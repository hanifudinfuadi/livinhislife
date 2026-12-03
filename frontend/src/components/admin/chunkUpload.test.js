import { uploadImageInParts, MAX_IMAGE_BYTES, CHUNK_SIZE } from './chunkUpload';

const makeFile = (size, type = 'image/png', name = 'gambar.png') => ({
  size,
  type,
  name,
  slice: () => new Blob(['part']),
});

const okJson = (body) => ({ ok: true, status: 200, json: async () => body });
const fail = (status, body = {}) => ({ ok: false, status, json: async () => body });

const mockByUrl = (finishResponse) =>
  jest.fn(async (url) => (String(url).includes('upload-finish') ? finishResponse : okJson({ ok: true })));

describe('uploadImageInParts', () => {
  afterEach(() => {
    global.fetch = undefined;
  });

  it('menolak gambar yang melebihi batas ukuran tanpa memanggil fetch', async () => {
    global.fetch = jest.fn();
    const file = makeFile(MAX_IMAGE_BYTES + 1);
    await expect(uploadImageInParts('http://api', file)).rejects.toThrow(/lebih dari/);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('melempar pesan jelas saat upload-part gagal setelah percobaan ulang', async () => {
    global.fetch = jest.fn(async () => fail(400, { detail: 'Berkas bukan gambar yang valid' }));
    const file = makeFile(1000);
    await expect(uploadImageInParts('http://api', file)).rejects.toThrow(/Berkas bukan gambar yang valid/);
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('melempar pesan saat upload-finish gagal', async () => {
    global.fetch = jest.fn(async (url) =>
      String(url).includes('upload-finish') ? fail(400, { detail: 'Format image tidak didukung' }) : okJson({ ok: true })
    );
    const file = makeFile(1000);
    await expect(uploadImageInParts('http://api', file)).rejects.toThrow(/Format image tidak didukung/);
  });

  it('mengulang upload-finish saat server gagal sesaat (503) lalu berhasil', async () => {
    let finishCalls = 0;
    global.fetch = jest.fn(async (url) => {
      if (String(url).includes('upload-finish')) {
        finishCalls += 1;
        if (finishCalls === 1) return fail(503, { detail: 'Penyimpanan media gagal menyimpan gambar.' });
        return okJson({ url: '/uploads/retried.png', name: 'gambar.png', size: 1000 });
      }
      return okJson({ ok: true });
    });
    const file = makeFile(1000);
    const uploaded = await uploadImageInParts('http://api', file);
    expect(uploaded.url).toBe('/uploads/retried.png');
    expect(finishCalls).toBe(2);
  });

  it('tidak mengulang upload-finish untuk kegagalan non-sementara (400)', async () => {
    let finishCalls = 0;
    global.fetch = jest.fn(async (url) => {
      if (String(url).includes('upload-finish')) {
        finishCalls += 1;
        return fail(400, { detail: 'Format image tidak didukung' });
      }
      return okJson({ ok: true });
    });
    const file = makeFile(1000);
    await expect(uploadImageInParts('http://api', file)).rejects.toThrow(/Format image tidak didukung/);
    expect(finishCalls).toBe(1);
  });

  it('mengembalikan hasil unggahan dan melaporkan progres 100 saat berhasil', async () => {
    global.fetch = mockByUrl(okJson({ url: '/uploads/abc.png', name: 'gambar.png', size: 1000 }));
    const onProgress = jest.fn();
    const file = makeFile(1000);
    const uploaded = await uploadImageInParts('http://api', file, onProgress);
    expect(uploaded.url).toBe('/uploads/abc.png');
    expect(onProgress).toHaveBeenCalledWith(100);
  });

  it('memecah berkas besar menjadi beberapa bagian', async () => {
    const size = CHUNK_SIZE * 2 + 10;
    const parts = Math.ceil(size / CHUNK_SIZE);
    global.fetch = mockByUrl(okJson({ url: '/uploads/big.png', name: 'big.png', size }));
    const file = makeFile(size);
    await uploadImageInParts('http://api', file);
    expect(global.fetch).toHaveBeenCalledTimes(parts + 1);
  });
});