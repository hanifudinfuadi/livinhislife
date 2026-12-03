const STATUS_MESSAGES = {
  400: 'Berkas tidak sesuai. Pastikan berupa gambar (JPG, PNG, WEBP, atau GIF).',
  401: 'Sesi Anda sudah berakhir. Silakan masuk kembali, lalu ulangi unggahan.',
  403: 'Akses ditolak. Pastikan origin frontend (localhost:3001) terdaftar pada FRONTEND_ORIGINS di backend/.env.',
  404: 'Endpoint unggah tidak ditemukan. Server mungkin belum diperbarui atau sedang deploy. Coba lagi beberapa saat.',
  413: 'Berkas terlalu besar untuk satu permintaan. Gambar akan diunggah bertahap; coba lagi.',
  429: 'Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.',
  // Penyimpanan (GridFS/Cloudinary) atau penggabungan potongan gagal di server.
  500: 'Server gagal menyimpan gambar. Coba lagi; bila tetap gagal, periksa koneksi database dan penyimpanan media.',
  502: 'Server sedang tidak dapat dijangkau. Coba lagi beberapa saat.',
  503: 'Unggahan tidak tersedia. Periksa konfigurasi backend.',
  504: 'Server terlalu lama merespons. Coba lagi dengan gambar yang lebih kecil.',
};

const isServerStatus = (status) => status >= 500;
// Halaman error proxy/Vercel mengirim HTML, bukan JSON: `json()` gagal dengan
// SyntaxError. 502/504 biasanya juga berupa teks biasa (io-error, crash, timeout).
const looksLikeBodyError = (error) => error instanceof SyntaxError || error?.name === 'SyntaxError';

/**
 * Ubah respons gagal menjadi pesan yang bisa ditindaklanjuti.
 * Menampilkan detail dari backend bila ada, dan mengarahkan ke /login saat sesi berakhir.
 */
export const describeUploadError = async (response, fallback = 'Gambar gagal diunggah.') => {
  let detail = '';
  let bodyError = null;
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') detail = data.detail;
    else if (typeof data?.message === 'string') detail = data.message;
  } catch (error) {
    bodyError = error;
  }

  const known = STATUS_MESSAGES[response.status];

  if (response.status === 401) {
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.assign('/login');
    }
    return known || 'Sesi Anda sudah berakhir. Silakan masuk kembali.';
  }

  // 413 dari Vercel berisi halaman HTML (FUNCTION_PAYLOAD_TOO_LARGE), bukan detail JSON.
  if (response.status === 413 && !detail) return known;
  if (detail && known && !known.includes(detail)) return `${detail} (${known})`;
  if (detail) return detail;

  // Tanpa detail JSON: jangan pernah tampilkan pesan generik "gagal diunggah"
  // untuk kegagalan di sisi server karena penyebabnya bukan kesalahan pengguna.
  if (looksLikeBodyError(bodyError) && known) return known;
  if (looksLikeBodyError(bodyError)) {
    return `Server mengirim respons yang tidak dikenal (HTTP ${response.status}). Coba lagi beberapa saat.`;
  }
  if (isServerStatus(response.status) && known) return known;
  if (isServerStatus(response.status)) {
    return `Server gagal memproses unggahan (HTTP ${response.status}). Coba lagi beberapa saat.`;
  }
  return known || fallback;
};

export default describeUploadError;
