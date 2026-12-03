import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import ContactSection from './ContactSection';
import PortfolioFooter from './PortfolioFooter';
import './Novel3DShowcase.css';

const API_URL = typeof window !== 'undefined' ? window.location.origin : '';
const FALLBACK_COVER = `${process.env.PUBLIC_URL}/images/novel/sampul-utuh.webp`;
const DEFAULT_DESCRIPTION = 'Sebuah novel yang mengisahkan perjalanan spiritual seorang anak dalam memahami makna pengorbanan, kasih sayang, dan doa seorang ibu. Narasi yang menyentuh hati dengan prosa yang dalam, mengajak pembaca merenung tentang ikatan batin antara ibu dan anak.';
const DEFAULT_TAGLINE = 'Doa, Jalan, dan Rumah untuk Jiwa yang Pulang';

const FONTS = {
  lora: "'Lora', Georgia, 'Times New Roman', serif",
  'plus-jakarta': "'Plus Jakarta Sans', system-ui, sans-serif",
  merriweather: "'Merriweather', Georgia, 'Times New Roman', serif",
};
const titleFontOf = (novel) => FONTS[novel?.font] || "Georgia, 'Times New Roman', serif";

const mediaUrl = (url) => (!url || url.startsWith('http') ? url : `${API_URL}${url}`);

/* Sampul yang dipakai buku 3D. Admin bisa mengunggah satu gambar panorama
   (belakang · tulang · depan) atau sampul depan terpisah; sampul panorama
   selalu diutamakan karena paling setia pada desain cover aslinya. */
const coverOf = (novel) => (
  novel?.images?.[0]
  || novel?.metadata?.full_cover
  || novel?.metadata?.front_cover
  || FALLBACK_COVER
);

const PANORAMA_RATIO = 1.1;

/* Jenis sampul ditandai admin lewat metadata.cover_type ("panorama" untuk satu
   gambar utuh, "front" untuk sampul depan saja). Bila belum ditandai, rasio
   gambar dipakai sebagai tebakan: panorama jauh lebih lebar daripada buku. */
const coverTypeOf = (novel) => {
  const type = novel?.metadata?.cover_type;
  if (type === 'panorama' || type === 'front') return type;
  const ratio = Number(novel?.metadata?.cover_ratio || 0);
  if (ratio) return ratio >= PANORAMA_RATIO ? 'panorama' : 'front';
  const cover = novel?.metadata?.front_cover || novel?.images?.[0] || '';
  return cover === FALLBACK_COVER ? 'panorama' : 'front';
};

const isPanorama = (novel) => coverTypeOf(novel) === 'panorama';
void isPanorama;

/* Bagi gambar sampul penuh menjadi belakang · punggung · depan secara simetris.
   Lebar punggung default 5% (sesuai "sampul utuh"); admin dapat menyesuaikan
   lewat metadata.spine_ratio agar potongan model setia pada sampul unggahan. */
const splitOf = (novel) => {
  const spine = Math.min(0.10, Math.max(0.02, Number(novel?.metadata?.spine_ratio) || 0.05));
  const panel = (1 - spine) / 2;
  return { back: panel, front: panel, spine };
};

const descriptionOf = (novel) => {
  const description = novel?.description?.trim();
  return description && description.toLowerCase() !== 'jansdja' ? description : DEFAULT_DESCRIPTION;
};

/* Video cuplikan: putar otomatis + loop bila admin centang “autoplay video”.
   Browser biasanya memblokir autoplay tanpa interaksi pengguna, jadi kita
   menampilkan tombol “Mulai” sebagai fallback saat autoplay diblokir. */
const VideoClip = ({ src, autoplay }) => {
  const videoRef = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const [started, setStarted] = useState(false);

  const tryPlay = async () => {
    if (!videoRef.current) return;
    try {
      await videoRef.current.play();
      setStarted(true);
      setBlocked(false);
    } catch {
      setBlocked(true);
      setStarted(true);
    }
  };

  useEffect(() => {
    if (!autoplay || !src) return;
    tryPlay();
  }, [autoplay, src]);

  const handleStart = () => tryPlay();

  if (!src) return null;

  return (
    <>
      {started && (
        <video
          ref={videoRef}
          className="novel-video"
          autoPlay={autoplay && !blocked}
          loop={autoplay && !blocked}
          muted
          playsInline
          onError={() => setBlocked(true)}
        >
          <source src={mediaUrl(src)} type="video/mp4" />
          Browser Anda tidak mendukung pemutaran video.
        </video>
      )}
      {blocked && started && (
        <div className="novel-video-overlay">
          <p>Putar video untuk melanjutkan</p>
          <button type="button" onClick={handleStart}>Mulai video</button>
        </div>
      )}
    </>
  );
};

/* Lagu pengantar: putar otomatis + loop bila admin centang “autoplay musik”. */
const BackgroundMusic = ({ src, autoplay }) => {
  const audioRef = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const [started, setStarted] = useState(false);

  const tryPlay = async () => {
    if (!audioRef.current) return;
    try {
      await audioRef.current.play();
      setStarted(true);
      setBlocked(false);
    } catch {
      setBlocked(true);
      setStarted(true);
    }
  };

  useEffect(() => {
    if (!autoplay || !src) return;
    tryPlay();
  }, [autoplay, src]);

  const handleStart = () => tryPlay();

  if (!src) return null;

  return (
    <div className="novel-music-wrapper">
      {started && (
        <audio
          ref={audioRef}
          autoPlay={autoplay && !blocked}
          loop={autoplay && !blocked}
        >
          <source src={mediaUrl(src)} type="audio/mpeg" />
          Browser Anda tidak mendukung pemutaran audio.
        </audio>
      )}
      {blocked && started && (
        <div className="novel-music-overlay">
          <p>Putar musik untuk melanjutkan</p>
          <button type="button" onClick={handleStart}>Mulai musik</button>
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
   Buku 3D
   ========================================================================== */

/* Potong satu gambar sampul penuh menjadi tiga sisi dengan menyalin tekstur
   lalu mengatur offset & repeat-nya — tanpa menyentuh shader, sehingga potongan
   depan · punggung · belakang selalu setia pada gambar yang diunggah admin. */
const sliceTexture = (texture, [x, wdt]) => {
  if (!texture) return texture;
  const sliced = texture.clone();
  // repeat + offset hanya bekerja dengan RepeatWrapping; ClampToEdge membuat
  // piksel terakhir terulur ke seluruh permukaan (tampak seperti smear).
  sliced.wrapS = THREE.RepeatWrapping;
  sliced.wrapT = THREE.ClampToEdgeWrapping;
  sliced.offset.set(x, 0);
  sliced.repeat.set(wdt, 1);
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

const PAPER_SIDE = '#f4efe2';
const PAPER_EDGE = '#e7dfcd';
const PAPER_GRAIN = '#d8cdae';

const Book = ({ cover, coverType, split, author }) => {
  const coverTexture = useImageTexture(cover);
  const group = useRef();
  const drag = useRef({ active: false, id: null, x: 0, y: 0, angle: 0, tilt: 0 });
  const autoRotate = useRef(true);
  const angle = useRef(-0.36);
  const targetAngle = useRef(-0.36);
  const tilt = useRef(0.05);
  const targetTilt = useRef(0.05);

  const w = 2.0;
  const board = 0.05; // tebal papan sampul

  // Rasio gambar dipakai agar potongan sampul pada model persis mengikuti
  // gambar penuh yang diunggah admin, bukan perkiraan tetap.
  const image = coverTexture?.image;
  const imgAspect = image && image.width && image.height ? image.width / image.height : 1.6;
  // Sampul penuh (panorama) jauh lebih lebar daripada satu halaman buku.
  const panorama = imgAspect > 1.1;

  // Belakang · punggung · depan dibagi simetris dari satu gambar sampul penuh
  // (kiri ke kanan), sehingga desain cover tidak terpotong atau melar.
  const spineRatio = panorama ? (split?.spine ?? 0.05) : 0.05;
  const panelRatio = (1 - spineRatio) / 2;
  const pageAspect = panorama ? panelRatio * imgAspect : imgAspect;
  const h = w / (pageAspect || 0.67);
  const depth = panorama ? (w * spineRatio) / panelRatio : 0.30; // tebal total buku
  // Punggung buku: potongan tengah panorama punya lebar relatif spineRatio
  // terhadap total (2 panel + punggung), jadi lebarnya diturunkan dari itu
  // bukan angka tetap — supaya teks punggung tidak melar.
  const spineWidth = panorama ? depth : 0.04;
  const pagesWidth = w - spineWidth;
  // Blok kertas harus berada DI ANTARA papan sampul, bukan menembusnya.
  const blockDepth = Math.max(0.04, depth - 0.02);

  // UV range untuk masing-masing sisi dari satu gambar sampul penuh
  // (kiri ke kanan: belakang · punggung · depan)
  const UV_BACK = [0, panelRatio];
  const UV_SPINE = [panelRatio, panelRatio + spineRatio];
  const UV_FRONT = panorama ? [panelRatio + spineRatio, 1.0] : [0, 1];
  const [frontU, frontW] = UV_FRONT;
  const [backU, backW] = UV_BACK;
  const [spineU, spineW] = UV_SPINE;

  const frontTexture = useMemo(() => sliceTexture(coverTexture, [frontU, frontW]), [coverTexture, frontU, frontW]);
  const backTexture = useMemo(() => sliceTexture(coverTexture, [backU, backW]), [coverTexture, backU, backW]);
  const spineTexture = useMemo(() => sliceTexture(coverTexture, [spineU, spineW]), [coverTexture, spineU, spineW]);

  const pageCenterX = spineWidth / 2 + pagesWidth / 2;

  // Rotasi lambat yang berhenti saat buku dipegang, lalu berlanjut lagi.
  useFrame((_, delta) => {
    if (autoRotate.current) targetAngle.current = angle.current + delta * 0.52;
    angle.current += (targetAngle.current - angle.current) * Math.min(1, delta * 10);
    tilt.current += (targetTilt.current - tilt.current) * Math.min(1, delta * 10);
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
    autoRotate.current = false;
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
      <group position={[-pageCenterX, 0, 0]}>
        {/* Blok kertas: berada di antara papan sampul agar tepinya rata. */}
        <mesh position={[pageCenterX, 0, 0]}>
          <boxGeometry args={[pagesWidth + 0.015, h - 0.07, blockDepth]} />
          <meshStandardMaterial color={PAPER_SIDE} roughness={0.95} />
        </mesh>

        {/* Papan sampul depan & belakang (kertas greyboard di bawah cover). */}
        <mesh position={[pageCenterX, 0, depth / 2 + board / 2]}>
          <boxGeometry args={[w, h, board]} />
          <meshStandardMaterial color={PAPER_GRAIN} roughness={0.8} />
        </mesh>
        <mesh position={[pageCenterX, 0, -depth / 2 - board / 2]}>
          <boxGeometry args={[w, h, board]} />
          <meshStandardMaterial color={PAPER_GRAIN} roughness={0.8} />
        </mesh>

        {/* Sampul depan — plane satu sisi, potongan kanan dari sampul penuh.
           Plane dipakai (bukan box) agar tidak ada sisi dalam yang ikut
           bertekstur dan tampak melar saat buku diputar. */}
        <mesh position={[pageCenterX, 0, depth / 2 + board + 0.006]}>
          <planeGeometry args={[w, h]} />
          <meshStandardMaterial map={frontTexture} roughness={0.6} metalness={0.02} />
        </mesh>

        {/* Sampul belakang — plane menghadap ke belakang. Bila gambar hanya
           sampul depan, pakai kertas agar tidak menampilkan potongan salah. */}
        <mesh position={[pageCenterX, 0, -depth / 2 - board - 0.006]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[w, h]} />
          {panorama
            ? <meshStandardMaterial map={backTexture} roughness={0.6} metalness={0.02} />
            : <meshStandardMaterial color={PAPER_SIDE} roughness={0.8} />}
        </mesh>

        {/* Tulang buku — plane di sisi kiri, potongan tengah sampul penuh. */}
        <mesh position={[pageCenterX - pagesWidth / 2 - 0.006, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[depth, h]} />
          {panorama
            ? <meshStandardMaterial map={spineTexture} roughness={0.6} metalness={0.02} />
            : <meshStandardMaterial color={PAPER_SIDE} roughness={0.8} />}
        </mesh>

        {/* Tepi atas & bawah blok halaman. */}
        <mesh position={[pageCenterX, h / 2 - 0.02, 0]}>
          <boxGeometry args={[pagesWidth + 0.01, 0.03, blockDepth - 0.01]} />
          <meshStandardMaterial color={PAPER_EDGE} roughness={0.9} />
        </mesh>
        <mesh position={[pageCenterX, -h / 2 + 0.02, 0]}>
          <boxGeometry args={[pagesWidth + 0.01, 0.03, blockDepth - 0.01]} />
          <meshStandardMaterial color={PAPER_EDGE} roughness={0.9} />
        </mesh>

        {/* Tepi kanan halaman (fore-edge). */}
        <mesh position={[pageCenterX + pagesWidth / 2 + 0.008, 0, 0]}>
          <boxGeometry args={[0.016, h - 0.07, blockDepth]} />
          <meshStandardMaterial color={PAPER_EDGE} roughness={0.85} />
        </mesh>
        {/* Garis lembaran agar terlihat seperti tumpukan kertas. */}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[pageCenterX + pagesWidth / 2 + 0.011, side * (h / 2 - 0.1), 0]}>
            <boxGeometry args={[0.016, 0.02, blockDepth - 0.01]} />
            <meshStandardMaterial color={PAPER_GRAIN} roughness={0.9} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

/* Canvas dipakai ulang untuk hero dan seluruh kartu koleksi, sehingga setiap
   novel yang diterbitkan admin tampil dengan model buku 3D yang sama. */
export const BookModel = ({ cover, coverType = 'front', split = { back: 0.475, front: 0.475, spine: 0.05 }, author = '', zoom = 6.0, interactive = true }) => (
  <Canvas className="book-canvas-3d" gl={{ antialias: true, alpha: true }} dpr={[1, 2]}>
    <PerspectiveCamera makeDefault position={[0, 0.1, zoom]} fov={40} />
    <ambientLight intensity={1.1} />
    <directionalLight position={[3, 4, 5]} intensity={1.1} />
    <directionalLight position={[-4, -2, 2]} intensity={0.3} />
    <Suspense fallback={null}>
      <Book key={`${cover}|${coverType}`} cover={cover} coverType={coverType} split={split} author={author} />
    </Suspense>
    <OrbitControls enablePan={false} enableZoom={interactive} minDistance={4} maxDistance={9} />
  </Canvas>
);

const showcaseModelOf = (novel) => ({
  cover: mediaUrl(coverOf(novel)),
  coverType: coverTypeOf(novel),
  split: splitOf(novel),
  author: novel?.metadata?.author?.trim() || '',
});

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

const Novel3DShowcase = () => {
  const [novels, setNovels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showSynopsis, setShowSynopsis] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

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
  const autoplayVideo = metadata.autoplay_video === true;
  const autoplayMusic = metadata.autoplay_music === true;

  return (
    <div className="novel-page">
      <BrandHeader />

      <main className="novel-library">
        <section id="novel-unggulan" className="showcase-hero" aria-labelledby="featured-title">
          <div className="showcase-container">
            {selectedNovel ? (
              <>
                <BookCanvas key={selectedNovel.content_id} novel={selectedNovel} />

                {introVideo && <VideoClip src={introVideo} autoplay={autoplayVideo} />}
                {musicUrl && <BackgroundMusic src={musicUrl} autoplay={autoplayMusic} />}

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
                            <VideoClip src={introVideo} autoplay={true} />
                          </div>
                        )}

                        {musicUrl && (
                          <div className="novel-media-section">
                            <p className="novel-media-label">Lagu Pengantar</p>
                            <BackgroundMusic src={musicUrl} autoplay={true} />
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
                <h1 id="featured-title">{loading ? 'Menyiapkan showcase novel…' : 'Karya baru akan segera hadir.'}</h1>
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
