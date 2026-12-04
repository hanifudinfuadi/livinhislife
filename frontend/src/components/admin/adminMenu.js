/* Menu admin dipakai bersama oleh sidebar (AdminLayout) dan kartu
   Ringkasan (Overview). Route anak di App.js dibangun dari daftar ini. */
export const ADMIN_MENU = [
  { slug: 'novel', icon: '📖', label: 'Koleksi novel', hint: 'Tambah, simpan draf, dan terbitkan novel ke showcase.', cta: 'Kelola novel' },
  { slug: 'writing', icon: '✍️', label: 'Asisten Karya Tulis', hint: 'AI editing, revisi, dan upload naskah untuk dibantu asisten.', cta: 'Buka asisten' },
  { slug: 'design', icon: '🎨', label: 'Asisten Desain Digital', hint: 'Buat logo, poster, banner, sosial media, identitas merek, UI, dan mockup lewat AI.', cta: 'Buka studio desain' },
  { slug: 'contact', icon: '✉️', label: 'Pesan masuk', hint: 'Baca dan unduh pesan dari pengunjung yang ingin mendiskusikan cerita.', cta: 'Lihat pesan' },
];
