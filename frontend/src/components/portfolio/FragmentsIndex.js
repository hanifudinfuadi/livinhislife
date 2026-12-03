import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PortfolioNav from './PortfolioNav';
import PortfolioFooter from './PortfolioFooter';
import './JournalPage.css';

const API = (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8000');

const resolveMediaUrl = (url) => {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  return `${API}${url.startsWith('/') ? url : `/${url}`}`;
};

const categoryOf = (item) => {
  if (item.kind === 'novel') return 'Novel';
  if (item.kind === 'creative') return item.category || 'Karya';
  return 'Dokumentasi';
};

/* Indeks semua fragment (dokumentasi, karya, novel) yang sudah terbit.
   Setiap kartu membuka /fragments/:contentId. */
const FragmentsIndex = () => {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('loading');
  const [filter, setFilter] = useState('Semua');

  useEffect(() => {
    let active = true;
    fetch(`${API}/api/portfolio/content?published_only=true`)
      .then((response) => {
        if (!response.ok) throw new Error('failed');
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setItems(Array.isArray(data) ? data : []);
        setStatus('ready');
      })
      .catch(() => active && setStatus('failed'));
    return () => {
      active = false;
    };
  }, []);

  const categories = ['Semua', ...Array.from(new Set(items.map(categoryOf)))];
  const visible = filter === 'Semua' ? items : items.filter((item) => categoryOf(item) === filter);

  return (
    <div className="journal-page-shell">
      <PortfolioNav />
      <main className="journal-page">
        <header className="journal-header">
          <p className="journal-kicker">hanif®</p>
          <h1 className="journal-title">Fragments</h1>
          <p className="journal-description">
            Dokumentasi, karya, dan cerita yang saya susun menjadi satu arsip.
          </p>
        </header>

        {status === 'loading' && <p className="journal-empty">Memuat fragments…</p>}
        {status === 'failed' && <p className="journal-empty">Fragments belum dapat dimuat saat ini.</p>}
        {status === 'ready' && items.length === 0 && (
          <p className="journal-empty">Belum ada fragment yang diterbitkan.</p>
        )}

        {items.length > 0 && (
          <>
            <div className="fragments-filter" role="group" aria-label="Saring fragment">
              {categories.map((category) => (
                <button
                  key={category}
                  type="button"
                  className={`fragments-filter-btn${filter === category ? ' is-active' : ''}`}
                  onClick={() => setFilter(category)}
                >
                  {category}
                </button>
              ))}
              <span className="fragments-count">{visible.length} fragment</span>
            </div>

            <div className="journal-list">
              {visible.map((item) => {
                const cover = resolveMediaUrl(item.images?.[0] || item.metadata?.front_cover || '');
                return (
                  <article key={item.content_id} className="journal-entry">
                    <Link className="journal-entry-cover" to={`/fragments/${item.content_id}`} aria-label={`Buka ${item.title}`}>
                      {cover ? (
                        <img src={cover} alt={item.title} loading="lazy" />
                      ) : (
                        <span className="journal-entry-placeholder" aria-hidden="true">◍</span>
                      )}
                    </Link>
                    <div className="journal-entry-body">
                      <span className="journal-entry-label">{categoryOf(item)}</span>
                      <h2 className="journal-entry-title">
                        <Link to={`/fragments/${item.content_id}`}>{item.title}</Link>
                      </h2>
                      {item.description && <p className="journal-entry-excerpt">{item.description}</p>}
                      <Link className="journal-entry-more" to={`/fragments/${item.content_id}`}>
                        Lihat fragment →
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </main>
      <PortfolioFooter />
    </div>
  );
};

export default FragmentsIndex;
