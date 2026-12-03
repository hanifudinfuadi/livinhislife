import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import PortfolioNav from './PortfolioNav';
import PortfolioFooter from './PortfolioFooter';
import './JournalPage.css';

const API = (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8000');

const mediaUrl = (url) => {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  return `${API}${url.startsWith('/') ? url : `/${url}`}`;
};

const FONT_CLASSES = {
  lora: 'article-font--lora',
  'plus-jakarta': 'article-font--plus-jakarta',
  merriweather: 'article-font--merriweather',
};

/* Alamat baca satu journal: slug bila ada, selain itu article_id. */
const articlePath = (article) => `/journal/${encodeURIComponent(article.slug || article.article_id)}`;

/* Indeks /journal: semua tulisan terbit, sama dengan section “Ide & perspektif”
   di beranda, tetapi memakai halaman sendiri agar bisa dibagikan/di-bookmark. */
const JournalIndex = () => {
  const { hash } = useLocation();
  const [articles, setArticles] = useState([]);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let active = true;
    fetch(`${API}/api/articles?published_only=true`)
      .then((response) => {
        if (!response.ok) throw new Error('failed');
        return response.json();
      })
      .then((items) => {
        if (!active) return;
        setArticles(Array.isArray(items) ? items : []);
        setStatus('ready');
      })
      .catch(() => active && setStatus('failed'));
    return () => {
      active = false;
    };
  }, []);

  // Kembali dari halaman artikel lewat “Semua journal” lalu membuka
  // journal lagi: gulir ke daftar, bukan ke puncak halaman.
  useEffect(() => {
    if (status !== 'ready' || hash !== '#journal') return;
    document.getElementById('journal')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [status, hash]);

  return (
    <div className="journal-page-shell">
      <PortfolioNav />
      <main className="journal-page">
        <header className="journal-header">
          <p className="journal-kicker">hanif®</p>
          <h1 className="journal-title">Journal</h1>
          <p className="journal-description">Ide, catatan, dan perspektif yang saya tulis sendiri.</p>
        </header>

        {status === 'loading' && <p className="journal-empty">Memuat tulisan…</p>}
        {status === 'failed' && <p className="journal-empty">Journal belum dapat dimuat saat ini.</p>}
        {status === 'ready' && articles.length === 0 && (
          <p className="journal-empty">Tulisan baru akan hadir di sini.</p>
        )}

        {articles.length > 0 && (
          <div className="journal-list" id="journal">
            {articles.map((article) => (
              <article key={article.article_id} className={`journal-entry ${FONT_CLASSES[article.font] || ''}`}>
                <Link className="journal-entry-cover" to={articlePath(article)} aria-label={`Baca ${article.title}`}>
                  {article.image_url ? (
                    <img src={mediaUrl(article.image_url)} alt={article.title} loading="lazy" />
                  ) : (
                    <span className="journal-entry-placeholder" aria-hidden="true">✎</span>
                  )}
                </Link>
                <div className="journal-entry-body">
                  <span className="journal-entry-label">{article.category || 'Journal'}</span>
                  <h2 className="journal-entry-title">
                    <Link to={articlePath(article)}>{article.title}</Link>
                  </h2>
                  {article.excerpt && <p className="journal-entry-excerpt">{article.excerpt}</p>}
                  <Link className="journal-entry-more" to={articlePath(article)}>
                    Baca selengkapnya →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
      <PortfolioFooter />
    </div>
  );
};

export default JournalIndex;
