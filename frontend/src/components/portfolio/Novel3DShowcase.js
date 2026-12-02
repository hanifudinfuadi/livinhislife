import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, useTexture } from '@react-three/drei';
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

const coverOf = (novel) => novel?.metadata?.front_cover || novel?.images?.[0] || FALLBACK_COVER;
const backCoverOf = (novel) => novel?.metadata?.back_cover || novel?.images?.[1] || novel?.metadata?.front_cover || novel?.images?.[0] || FALLBACK_COVER;
const mediaUrl = (url) => (!url || url.startsWith('http') ? url : `${API_URL}${url}`);

/* Sampul panorama (punggung · tulang buku · depan) tidak dipotong lewat
   texture.repeat — duplikasi tekstur itu bisa gagal dimuat di shader — tetapi
   lewat UV mesh: setiap sisi hanya mengambil jendela gambar yang relevan. */
const PANORAMA_RATIO = 1.6;
const SPLIT = { back: [0, 0.43], spine: [0.43, 0.05], front: [0.48, 0.52] };

const isPanorama = (novel) => {
  const ratio = Number(novel?.metadata?.cover_ratio || 0);
  if (ratio) return ratio >= PANORAMA_RATIO;
  return novel?.images?.[0] === FALLBACK_COVER;
};

const uvRange = ([x, w]) => `uv.x = ${x} + uv.x * ${w};`;

/* Sisipkan pergeseran UV sebelum shader memakai vUv, sehingga mesh menampilkan
   jendela gambar tertentu (sampul depan / tulang / punggung). */
const addUvShift = (range) => (shader) => {
  shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n${range}`);
};

const UV_BACK = uvRange(SPLIT.back);
const UV_SPINE = uvRange(SPLIT.spine);
const UV_FRONT = uvRange(SPLIT.front);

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
          playsInline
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
    <>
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
    </>
  );
};

/* Buku 3D utuh: sampul depan, sampul belakang, tulang buku, dan tepi halaman
   dipanggil sebagai mesh terpisah dengan tekstur masing-masing, sehingga
   admin dapat mengunggah sampul depan dan belakang secara terpisah. */
const Book = ({ frontCover, backCover, panorama }) => {
  const frontTex = useTexture(frontCover);
  const backTex = useTexture(backCover);
  frontTex.flipY = true;
  backTex.flipY = true;

  const group = React.useRef();

  const w = 2.04 * (panorama ? 1.55 : 1);
  const h = 3.08 * (panorama ? 1.55 : 1);
  const depth = 0.18;
  const frame = panorama ? { rotation: [0, -0.2, 0], scale: 1.12 } : { rotation: [0.04, -0.28, 0], scale: 1.35 };

  // Rotasi 360 derajat berturut-turut (pameran showcase)
  useFrame(({ clock }) => {
    if (group.current) {
      const t = clock.elapsedTime;
      const angle = (t % 10) / 10 * Math.PI * 2;
      group.current.rotation.y = frame.rotation[1] + angle;
    }
  });

  return (
    <group ref={group} rotation={frame.rotation} scale={frame.scale}>
      {/* Sampul depan */}
      <mesh position={[0, 0, depth / 2]}>
        <boxGeometry args={[w, h, 0.04]} />
        <meshStandardMaterial map={frontTex} onBeforeCompile={panorama ? addUvShift(UV_FRONT) : undefined} roughness={0.65} metalness={0.02} />
      </mesh>
      {/* Sampul belakang */}
      <mesh position={[0, 0, -depth / 2]} rotation={[0, Math.PI, 0]}>
        <boxGeometry args={[w, h, 0.04]} />
        <meshStandardMaterial map={backTex} onBeforeCompile={panorama ? addUvShift(UV_BACK) : undefined} roughness={0.65} metalness={0.02} />
      </mesh>
      {/* Tulang buku */}
      <mesh position={[-w / 2, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[depth, h, 0.04]} />
        <meshStandardMaterial
          map={panorama ? backTex : undefined}
          onBeforeCompile={panorama ? addUvShift(UV_SPINE) : undefined}
          color={panorama ? '#ffffff' : '#1c1c1e'}
          roughness={0.75}
        />
      </mesh>
      {/* Tepi halaman di sisi berlawanan tulang */}
      {!panorama && (
        <mesh position={[w / 2, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[depth, h, 0.03]} />
          <meshStandardMaterial color="#f5f5dc" roughness={0.95} />
        </mesh>
      )}
    </group>
  );
};

const BookCanvas = ({ frontCover, backCover, panorama }) => (
  <div className="canvas-section-3d">
    <Canvas className="book-canvas-3d" gl={{ antialias: true, alpha: true }} dpr={[1, 2]}>
      <PerspectiveCamera makeDefault position={[0, 0, 6.2]} fov={42} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[3, 4, 5]} intensity={1.35} />
      <directionalLight position={[-4, -2, 2]} intensity={0.35} />
      <Suspense fallback={null}>
        <Book key={`${frontCover}|${backCover}`} frontCover={frontCover} backCover={backCover} panorama={panorama} />
      </Suspense>
      <OrbitControls enablePan={false} enableZoom minDistance={4.2} maxDistance={9} />
    </Canvas>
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

/* Grid showcase: setiap novel terbit tampil sebagai kartu sampul yang
   membuka detail utamanya saat diklik. */
const NovelShowcaseGrid = ({ novels, selectedId, onSelect, loading }) => (
  <section id="koleksi" className="showcase-showcase-section" aria-labelledby="showcase-showcase-title">
    <div className="showcase-showcase-heading">
      <p>Showcase novel</p>
      <h2 id="showcase-showcase-title">Karya yang sedang dipamerkan</h2>
    </div>
    {loading ? (
      <p className="showcase-showcase-state">Menyiapkan showcase novel…</p>
    ) : novels.length ? (
      <div className="novel-grid">
        {novels.map((novel) => (
          <button
            type="button"
            className={`novel-card${novel.content_id === selectedId ? ' selected' : ''}`}
            key={novel.content_id}
            onClick={() => onSelect(novel.content_id)}
            aria-pressed={novel.content_id === selectedId}
          >
            <img
              src={mediaUrl(coverOf(novel))}
              alt={`Sampul ${novel.title}`}
              loading="lazy"
              style={isPanorama(novel) ? { objectPosition: '100% 50%' } : undefined}
            />
            <span style={{ fontFamily: titleFontOf(novel) }}>{novel.title}</span>
            {novel.category && <small>{novel.category}</small>}
          </button>
        ))}
      </div>
    ) : (
      <p className="showcase-showcase-state">Karya baru akan segera hadir.</p>
    )}
  </section>
);

const Novel3DShowcase = () => {
  const [novels, setNovels] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [showSynopsis, setShowSynopsis] = useState(false);

  useEffect(() => {
    let active = true;

    fetch(`${API_URL}/api/portfolio/content?kind=novel&published_only=true`)
      .then((response) => (response.ok ? response.json() : []))
      .then((items) => {
        if (!active) return;
        const publishedNovels = Array.isArray(items) ? items : [];
        setNovels(publishedNovels);
        setSelectedId(publishedNovels[0]?.content_id || '');
      })
      .catch(() => active && setNovels([]))
      .finally(() => active && setLoading(false));

    return () => { active = false; };
  }, []);

  const selectedNovel = useMemo(
    () => novels.find((novel) => novel.content_id === selectedId) || novels[0],
    [novels, selectedId]
  );

  const selectNovel = (contentId) => {
    setSelectedId(contentId);
    setShowSynopsis(false);
    document.getElementById('novel-unggulan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
                <BookCanvas frontCover={mediaUrl(coverOf(selectedNovel))} backCover={mediaUrl(backCoverOf(selectedNovel))} panorama={isPanorama(selectedNovel)} />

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
                    <a className="btn-secondary-3d" href={orderUrl}>Pre-order <span aria-hidden="true">→</span></a>
                  </div>

                  {showSynopsis && <div className="novel-synopsis"><p>{synopsis}</p></div>}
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

        <NovelShowcaseGrid
          novels={novels}
          selectedId={selectedId}
          onSelect={selectNovel}
          loading={loading}
        />

        <ContactSection />
      </main>

      <PortfolioFooter />
    </div>
  );
};

export default Novel3DShowcase;
