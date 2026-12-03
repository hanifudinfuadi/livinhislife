import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useParams } from 'react-router-dom';
import PortfolioNav from './PortfolioNav';
import PortfolioFooter from './PortfolioFooter';
import './WorkDetail.css';

const API = (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8000');

const mediaUrl = (url) => {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  return `${API}${url.startsWith('/') ? url : `/${url}`}`;
};

const FONT_CLASSES = {
  lora: 'wd-detail--font-lora',
  'plus-jakarta': 'wd-detail--font-plus-jakarta',
  merriweather: 'wd-detail--font-merriweather',
};

const splitParagraphs = (text) =>
  String(text || '')
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);

/* Journal dibuka lewat /journal/:slug (slug dari judul) atau
   /journal/:articleId sebagai cadangan. Backend mencari keduanya. */
const JournalArticle = () => {
  const { articleKey } = useParams();
  const { state } = useLocation();
  const [article, setArticle] = useState(state?.article || null);
  const [status, setStatus] = useState(state?.article ? 'ready' : 'loading');
  const [audioOn, setAudioOn] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const audioRef = useRef(null);
  const videoRef = useRef(null);

  useEffect(() => {
    if (!articleKey) {
      setStatus('missing');
      return undefined;
    }
    let active = true;
    setStatus((current) => (current === 'ready' ? current : 'loading'));
    fetch(`${API}/api/articles/${encodeURIComponent(decodeURIComponent(articleKey))}`, {
      credentials: 'include',
    })
      .then(async (response) => {
        if (response.status === 404) throw new Error('not-found');
        if (!response.ok) throw new Error('failed');
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setArticle(data);
        setStatus('ready');
      })
      .catch((error) => {
        if (active) setStatus(error.message === 'not-found' ? 'missing' : 'failed');
      });
    return () => {
      active = false;
    };
  }, [articleKey]);

  const musicTrack = mediaUrl(article?.music_url);
  const videoTrack = mediaUrl(article?.intro_video);
  const paragraphs = splitParagraphs(article?.body);

  // Internet Explorer tidak dipakai, tetapi sebagian peramban menahan autoplay
  // sampai ada interaksi; pengunjung bisa menyalakannya lewat tombol.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !musicTrack) {
      setAudioOn(false);
      return undefined;
    }
    audio.volume = 0.6;
    const attempt = audio.play();
    if (attempt && typeof attempt.then === 'function') {
      attempt
        .then(() => {
          setAudioOn(true);
          setAudioBlocked(false);
        })
        .catch(() => {
          setAudioOn(false);
          setAudioBlocked(true);
        });
    }
    return () => {
      audio.pause();
    };
  }, [musicTrack]);

  const toggleAudio = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => {
          setAudioOn(true);
          setAudioBlocked(false);
        })
        .catch(() => setAudioBlocked(true));
    } else {
      audio.pause();
      setAudioOn(false);
    }
  };

  const toggleVideoSound = () => {
    const video = videoRef.current;
    const next = !videoMuted;
    setVideoMuted(next);
    if (!video) return;
    video.muted = next;
    if (!next) video.play().catch(() => { });
  };

  if (status === 'loading') {
    return (
      <div className="work-detail">
        <PortfolioNav />
        <p className="wd-status">Memuat journal…</p>
      </div>
    );
  }

  if (status !== 'ready' || !article) {
    return (
      <div className="work-detail">
        <PortfolioNav />
        <div className="wd-status">
          <h1>Journal tidak ditemukan</h1>
          <p>Tulisan yang Anda cari mungkin sudah tidak tersedia.</p>
          <Link className="wd-back-link" to="/journal">
            ← Kembali ke journal
          </Link>
        </div>
        <PortfolioFooter />
      </div>
    );
  }

  return (
    <div className={`work-detail ${FONT_CLASSES[article.font] || ''}`}>
      <PortfolioNav />

      <article className="wd-hero">
        <div className="wd-hero-inner">
          <Link className="wd-back-link" to="/journal">
            ← Semua journal
          </Link>
          <div className="wd-meta">
            <span className="wd-badge">{article.category || 'Journal'}</span>
            {!article.published && <span className="wd-count">Draf · hanya terlihat admin</span>}
          </div>

          <h1 className="wd-title">{article.title}</h1>
          {article.excerpt && <p className="wd-summary">{article.excerpt}</p>}

          {musicTrack && (
            <div className="wd-player">
              <button
                type="button"
                className="wd-player-btn"
                onClick={toggleAudio}
                aria-label={audioOn ? 'Jeda lagu pengantar' : 'Putar lagu pengantar'}
              >
                {audioOn ? '❚❚' : '▶'}
              </button>
              <div className="wd-player-text">
                <span className="wd-player-label">Lagu pengantar</span>
                <span className="wd-player-title">{article.music_title || 'Lagu pengantar'}</span>
              </div>
              <span className={`wd-player-state${audioOn ? ' is-playing' : ''}`}>
                {audioOn ? 'Diputar' : 'Jeda'}
              </span>
              <audio ref={audioRef} src={musicTrack} loop preload="auto" crossOrigin="anonymous" />
            </div>
          )}
          {audioBlocked && !audioOn && (
            <p className="wd-audio-hint">
              Browser menahan pemutaran otomatis. Tekan tombol ▶ untuk mulai.
            </p>
          )}
        </div>
      </article>

      {article.image_url && (
        <section className="wd-story">
          <div className="wd-story-inner">
            <img className="wd-journal-cover" src={mediaUrl(article.image_url)} alt={article.title} loading="eager" />
          </div>
        </section>
      )}

      {videoTrack && (
        <section className="wd-intro">
          <div className="wd-intro-inner">
            <h2 className="wd-section-label">Cuplikan</h2>
            <div className="wd-intro-frame">
              <video
                ref={videoRef}
                className="wd-intro-video"
                src={videoTrack}
                controls
                playsInline
                loop
                muted={videoMuted}
                preload="metadata"
              >
                Browser tidak mendukung pemutaran video.
              </video>
              <button type="button" className="wd-intro-sound" onClick={toggleVideoSound}>
                {videoMuted ? '🔇 Nyalakan suara' : '🔊 Bisukan'}
              </button>
            </div>
          </div>
        </section>
      )}

      {paragraphs.length > 0 && (
        <section className="wd-story">
          <div className="wd-story-inner">
            <h2 className="wd-section-label">Tulisan</h2>
            {paragraphs.map((paragraph, index) => (
              <p key={index} className="wd-paragraph">
                {paragraph}
              </p>
            ))}
          </div>
        </section>
      )}

      <PortfolioFooter />
    </div>
  );
};

export default JournalArticle;
