import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import ContactSection from './ContactSection';
import PortfolioFooter from './PortfolioFooter';
import './Novel3DShowcase.css';

const novelPath = (contentId) => `/novel/${encodeURIComponent(contentId)}`;

const API_URL = typeof window !== 'undefined' ? window.location.origin : '';
const FALLBACK_COVER = `${process.env.PUBLIC_URL}/images/novel/sampul-utuh.webp`;
const PUBLISHER_LOGO_FRONT = `${process.env.PUBLIC_URL}/images/novel/logo-knp-front.png`;
const PUBLISHER_LOGO_BACK = `${process.env.PUBLIC_URL}/images/novel/logo-knp-back.png`;
const ISBN_PLATE_URL = `${process.env.PUBLIC_URL}/images/novel/isbn-plate.png`;
/* ISBN terbaca dari barcode pada "cover fix ISBN.jpeg" — bawaan sampul showcase
   bila metadata.isbn belum diisi lewat dashboard admin. */
const DEFAULT_ISBN = '9786349764513';
const DEFAULT_DESCRIPTION = 'Sebuah novel yang mengisahkan perjalanan spiritual seorang anak dalam memahami makna pengorbanan, kasih sayang, dan doa seorang ibu. Narasi yang menyentuh hati dengan prosa yang dalam, mengajak pembaca merenung tentang ikatan batin antara ibu dan anak.';
const DEFAULT_TAGLINE = 'Doa, Jalan, dan Rumah untuk Jiwa yang Pulang';

const FONTS = {
  lora: "'Lora', Georgia, 'Times New Roman', serif",
  'plus-jakarta': "'Plus Jakarta Sans', system-ui, sans-serif",
  merriweather: "'Merriweather', Georgia, 'Times New Roman', serif",
};
const titleFontOf = (novel) => FONTS[novel?.font] || "Georgia, 'Times New Roman', serif";

const mediaUrl = (url) => {
  if (!url) return url;
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
  // Berkas publik (public/audio, public/images, public/video) dimuat dari situs
  // sendiri; berkas unggahan admin (/api/media, /uploads) juga dari asal situs
  // yang sama — termasuk saat frontend dan backend berjalan terpisah di dev.
  return url.startsWith('/') ? url : `${API_URL}/${url}`;
};

/* Sampul yang dipakai buku 3D. Admin mengunggah tiga sisi terpisah
   (metadata.front_cover · spine_cover · back_cover). Novel lama yang masih
   memakai satu gambar panorama tetap didukung lewat metadata.full_cover. */
const coverOf = (novel) => (
  novel?.metadata?.front_cover
  || novel?.images?.[0]
  || novel?.metadata?.full_cover
  || FALLBACK_COVER
);

const PANORAMA_RATIO = 1.1;

/* true bila novel lama hanya punya satu gambar panorama yang harus dipotong
   menjadi belakang · punggung · depan. Novel dengan tiga gambar terpisah
   memakai tiap gambar apa adanya sebagai tekstur sisi buku. */
const usesPanoramaFallback = (novel) => {
  if (novel?.metadata?.spine_cover || novel?.metadata?.back_cover) return false;
  if (novel?.metadata?.cover_type === 'panorama') return true;
  if (novel?.metadata?.cover_type === 'split') return false;
  const ratio = Number(novel?.metadata?.cover_ratio || 0);
  if (ratio) return ratio >= PANORAMA_RATIO;
  const cover = novel?.metadata?.front_cover || novel?.images?.[0] || '';
  return cover === FALLBACK_COVER;
};

/* Sisi tanpa gambar sendiri memakai sampul depan (punggung) atau warna kertas
   (belakang), jadi buku tetap utuh walau baru satu gambar yang diunggah. */
const sidesOf = (novel) => {
  const front = coverOf(novel);
  return {
    front,
    spine: novel?.metadata?.spine_cover || front,
    back: novel?.metadata?.back_cover || '',
  };
};

/* Bagi gambar sampul penuh lama menjadi belakang · punggung · depan sesuai
   pengaturan admin (lebar punggung + geser potongan). Dipakai hanya untuk
   novel lama yang belum memakai tiga gambar terpisah. */
const clampSpine = (value) => Math.min(0.10, Math.max(0.02, Number(value) || 0.05));
const clampOffset = (value) => Math.min(0.1, Math.max(-0.1, Number(value) || 0));

const splitOf = (novel) => {
  const spine = clampSpine(novel?.metadata?.spine_ratio);
  const offset = clampOffset(novel?.metadata?.cover_offset);
  const panel = (1 - spine) / 2;
  return {
    spine,
    // Geser seluruh potongan sesuai pengaturan admin, tanpa melewati tepi gambar.
    back: [Math.max(0, 0 + offset), Math.max(0.01, panel + offset)],
    spineU: [panel + offset, panel + spine + offset],
    front: [Math.min(1, panel + spine + offset), Math.min(1, 1 + offset)],
  };
};

const descriptionOf = (novel) => {
  const description = novel?.description?.trim();
  return description && description.toLowerCase() !== 'jansdja' ? description : DEFAULT_DESCRIPTION;
};

/* Video cuplikan: putar otomatis lewat IntersectionObserver (bukan prop
   autoplay) agar video yang dirender ulang tanpa remount tetap mulai. `active`
   dipakai bila video ada di dalam dialog (Tentang novel): video baru dimuat dan
   diputar saat dialog dibuka, dan berhenti saat ditutup. */
const VideoClip = ({ src, autoplay, active = true }) => {
  const videoRef = useRef(null);
  const [blocked, setBlocked] = useState(false);

  // Coba putar sekali saat elemen video siap (event `canplay`). Memanggil play()
  // hanya dari useEffect bisa terjadi sebelum metadata termuat, sehingga browser
  // membatalkannya dan video tetap diam.
  const kick = (video) => {
    if (!video || !video.paused) return;
    const attempt = video.play();
    if (attempt && typeof attempt.catch === 'function') attempt.catch(() => setBlocked(true));
  };

  useEffect(() => {
    if (!autoplay || !src || !active) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;

    const play = () => kick(video);
    const onCanPlay = () => play();
    video.addEventListener('canplay', onCanPlay);

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) play();
        else if (!video.paused) video.pause();
      },
      { threshold: 0.25 }
    );
    observer.observe(video);

    fromUserGesture(play, () => video.paused);

    return () => {
      video.removeEventListener('canplay', onCanPlay);
      observer.disconnect();
      if (!video.paused) video.pause();
    };
  }, [autoplay, src, active]);

  if (!src) return null;

  return (
    <>
      <video
        ref={videoRef}
        className="novel-video"
        autoPlay={autoplay}
        loop={autoplay}
        muted
        playsInline
        preload="metadata"
        onError={() => setBlocked(true)}
      >
        <source src={mediaUrl(src)} type="video/mp4" />
        Browser Anda tidak mendukung pemutaran video.
      </video>
      {blocked && (
        <div className="novel-video-overlay">
          <p>Putar video untuk melanjutkan</p>
          <button type="button" onClick={() => videoRef.current?.play().then(() => setBlocked(false)).catch(() => {})}>
            Mulai video
          </button>
        </div>
      )}
    </>
  );
};

/* Pemutaran audio butuh interaksi pengguna. Setiap gesture (klik/tap/tombol)
   dicoba sekali hingga berhasil, bukan hanya saat audio pertama dibuat. */
const fromUserGesture = (play, shouldPlay) => {
  const events = ['pointerdown', 'keydown', 'touchstart'];
  const handler = () => {
    if (shouldPlay()) play();
  };
  events.forEach((name) => window.addEventListener(name, handler, { passive: true }));
  return () => events.forEach((name) => window.removeEventListener(name, handler));
};

/* Lagu pengantar dua keadaan:
   - tanpa `active` (autoplay di hero) — terus berputar sampai halaman ditinggalkan;
   - dengan `active` (di dialog Tentang novel) — elemen audio baru dibuat setiap
     kali `active` menjadi true sehingga pemutaran dimulai tepat saat dialog
     dibuka, lalu berhenti saat ditutup. */
const BackgroundMusic = ({ src, autoplay = true, active = true }) => {
  const audioRef = useRef(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    if (!autoplay || !src || !active) return undefined;
    const audio = audioRef.current;
    if (!audio) return undefined;

    let cancelled = false;
    let cleanupGesture = () => {};

    const play = () => {
      if (cancelled) return;
      const attempt = audio.play();
      if (!attempt || typeof attempt.catch !== 'function') {
        setBlocked(false);
        return;
      }
      attempt
        .then(() => {
          if (!cancelled) setBlocked(false);
          cleanupGesture();
        })
        .catch(() => {
          if (!cancelled) setBlocked(true);
        });
    };

    play();
    cleanupGesture = fromUserGesture(play, () => audio.paused);

    return () => {
      cancelled = true;
      cleanupGesture();
      audio.pause();
    };
  }, [autoplay, src, active]);

  if (!src) return null;

  return (
    <div className="novel-music-wrapper">
      <span className="novel-music-icon" aria-hidden="true">♪</span>
      <div className="novel-music-text">
        <p>Lagu pengantar</p>
        <small>{blocked ? 'Tekan halaman atau tombol untuk memutar' : 'Sedang diputar'}</small>
      </div>
      <audio ref={audioRef} src={mediaUrl(src)} loop preload="auto" />
      {blocked && (
        <button type="button" onClick={() => audioRef.current?.play().then(() => setBlocked(false)).catch(() => {})}>
          Mulai musik
        </button>
      )}
    </div>
  );
};

/* ==========================================================================
   Buku 3D
   ========================================================================== */

/* Ambil potongan horizontal [x, x+w] dari satu gambar sampul penuh.
   Setiap sisi mendapat objek Texture sendiri (bukan clone yang berbagi state),
   sehingga offset/repeat tiga sisi tidak saling menimpa saat matrix diperbarui. */
const sliceTexture = (texture, [x, wdt]) => {
  if (!texture) return texture;
  const sliced = new THREE.Texture(texture.image);
  sliced.wrapS = THREE.ClampToEdgeWrapping;
  sliced.wrapT = THREE.ClampToEdgeWrapping;
  sliced.flipY = texture.flipY;
  sliced.offset.set(x, 0);
  sliced.repeat.set(wdt, 1);
  sliced.center.set(0, 0);
  sliced.matrixAutoUpdate = true;
  sliced.colorSpace = THREE.SRGBColorSpace;
  sliced.anisotropy = 8;
  sliced.needsUpdate = true;
  return sliced;
};

function useImageTexture(url) {
  const texture = useLoader(THREE.TextureLoader, url);
  useEffect(() => {
    if (!texture) return;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
  }, [texture]);
  return texture;
}

/* Siapkan tekstur untuk gambar yang baru dimuat dari sisi belakang. Sama dengan
   useImageTexture, tetapi tidak memakai hook karena hasilnya objek THREE baru. */
const prepTexture = (texture) => {
  if (!texture) return texture;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
};

const PAPER_SIDE = '#f4efe2';
const PAPER_EDGE = '#e7dfcd';
const PAPER_GRAIN = '#d8cdae';

/* ==========================================================================
   Blok ISBN sampul belakang
   Digambar langsung ke tekstur sisi belakang (kanan-bawah) memakai canvas,
   lengkap dengan barcode EAN-13 sehingga buku terlihat seperti terbitan
   resmi. Sumber datanya metadata.isbn yang diisi lewat dashboard admin.
   ========================================================================== */
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/* Utamakan 13 digit apa adanya; 12 digit dilengkapi digit pemeriksa;
   selain itu diisi nol di depan agar barcode tetap sah secara visual. */
const isbnDigitsOf = (raw) => {
  let digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 13) return digits;
  if (digits.length > 13) return digits.slice(0, 13);
  digits = digits.padStart(12, '0').slice(0, 12);
  const check = digits.split('').reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0);
  return digits + String((10 - (check % 10)) % 10);
};

const eanBitsOf = (digits) => {
  let bits = '101';
  const parity = EAN_PARITY[Number(digits[0])];
  for (let i = 1; i <= 6; i += 1) bits += (parity[i - 1] === 'L' ? EAN_L : EAN_G)[Number(digits[i])];
  bits += '01010';
  for (let i = 7; i <= 12; i += 1) bits += EAN_R[Number(digits[i])];
  return `${bits}101`;
};

const isbnFormatted = (digits) => `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 10)}-${digits.slice(10, 11)}-${digits.slice(11)}`;

/* Logo penerbit KNP diukur dari "cover fix ISBN.jpeg" relatif terhadap panel
   sampul: depan kanan-atas; belakang kiri-bawah dengan alas sejajar pelat ISBN
   di 94,6% tinggi panel. */
const PUBLISHER_LOGO_FRONT_PLACEMENT = { x: 0.829, y: 0.07, w: 0.098, anchor: 'top' };
const PUBLISHER_LOGO_BACK_PLACEMENT = { x: 0.086, y: 0.946, w: 0.182, anchor: 'bottom' };
/* Pelat barcode ISBN dari "ISBN Cover Novel.png" (barcode 9786349764513 beserta
   nomor ISBN dan nomor barcode tercetak di bawahnya) ditempel di kanan-bawah
   sampul belakang, pada posisi pelat di cover cetak acuan. */
const ISBN_PLATE_PLACEMENT = { x: 0.68, y: 0.946, w: 0.262, anchor: 'bottom' };

const drawOverlayImage = (ctx, cw, ch, image, placement) => {
  if (!image || !image.width || !image.height) return;
  const dw = cw * placement.w;
  const dh = dw * (image.height / image.width);
  const dx = cw * placement.x;
  const dy = placement.anchor === 'bottom' ? ch * placement.y - dh : ch * placement.y;
  ctx.drawImage(image, dx, dy, dw, dh);
};

const drawIsbnBlock = (ctx, cw, ch, isbn) => {
  const digits = isbnDigitsOf(isbn);
  if (!digits) return;

  // Geometri meniru pelat ISBN pada "cover fix ISBN.jpeg": lebar 26,2% panel,
  // margin kanan 5,8%, tinggi 6,2% panel, alas di 94,6% tinggi panel.
  const boxW = cw * 0.262;
  const boxH = ch * 0.062;
  const x0 = cw - boxW - cw * 0.058;
  const y0 = ch * 0.946 - boxH;
  const padX = boxW * 0.065;
  const headH = boxH * 0.24;
  const gap1 = boxH * 0.07;
  const barH = boxH * 0.40;
  const gap2 = boxH * 0.05;
  const textH = boxH * 0.20;
  const topPad = boxH * 0.02;

  // Pelat putih blok ISBN di kanan-bawah sampul belakang.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x0, y0, boxW, boxH);

  // Strip gelap bertuliskan "ISBN 978-xxx-xxxx-x-x" di atas barcode.
  const headY = y0 + topPad;
  ctx.fillStyle = '#161616';
  ctx.fillRect(x0, headY, boxW, headH);
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 ${Math.max(7, headH * 0.62)}px 'Plus Jakarta Sans', system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`ISBN ${isbnFormatted(digits)}`, x0 + boxW / 2, headY + headH / 2 + 0.5);

  // Garis-garis barcode EAN-13.
  const bits = eanBitsOf(digits);
  const barY = headY + headH + gap1;
  const moduleW = (boxW - padX * 2) / bits.length;
  ctx.fillStyle = '#161616';
  for (let i = 0; i < bits.length; i += 1) {
    if (bits[i] === '1') ctx.fillRect(x0 + padX + i * moduleW, barY, Math.max(1, moduleW), barH);
  }

  // Baris angka di bawah barcode, gaya etalase buku cetak.
  ctx.fillStyle = '#161616';
  ctx.font = `500 ${Math.max(6, textH * 0.9)}px 'Plus Jakarta Sans', system-ui, sans-serif`;
  ctx.fillText(`${digits[0]} ${digits.slice(1, 7)} ${digits.slice(7)}`, x0 + boxW / 2, barY + barH + gap2 + textH / 2);
};

/* Gambar satu sisi sampul (atau potongan panorama [x, x+w]) ke canvas, lalu
   jalankan paintOverlay untuk menempel elemen cetak (logo penerbit, blok ISBN).
   Tanpa gambar, warna kertas tetap dipakai supaya elemen tetap muncul. */
const makeSideTexture = (texture, [x, wdt], paintOverlay) => {
  const image = texture?.image;
  const hasImage = !!(image && image.width && image.height);
  const cw = hasImage ? Math.max(1, Math.round(image.width * wdt)) : 512;
  const ch = hasImage ? image.height : 768;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = PAPER_SIDE;
  ctx.fillRect(0, 0, cw, ch);
  if (hasImage) {
    ctx.drawImage(image, image.width * x, 0, image.width * wdt, image.height, 0, 0, cw, ch);
  }
  if (paintOverlay) paintOverlay(ctx, cw, ch);
  const composed = new THREE.CanvasTexture(canvas);
  composed.colorSpace = THREE.SRGBColorSpace;
  composed.anisotropy = 8;
  composed.wrapS = THREE.ClampToEdgeWrapping;
  composed.wrapT = THREE.ClampToEdgeWrapping;
  composed.needsUpdate = true;
  return composed;
};

/* Kotak putih kosong bawaan sampul belakang (templat barcode lama yang belum
   terisi) ditutup dengan smear tekstur tepat di atasnya, supaya hanya pelat
   barcode ISBN dari file acuan yang terlihat. Posisi kotak diukur dari
   "sampul-belakang.webp" dan panel belakang "sampul-utuh.webp": x 0,746–0,940,
   y 0,913–0,973 dari panel. */
const eraseTemplateBox = (ctx, cw, ch, image, [sliceX, sliceW] = [0, 1]) => {
  if (!image || !image.width || !image.height) return;
  const bx = cw * 0.74;
  const by = ch * 0.906;
  const bw = cw * 0.205;
  const bh = ch * 0.072;
  // Canvas adalah potongan panorama yang direntangkan penuh, jadi koordinat
  // canvas dipetakan kembali ke gambar sumber lewat faktor skala potongan.
  const kx = cw / Math.max(1, image.width * sliceW);
  const srcX = image.width * sliceX + bx / kx;
  const srcW = bw / kx;
  const srcY = by * (image.height / ch);
  ctx.drawImage(image, srcX, Math.max(0, srcY - 3), srcW, 3, bx, by, bw, bh);
};

/* Tekstur sisi belakang: logo penerbit di kiri-bawah dan pelat barcode ISBN
   di kanan-bawah (keduanya sejajar seperti pada cover cetak acuan). Pelat PNG
   dari file acuan didahulukan; blok barcode gambar-canvas dipakai bila admin
   mengisi ISBN sendiri lewat dashboard. */
const makeBackTexture = (texture, isbn, slice, logoImage, plateImage) => {
  if (!isbn && !logoImage && !plateImage) return null;
  return makeSideTexture(texture, slice, (ctx, cw, ch) => {
    if (plateImage) eraseTemplateBox(ctx, cw, ch, texture?.image, slice);
    if (logoImage) drawOverlayImage(ctx, cw, ch, logoImage, PUBLISHER_LOGO_BACK_PLACEMENT);
    if (plateImage) drawOverlayImage(ctx, cw, ch, plateImage, ISBN_PLATE_PLACEMENT);
    else if (isbn) drawIsbnBlock(ctx, cw, ch, isbn);
  });
};

/* Tekstur sisi depan: logo penerbit ditempel di kanan-atas. */
const makeFrontTexture = (texture, slice, logoImage) => {
  if (!logoImage || !texture?.image) return null;
  return makeSideTexture(texture, slice, (ctx, cw, ch) => {
    drawOverlayImage(ctx, cw, ch, logoImage, PUBLISHER_LOGO_FRONT_PLACEMENT);
  });
};

const Book = ({ cover, spine, back, panorama, split, author, isbn, isbnPlate = false, interactive, publisherLogo = true }) => {
  // Punggung & belakang punya gambar sendiri; bila kosong, punggung memakai
  // sampul depan dan belakang memakai warna kertas bawaan material.
  const frontUrl = cover;
  const spineUrl = spine || cover;
  const backUrl = back || '';
  // Hook harus dipanggil tanpa kondisi, jadi sisi belakang selalu memuat gambar
  // (memakai sampul depan bila kosong) dan pemakaiannya diputuskan saat material.
  const coverTexture = useImageTexture(frontUrl);
  const spineTextureSrc = useImageTexture(spineUrl);
  const backTextureSrc = useImageTexture(backUrl || frontUrl);
  // Logo penerbit KNP (depan · belakang) ditempel ke tekstur sampul lewat
  // compositing canvas, mengikuti penempatan pada cover cetak acuan.
  const frontLogoTexture = useImageTexture(PUBLISHER_LOGO_FRONT);
  const backLogoTexture = useImageTexture(PUBLISHER_LOGO_BACK);
  const isbnPlateTexture = useImageTexture(ISBN_PLATE_URL);
  const group = useRef();
  const drag = useRef({ active: false, id: null, x: 0, y: 0, angle: 0, tilt: 0 });
  // Putaran display seperti barang di etalase: berputar penuh 360° terus-menerus
  // dengan kecepatan standar, berhenti sementara saat pengunjung men-drag, lalu
  // melanjutkan dari sudut terakhir tanpa melompat.
  const angle = useRef(-0.45);
  const targetAngle = useRef(-0.45);
  const tilt = useRef(0.05);
  const targetTilt = useRef(0.05);
  const resumeAt = useRef(0);

  const TOUR_SPEED = 0.35; // radian/detik ≈ satu putaran penuh tiap ~18 detik
  const RESUME_DELAY = 2.2; // detik diam setelah drag sebelum berputar lagi

  const w = 2.0;

  // Simpan: panorama lama dipotong horizontal; novel baru memakai gambar utuh
  // untuk tiap sisi sehingga desain sampul tidak pernah terpotong atau melar.
  const image = coverTexture?.image;
  const imgAspect = image && image.width && image.height ? image.width / image.height : 1.6;
  const panoramaMode = panorama && imgAspect > 1.1;

  const spineRatio = panoramaMode ? clampSpine(split?.spine) : 0.05;
  const panelRatio = (1 - spineRatio) / 2;
  // Lebar satu halaman sampul mengikuti porsi panelnya di gambar panorama,
  // sehingga teks/desain di cover tidak pernah terpotong atau melar.
  const pageAspect = panoramaMode ? panelRatio * imgAspect : imgAspect;
  const h = w / (pageAspect || 0.67);
  // Tebal buku sebanding dengan lebar punggung pada gambar panorama.
  const depth = panoramaMode ? (w * spineRatio) / panelRatio : 0.30;

  // Rentang potongan horizontal (kiri→kanan: belakang · punggung · depan).
  const [backU, backW] = panoramaMode ? (split?.back || [0, panelRatio]) : [0, 1];
  const [spineU, spineW] = panoramaMode ? (split?.spineU || [panelRatio, panelRatio + spineRatio]) : [0, 1];
  const [frontU, frontW] = panoramaMode ? (split?.front || [panelRatio + spineRatio, 1]) : [0, 1];

  const frontTexture = useMemo(() => {
    if (publisherLogo && frontLogoTexture?.image) {
      return makeFrontTexture(coverTexture, [frontU, frontW], frontLogoTexture.image)
        || sliceTexture(coverTexture, [frontU, frontW]);
    }
    return sliceTexture(coverTexture, [frontU, frontW]);
  }, [coverTexture, frontU, frontW, frontLogoTexture, publisherLogo]);
  const backTexture = useMemo(
    () => (panoramaMode ? sliceTexture(coverTexture, [backU, backW]) : null),
    [panoramaMode, coverTexture, backU, backW]
  );
  const spineTexture = useMemo(
    () => (panoramaMode ? sliceTexture(coverTexture, [spineU, spineW]) : sliceTexture(spineTextureSrc, [0, 1])),
    [panoramaMode, coverTexture, spineTextureSrc, spineU, spineW]
  );
  // Sisi belakang tanpa gambar sendiri dibiarkan tanpa map, jadi material
  // memakai warna kertas (#f4efe2) alih-alih menggandakan sampul depan.
  const backMaterialTexture = useMemo(() => {
    // Logo penerbit + pelat ISBN memakai compositing canvas: gambar belakang +
    // logo KNP kiri-bawah + pelat barcode (PNG acuan, atau blok gambar-canvas
    // bila ISBN diisi lewat dashboard) kanan-bawah.
    const logoImage = publisherLogo ? backLogoTexture?.image : null;
    const plateImage = isbnPlate ? isbnPlateTexture?.image : null;
    if (isbn || logoImage || plateImage) {
      return makeBackTexture(
        panoramaMode ? coverTexture : (backUrl ? prepTexture(backTextureSrc) : null),
        isbn,
        panoramaMode ? [backU, backW] : [0, 1],
        logoImage,
        plateImage
      );
    }
    if (panoramaMode) return backTexture;
    return backUrl ? sliceTexture(prepTexture(backTextureSrc), [0, 1]) : null;
  }, [panoramaMode, backTexture, backTextureSrc, backUrl, isbn, isbnPlate, coverTexture, backU, backW, backLogoTexture, isbnPlateTexture, publisherLogo]);

  /* Satu kotak buku dengan 6 material — urutan BoxGeometry: +X, -X, +Y, -Y, +Z, -Z.
     - +Z (depan)  : potongan sampul depan
     - -Z (belakang): potongan sampul belakang
     - -X (kiri)   : potongan punggung
     - +X (kanan)  : tepi kertas
     - ±Y          : tepi kertas atas/bawah
     Pendekatan ini menghapus plane terpisah sehingga tidak ada lagi sisi liar
     yang ikut bertekstur (penyebab smear pada tampilan sebelumnya). */
  const bookMaterials = useMemo(() => {
    const paper = new THREE.MeshStandardMaterial({ color: PAPER_EDGE, roughness: 0.92 });
    const paperTop = new THREE.MeshStandardMaterial({ color: PAPER_GRAIN, roughness: 0.9 });
    const front = new THREE.MeshStandardMaterial({ map: frontTexture, roughness: 0.62, metalness: 0.02 });
    const back = new THREE.MeshStandardMaterial({
      color: backMaterialTexture ? '#ffffff' : PAPER_SIDE,
      map: backMaterialTexture,
      roughness: 0.62,
      metalness: 0.02,
    });
    const spine = new THREE.MeshStandardMaterial({ map: spineTexture, roughness: 0.62, metalness: 0.02 });
    // Urutan BoxGeometry: +X (tepi), -X (punggung), +Y, -Y, +Z (depan), -Z (belakang)
    return [paper, spine, paperTop, paperTop, front, back];
  }, [frontTexture, backMaterialTexture, spineTexture]);

  useEffect(() => () => bookMaterials.forEach((material) => material.dispose()), [bookMaterials]);

  // UI eksplorasi (drag) sengaja tidak ikut memutar sendiri; hanya display hero
  // yang berputar 360° seperti barang di etalase.
  useEffect(() => {
    resumeAt.current = 0;
  }, [interactive]);

  // Rotasi display: berputar penuh 360° terus-menerus, jeda singkat setelah
  // pengunjung melepas drag, lalu lanjut dari sudut terakhir tanpa melompat.
  useFrame((_, delta) => {
    if (!interactive) return;
    const step = Math.min(delta, 0.1);
    if (!drag.current.active) {
      if (resumeAt.current > 0) {
        resumeAt.current = Math.max(0, resumeAt.current - step);
      } else {
        targetAngle.current += step * TOUR_SPEED;
      }
    }
    angle.current += (targetAngle.current - angle.current) * Math.min(1, step * 10);
    tilt.current += (targetTilt.current - tilt.current) * Math.min(1, step * 10);
    if (group.current) {
      group.current.rotation.y = angle.current;
      group.current.rotation.x = tilt.current;
    }
  });

  const onPointerDown = (event) => {
    event.stopPropagation();
    event.target.setPointerCapture?.(event.pointerId);
    drag.current = {
      active: true,
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      angle: angle.current,
      tilt: tilt.current,
    };
  };

  const onPointerMove = (event) => {
    const state = drag.current;
    if (!state.active || state.id !== event.pointerId) return;
    event.stopPropagation();
    targetAngle.current = state.angle + (event.clientX - state.x) * 0.012;
    targetTilt.current = Math.max(-0.4, Math.min(0.4, state.tilt + (event.clientY - state.y) * 0.004));
  };

  const endDrag = (event) => {
    if (!drag.current.active) return;
    event.stopPropagation();
    drag.current.active = false;
    angle.current = targetAngle.current;
    tilt.current = targetTilt.current;
    // Lanjut berputar dari sudut terakhir setelah jeda singkat.
    resumeAt.current = RESUME_DELAY;
  };

  return (
    <group
      ref={group}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
      onPointerCancel={endDrag}
    >
      {/* Geser seluruh buku agar pusatnya tepat di tengah canvas. */}
      <group position={[0, 0, 0]}>
        {/* Buku utuh: satu box dengan 6 material — depan, belakang, dan punggung
           memakai potongan sampul penuh yang sama, sisi lain kertas. */}
        <mesh material={bookMaterials}>
          <boxGeometry args={[w, h, depth]} />
        </mesh>
      </group>
    </group>
  );
};

/* Canvas dipakai ulang untuk hero dan seluruh kartu koleksi, sehingga setiap
   novel yang diterbitkan admin tampil dengan model buku 3D yang sama. */
export const BookModel = ({ cover, spine = '', back = '', panorama = false, split = { spine: 0.05, back: [0, 0.475], spineU: [0.475, 0.525], front: [0.525, 1] }, author = '', isbn = '', isbnPlate = false, publisherLogo = true, zoom = 6.0, interactive = true }) => (
  <Canvas className="book-canvas-3d" gl={{ antialias: true, alpha: true }} dpr={[1, 2]}>
    <PerspectiveCamera makeDefault position={[0, 0.1, zoom]} fov={40} />
    <ambientLight intensity={1.1} />
    <directionalLight position={[3, 4, 5]} intensity={1.1} />
    <directionalLight position={[-4, -2, 2]} intensity={0.3} />
    <Suspense fallback={null}>
      <Book key={`${cover}|${spine}|${back}|${panorama}|${isbn}|${isbnPlate}|${publisherLogo}`} cover={cover} spine={spine} back={back} panorama={panorama} split={split} author={author} isbn={isbn} isbnPlate={isbnPlate} publisherLogo={publisherLogo} interactive={interactive} />
    </Suspense>
    {/* OrbitControls hanya untuk zoom; rotasi buku diatur oleh drag sendiri
       agar tidak dobel dengan putaran display. */}
    <OrbitControls enablePan={false} enableRotate={false} enableZoom={interactive} minDistance={4} maxDistance={9} />
  </Canvas>
);

const showcaseModelOf = (novel) => {
  const sides = sidesOf(novel);
  // "http..." dibiarkan apa adanya; path publik tetap relatif terhadap situs,
  // sedangkan path unggahan hanya boleh berada di situs sendiri.
  const absolute = (url) => (!url || /^https?:\/\//i.test(url) ? url : `${API_URL}${url}`);
  const coverIsPublic = sides.front && !/^https?:\/\//i.test(sides.front);
  const toCoverUrl = coverIsPublic ? (url) => url : absolute;
  // ISBN dari dashboard hanya dipakai bila berisi angka; nilai placeholder
  // seperti "-" diperlakukan kosong agar pelat barcode acuan tetap ditempel.
  const rawIsbn = novel?.metadata?.isbn?.trim() || '';
  const metaIsbn = /\d/.test(rawIsbn) ? rawIsbn : '';
  return {
    cover: toCoverUrl(sides.front),
    spine: sides.spine ? toCoverUrl(sides.spine) : '',
    back: sides.back ? toCoverUrl(sides.back) : '',
    panorama: usesPanoramaFallback(novel),
    split: splitOf(novel),
    author: novel?.metadata?.author?.trim() || '',
    isbn: metaIsbn || DEFAULT_ISBN,
    // Bila admin belum mengisi ISBN asli, sampul belakang memakai pelat barcode
    // PNG dari file acuan (nomor ISBN dan nomor barcode tercetak persis seperti
    // file); bila ISBN diisi lewat dashboard, blok barcode digambar dari nilai
    // tersebut. Logo penerbit KNP selalu ditempel pada sampul showcase.
    isbnPlate: !metaIsbn,
    publisherLogo: true,
  };
};

const BookCanvas = ({ novel }) => (
  <div className="canvas-section-3d">
    <BookModel {...showcaseModelOf(novel)} />
    <p className="canvas-hint-3d">⌁ Drag untuk memutar · Scroll untuk zoom · Sentuh untuk berinteraksi</p>
  </div>
);

/* Header bawaan showcase: satu halaman penuh berisi sampul ikut berputar. */
const BrandHeader = () => {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`novel-header${scrolled ? ' is-scrolled' : ''}`}>
      <div className="novel-header-inner">
        <a href="#novel-unggulan" className="novel-header-brand">hanif®</a>
        <nav className="novel-header-nav" aria-label="Navigasi utama">
          <a href="#koleksi">Koleksi</a>
          <Link to="/fragments">Fragments</Link>
          <a href="#contact">Bicara dengan penulis</a>
        </nav>
      </div>
    </header>
  );
};

/* Kartu koleksi: model buku 3D identik dengan hero untuk setiap novel terbit. */
const NovelCard = ({ novel, onOpen }) => (
  <button type="button" className="novel-card" onClick={() => onOpen(novel.content_id)}>
    <span className="novel-card-stage" aria-hidden="true">
      <BookModel {...showcaseModelOf(novel)} zoom={7.2} interactive={false} />
    </span>
    <span>{novel.title}</span>
    {novel.metadata?.author?.trim() && <small>oleh {novel.metadata.author.trim()}</small>}
  </button>
);

/* Halaman /novel/:novelId: novel tunggal yang bisa dibagikan langsung.
   Showcase utama dipakai ulang; alamat yang tidak dikenal kembali ke beranda. */
const NovelRoute = () => {
  const { novelId } = useParams();
  const navigate = useNavigate();
  return (
    <Novel3DShowcase
      focusId={novelId ? decodeURIComponent(novelId) : null}
      onFocusMissing={() => navigate('/portfolio', { replace: true })}
      onFocusChange={(contentId) => navigate(novelPath(contentId), { replace: true })}
    />
  );
};

const Novel3DShowcase = ({ focusId = null, onFocusMissing = null, onFocusChange = null }) => {
  const [novels, setNovels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showSynopsis, setShowSynopsis] = useState(false);
  const [selectedId, setSelectedId] = useState(focusId);

  useEffect(() => {
    let active = true;

    fetch(`${API_URL}/api/portfolio/content?kind=novel&published_only=true`)
      .then((response) => (response.ok ? response.json() : []))
      .then((items) => {
        if (!active) return;
        const publishedNovels = Array.isArray(items) ? items : [];
        setNovels(publishedNovels);
      })
      .catch(() => active && setNovels([]))
      .finally(() => active && setLoading(false));

    return () => { active = false; };
  }, []);

  // /novel/:id yang tidak ada: kembali ke showcase utuh, bukan halaman kosong.
  useEffect(() => {
    if (!focusId || loading) return;
    const exists = novels.some((novel) => novel.content_id === focusId);
    if (!exists && onFocusMissing) onFocusMissing();
  }, [focusId, loading, novels, onFocusMissing]);

  const selectedNovel = useMemo(
    () => novels.find((novel) => novel.content_id === selectedId) || novels[0],
    [novels, selectedId]
  );
  const others = useMemo(
    () => novels.filter((novel) => novel.content_id !== selectedNovel?.content_id),
    [novels, selectedNovel]
  );

  const openNovel = (contentId) => {
    setSelectedId(contentId);
    setShowSynopsis(false);
    // Bila sedang di /novel/:id, alamat ikut berganti agar bisa dibagikan.
    if (focusId && contentId !== focusId && onFocusChange) {
      onFocusChange(contentId);
    }
    if (typeof document !== 'undefined') {
      document.getElementById('novel-unggulan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const description = selectedNovel ? descriptionOf(selectedNovel) : '';
  const synopsis = selectedNovel?.body?.trim() || description;
  const metadata = selectedNovel?.metadata || {};
  const tagline = metadata.tagline?.trim() || DEFAULT_TAGLINE;
  const price = metadata.price?.trim();
  const orderUrl = metadata.order_url?.trim() || '#novel-unggulan';
  const badge = metadata.badge?.trim() || 'Novel perdana - pre-order';
  const author = metadata.author?.trim() || 'Mohammad Hanifuddin Fuadi';
  const introVideo = metadata.intro_video || selectedNovel?.intro_video || '';
  const musicUrl = metadata.music_url || selectedNovel?.music_url || '';

  return (
    <div className="novel-page">
      <BrandHeader />

      <main className="novel-library">
        <section id="novel-unggulan" className="showcase-hero" aria-labelledby="featured-title">
          <div className="showcase-container">
            {selectedNovel ? (
              <>
                <BookCanvas key={selectedNovel.content_id} novel={selectedNovel} />

                <div className="info-section">
                  <p className="info-badge">{badge}</p>
                  <h1 id="featured-title" className="info-title" style={{ fontFamily: titleFontOf(selectedNovel) }}>{selectedNovel.title}</h1>
                  <p className="info-author">oleh {author}</p>
                  <p className="info-tagline">{tagline}</p>
                  <p className="info-description">{description}</p>

                  {price && (
                    <div className="info-price">
                      <span>Harga pre-order</span>
                      <strong>{price}</strong>
                    </div>
                  )}

                  <div className="info-actions">
                    <button type="button" className="btn-primary-3d" onClick={() => setShowSynopsis((open) => !open)} aria-expanded={showSynopsis}>
                      {showSynopsis ? 'Tutup sinopsis' : 'Tentang novel'}
                    </button>
                    {orderUrl.startsWith('http') ? (
                      <a className="btn-secondary-3d" href={orderUrl} target="_blank" rel="noopener noreferrer">Pre-order <span aria-hidden="true">→</span></a>
                    ) : (
                      <a className="btn-secondary-3d" href={orderUrl}>Pre-order <span aria-hidden="true">→</span></a>
                    )}
                  </div>

                  {showSynopsis && (
                    <div className="novel-synopsis-modal">
                      <div className="novel-synopsis-content">
                        <button
                          type="button"
                          className="novel-synopsis-close"
                          onClick={() => setShowSynopsis(false)}
                          aria-label="Tutup sinopsis"
                        >
                          ✕
                        </button>
                        <h2 className="novel-synopsis-title">Tentang Novel</h2>
                        <p className="novel-synopsis-text">{synopsis}</p>

                        {introVideo && (
                          <div className="novel-media-section">
                            <p className="novel-media-label">Video Cuplikan</p>
                            <VideoClip src={introVideo} autoplay active={showSynopsis} />
                          </div>
                        )}

                        {musicUrl && (
                          <div className="novel-media-section">
                            <p className="novel-media-label">Lagu Pengantar</p>
                            <BackgroundMusic src={musicUrl} active={showSynopsis} />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="showcase-awaiting" aria-live="polite">
                <p>Koleksi novel</p>
                <h1 id="featured-title" className="showcase-awaiting-title">{loading ? 'Menyiapkan showcase novel…' : 'Karya baru akan segera hadir.'}</h1>
                <span>{loading ? 'Sebentar lagi sampul novel ditampilkan.' : 'Novel yang diterbitkan akan ditampilkan di sini.'}</span>
              </div>
            )}
          </div>
        </section>

        {others.length > 0 && (
          <section id="koleksi" className="showcase-showcase-section" aria-labelledby="koleksi-title">
            <div className="showcase-showcase-heading">
              <p>Koleksi novel</p>
              <h2 id="koleksi-title">Karya lainnya</h2>
            </div>
            <div className="novel-grid">
              {others.map((novel) => (
                <NovelCard key={novel.content_id} novel={novel} onOpen={openNovel} />
              ))}
            </div>
          </section>
        )}

        <ContactSection />
      </main>

      <PortfolioFooter />
    </div>
  );
};

export default Novel3DShowcase;
export { NovelRoute };
