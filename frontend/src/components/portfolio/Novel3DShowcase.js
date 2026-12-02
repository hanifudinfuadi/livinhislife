import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, useTexture } from '@react-three/drei';
import './Novel3DShowcase.css';

const API_URL = typeof window !== 'undefined' ? window.location.origin : '';
const FALLBACK_COVER = `${process.env.PUBLIC_URL}/images/novel/sampul-utuh.webp`;
const DEFAULT_DESCRIPTION = 'Sebuah novel yang mengisahkan perjalanan spiritual seorang anak dalam memahami makna pengorbanan, kasih sayang, dan doa seorang ibu. Narasi yang menyentuh hati dengan prosa yang dalam, mengajak pembaca merenung tentang ikatan batin antara ibu dan anak.';
const DEFAULT_TAGLINE = 'Doa, Jalan, dan Rumah untuk Jiwa yang Pulang';

const coverOf = (novel) => novel?.images?.[0] || FALLBACK_COVER;
const mediaUrl = (url) => (!url || url.startsWith('http') ? url : `${API_URL}${url}`);
const descriptionOf = (novel) => {
  const description = novel?.description?.trim();
  return description && description.toLowerCase() !== 'jansdja' ? description : DEFAULT_DESCRIPTION;
};

const Book = ({ cover }) => {
  const front = useTexture(cover);
  const back = useTexture(cover);
  front.flipY = true;
  back.flipY = true;

  return (
    <group rotation={[0.04, -0.28, 0]} scale={1.35}>
      {/* Front cover */}
      <mesh position={[0, 0, 0.02]}>
        <boxGeometry args={[2.04, 3.08, 0.04]} />
        <meshStandardMaterial map={front} roughness={0.65} metalness={0.02} />
      </mesh>
      {/* Back cover */}
      <mesh position={[0, 0, -0.02]} rotation={[0, Math.PI, 0]}>
        <boxGeometry args={[2.04, 3.08, 0.04]} />
        <meshStandardMaterial map={back} roughness={0.65} metalness={0.02} />
      </mesh>
      {/* Spine */}
      <mesh position={[-1.01, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[0.06, 3.08, 0.04]} />
        <meshStandardMaterial color="#1c1c1e" roughness={0.9} />
      </mesh>
      {/* Pages block */}
      <mesh position={[0.01, 0, 0]}>
        <boxGeometry args={[1.98, 3.04, 0.08]} />
        <meshStandardMaterial color="#f5f5dc" roughness={0.9} />
      </mesh>
    </group>
  );
};

const BookCanvas = ({ cover }) => (
  <div className="canvas-section-3d">
    <Canvas className="book-canvas-3d" gl={{ antialias: true, alpha: true }} dpr={[1, 2]}>
      <PerspectiveCamera makeDefault position={[0, 0, 6.2]} fov={42} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[3, 4, 5]} intensity={1.35} />
      <directionalLight position={[-4, -2, 2]} intensity={0.35} />
      <Suspense fallback={null}>
        <Book key={cover} cover={cover} />
      </Suspense>
      <OrbitControls enablePan={false} enableZoom minDistance={4.2} maxDistance={9} />
    </Canvas>
    <p className="canvas-hint-3d">⌁ Drag untuk memutar · Scroll untuk zoom · Sentuh untuk berinteraksi</p>
  </div>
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

  if (loading) return <main className="novel-library novel-library-loading" aria-live="polite">Menyiapkan showcase novel…</main>;

  if (!selectedNovel) {
    return (
      <main className="novel-library novel-library-empty">
        <div>
          <p>Koleksi novel</p>
          <h1>Karya baru akan segera hadir.</h1>
          <span>Novel yang diterbitkan akan ditampilkan di sini.</span>
        </div>
      </main>
    );
  }

  const description = descriptionOf(selectedNovel);
  const synopsis = selectedNovel.body?.trim() || description;
  const metadata = selectedNovel.metadata || {};
  const tagline = metadata.tagline?.trim() || DEFAULT_TAGLINE;
  const price = metadata.price?.trim() || 'Rp 135.000';
  const orderUrl = metadata.order_url?.trim() || '#novel-unggulan';
  const badge = metadata.badge?.trim() || 'Novel perdana - pre-order';
  const author = metadata.author?.trim() || 'Mohammad Hanifuddin Fuadi';

  return (
    <main className="novel-library">
      <section id="novel-unggulan" className="showcase-hero" aria-labelledby="featured-title">
        <div className="showcase-container">
          <BookCanvas cover={mediaUrl(coverOf(selectedNovel))} />

          <div className="info-section">
            <p className="info-badge">{badge}</p>
            <h1 id="featured-title" className="info-title">{selectedNovel.title}</h1>
            <p className="info-author">oleh {author}</p>
            <p className="info-tagline">{tagline}</p>
            <p className="info-description">{description}</p>

            <div className="info-price">
              <span>Harga pre-order</span>
              <strong>{price}</strong>
            </div>

            <div className="info-actions">
              <button type="button" className="btn-primary-3d" onClick={() => setShowSynopsis((open) => !open)} aria-expanded={showSynopsis}>
                {showSynopsis ? 'Tutup sinopsis' : 'Tentang novel'}
              </button>
              <a className="btn-secondary-3d" href={orderUrl}>Pre-order <span aria-hidden="true">→</span></a>
            </div>

            {showSynopsis && <div className="novel-synopsis"><p>{synopsis}</p></div>}
          </div>
        </div>
      </section>

      {novels.length > 1 && (
        <section className="novel-shelf" aria-labelledby="shelf-title">
          <div className="novel-shelf-heading">
            <p>Koleksi terbitan</p>
            <h2 id="shelf-title">Pilih novel lain</h2>
          </div>
          <div className="novel-grid">
            {novels.map((novel) => (
              <button
                type="button"
                className={`novel-card${novel.content_id === selectedNovel.content_id ? ' selected' : ''}`}
                key={novel.content_id}
                onClick={() => selectNovel(novel.content_id)}
                aria-pressed={novel.content_id === selectedNovel.content_id}
              >
                <img src={mediaUrl(coverOf(novel))} alt={`Sampul ${novel.title}`} />
                <span>{novel.title}</span>
                {novel.category && <small>{novel.category}</small>}
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
};

export default Novel3DShowcase;
