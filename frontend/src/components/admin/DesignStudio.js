import React, { useEffect, useRef, useState } from 'react';
import './DesignStudio.css';

const API_URL = (typeof window !== 'undefined' ? window.location.origin : '');
const SESSION_KEY = 'hanif.design.session';

const KINDS = [
  { id: 'logo', icon: '💠', label: 'Logo' },
  { id: 'poster', icon: '🖼️', label: 'Poster' },
  { id: 'banner', icon: '📐', label: 'Banner' },
  { id: 'social', icon: '📱', label: 'Sosmed' },
  { id: 'identity', icon: '🎨', label: 'Identitas' },
  { id: 'ui', icon: '🧩', label: 'UI' },
  { id: 'mockup', icon: '📦', label: 'Mockup' },
  { id: 'custom', icon: '✨', label: 'Bebas' },
];

const QUICK_BRIEFS = [
  { label: 'Logo minimalist untuk brand kopi', kind: 'logo', brief: 'Buat logo minimalist untuk brand kopi bernama "Seduh". Palet hangat, gaya flat modern, cocok untuk cangkir dan kemasan.' },
  { label: 'Poster promosi acara sastra', kind: 'poster', brief: 'Buat poster promosi acara bedah buku dengan tema "Suara Kecil". Gaya tipografis, kuat secara visual, ada ruang untuk tanggal & lokasi.' },
  { label: 'Banner header website portofolio', kind: 'banner', brief: 'Buat banner header untuk website portofolio penulis. Nuansa tenang, elegan, dan fokus pada nama besar di tengah.' },
  { label: 'Templat feed Instagram edukatif', kind: 'social', brief: 'Buat templat feed Instagram edukatif tentang menulis. Ada judul, nomor bagian, dan ruang gambar.' },
  { label: 'Identitas visual brand lokal', kind: 'identity', brief: 'Buat identitas visual brand lokal: palet warna, font pairing, dan aturan penggunaan logo.' },
];

/* Sanitasi ringan: blok script/eksternal resource di dalam SVG dari model. */
const sanitizeSvg = (svg) => {
  if (!svg) return '';
  let out = String(svg);
  out = out.replace(/<script[\s\S]*?<\/script>/gi, '');
  out = out.replace(/\son\w+\s*=\s*"[^"]*"/gi, '');
  out = out.replace(/\son\w+\s*=\s*'[^']*'/gi, '');
  out = out.replace(/(href|xlink:href)\s*=\s*"(?!#)[^"]*"/gi, '');
  out = out.replace(/(href|xlink:href)\s*=\s*'(?!#)[^']*'/gi, '');
  return out;
};

const DesignCard = ({ design }) => {
  if (!design || (!design.svg && !design.colors?.length && !design.notes?.length)) return null;
  const cleaned = sanitizeSvg(design.svg);
  return (
    <div className="ds-design">
      {cleaned && (
        <div
          className="ds-design-preview"
          role="img"
          aria-label={design.title || 'Hasil desain AI'}
          dangerouslySetInnerHTML={{ __html: cleaned }}
        />
      )}
      {(design.title || design.category) && (
        <div className="ds-design-head">
          <strong>{design.title || 'Desain AI'}</strong>
          {design.category && <span className="ds-tag">{design.category}</span>}
          {design.dimensions && <span className="ds-tag ds-tag-dim">{design.dimensions}</span>}
        </div>
      )}
      {design.colors?.length > 0 && (
        <div className="ds-colors" aria-label="Palet warna">
          {design.colors.map((c, i) => (
            <button
              type="button"
              key={i}
              className="ds-swatch"
              style={{ background: c }}
              title={`${c} — klik untuk salin`}
              onClick={() => navigator.clipboard?.writeText(c)}
            />
          ))}
        </div>
      )}
      {design.fonts?.length > 0 && (
        <div className="ds-fonts">
          {design.fonts.map((f, i) => <span key={i} className="ds-tag">{f}</span>)}
        </div>
      )}
      {design.notes?.length > 0 && (
        <ul className="ds-notes">
          {design.notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
      {cleaned && (
        <button
          type="button"
          className="ds-btn ds-btn-ghost"
          onClick={() => {
            const blob = new Blob([cleaned], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${(design.title || 'desain-ai').replace(/[^\w-]+/g, '-').toLowerCase()}.svg`;
            link.click();
            URL.revokeObjectURL(url);
          }}
        >
          ⬇ Unduh SVG
        </button>
      )}
    </div>
  );
};

  const DesignStudio = () => {
  const [kind, setKind] = useState('logo');
  const [brief, setBrief] = useState('');
  const [style, setStyle] = useState('');
  const [dimensions, setDimensions] = useState('');
  const [messages, setMessages] = useState([]);
  const [sessionId, setSessionId] = useState(() => {
    try { return window.localStorage.getItem(SESSION_KEY) || ''; } catch { return ''; }
  });
  const [title, setTitle] = useState('Desain baru');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const threadRef = useRef(null);
  const textareaRef = useRef(null);

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (!busy && brief.trim()) generate();
    }
  };

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [messages, busy]);

  useEffect(() => {
    if (!sessionId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/ai/design/sessions/${sessionId}`, { credentials: 'include' });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (cancelled) return;
        setTitle(data.title || 'Desain baru');
        if (data.messages?.length) setMessages(data.messages);
      } catch {
        try { window.localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
        setSessionId('');
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId]);

  const adoptSession = (id) => {
    try { window.localStorage.setItem(SESSION_KEY, id); } catch { /* ignore */ }
    setSessionId(id);
  };

  const loadLibrary = async () => {
    try {
      const res = await fetch(`${API_URL}/api/ai/design/sessions`, { credentials: 'include' });
      setSessions(res.ok ? await res.json() : []);
    } catch {
      setSessions([]);
    }
    setShowLibrary((v) => !v);
  };

  const newSession = () => {
    try { window.localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
    setSessionId('');
    setMessages([]);
    setBrief('');
    setTitle('Desain baru');
    setStatus('');
  };

  const openSession = async (id) => {
    setShowLibrary(false);
    if (id === sessionId) return;
    setMessages([]);
    adoptSession(id);
  };

  const deleteSession = async (id) => {
    try {
      await fetch(`${API_URL}/api/ai/design/sessions/${id}`, { method: 'DELETE', credentials: 'include' });
      setSessions((prev) => prev.filter((s) => s.session_id !== id));
      if (id === sessionId) newSession();
    } catch {
      setStatus('Gagal menghapus sesi desain.');
    }
  };

  const generate = async (overrideBrief, overrideKind) => {
    const text = (overrideBrief ?? brief).trim();
    if (!text) {
      setStatus('Tulis brief desain terlebih dahulu.');
      return;
    }
    setStatus('');
    setBusy(true);
    const history = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const res = await fetch(`${API_URL}/api/ai/design/assist`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brief: text,
          kind: overrideKind ?? kind,
          style,
          dimensions,
          history,
          session_id: sessionId || undefined,
        }),
      });
      const raw = await res.text();
      let data = {};
      try { data = raw ? JSON.parse(raw) : {}; } catch { data = { detail: raw }; }
      if (!res.ok) throw new Error(data.detail || 'Asisten desain gagal merespons.');
      if (!sessionId && data.session_id) adoptSession(data.session_id);
      if (data.title) setTitle(data.title);
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: text, kind: overrideKind ?? kind },
        {
          role: 'assistant',
          content: data.reply || '(Tidak ada balasan)',
          design: data.design || {},
          alternatives: data.alternatives || [],
        },
      ]);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  };

  const useAlternative = (alt) => {
    setBrief(alt);
    setStatus('Alternatif dimuat ke kotak brief. Sesuaikan seperlunya lalu Generate.');
  };

  return (
    <section className="design-studio" aria-label="Asisten Desain Digital">
      <header className="ds-head">
        <div>
          <p className="ds-eyebrow">DESIGN AI · SKILL: DIGITAL STUDIO</p>
          <h2>Asisten Desain Digital</h2>
          <p className="ds-sub">
            Buat logo, poster, banner, konten sosial media, identitas merek, elemen UI,
            dan mockup langsung dari brief — lengkap dengan palet, font, dan SVG siap pakai.
          </p>
        </div>
        <div className="ds-head-actions">
          <button type="button" className="ds-btn ds-btn-ghost" onClick={loadLibrary}>
            {showLibrary ? 'Tutup riwayat' : 'Riwayat desain'}
          </button>
          <button type="button" className="ds-btn ds-btn-ghost" onClick={newSession}>+ Desain baru</button>
        </div>
      </header>

      {showLibrary && (
        <div className="ds-library">
          {sessions.length === 0 && <p className="ds-muted">Belum ada desain tersimpan.</p>}
          {sessions.map((item) => (
            <div className="ds-library-item" key={item.session_id}>
              <button type="button" onClick={() => openSession(item.session_id)}>
                <strong>{item.title}</strong>
                <span>{item.preview || 'Kosong'}</span>
              </button>
              <button type="button" className="ds-library-del" onClick={() => deleteSession(item.session_id)} aria-label="Hapus desain">
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="ds-grid">
        {/* Panel brief */}
        <div className="ds-panel ds-brief-panel">
          <div className="ds-panel-head">
            <input
              className="ds-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Judul desain"
            />
          </div>

          <div className="ds-kind-bar" role="group" aria-label="Jenis desain">
            {KINDS.map((k) => (
              <button
                type="button"
                key={k.id}
                className={`ds-kind-btn ${kind === k.id ? 'is-active' : ''}`}
                onClick={() => setKind(k.id)}
                aria-pressed={kind === k.id}
                title={`Jenis: ${k.label}`}
              >
                <span aria-hidden="true">{k.icon}</span>{k.label}
              </button>
            ))}
          </div>

          <textarea
            ref={textareaRef}
            className="ds-textarea"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Tulis brief desain di sini. Contoh: logo untuk kedai kopi bernama Seduh, gaya flat modern, palet hangat, harus terlihat bagus di cangkir dan kemasan…"
            spellCheck="false"
          />

          <div className="ds-meta-row">
            <label>
              <span>Gaya</span>
              <input
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                placeholder="mis. flat, minimalis, retro"
              />
            </label>
            <label>
              <span>Dimensi</span>
              <input
                value={dimensions}
                onChange={(e) => setDimensions(e.target.value)}
                placeholder="mis. 1080x1080"
              />
            </label>
          </div>

          <div className="ds-quick">
            {QUICK_BRIEFS.map((q, i) => (
              <button
                type="button"
                key={i}
                className="ds-quick-btn"
                disabled={busy}
                onClick={() => { setBrief(q.brief); setKind(q.kind); }}
                title="Muat brief contoh ke kotak brief"
              >
                {q.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="ds-btn ds-btn-primary ds-generate"
            disabled={busy || !brief.trim()}
            onClick={() => generate()}
          >
            {busy ? 'Membuat desain…' : <>
              <span style={{fontSize: '1.4em', lineHeight: 1, display: 'inline-block', transform: 'translateY(2px)', marginRight: '6px'}}>🌷</span>
              Generate desain
            </>}
          </button>
        </div>

        {/* Panel hasil */}
        <div className="ds-panel ds-thread-panel">
          <div className="ds-thread" ref={threadRef}>
            {messages.length === 0 && !busy && (
              <div className="ds-empty">
                <p className="ds-muted">Belum ada desain. Pilih jenis desain, tulis brief, lalu klik Generate.</p>
              </div>
            )}
            {messages.map((m, idx) => (
              <article key={idx} className={`ds-msg ${m.role === 'user' ? 'ds-msg-user' : 'ds-msg-ai'}`}>
                <span className="ds-msg-role">{m.role === 'user' ? 'Brief Anda' : 'Design AI'}</span>
                <div className="ds-msg-body">{m.content}</div>
                {m.design && <DesignCard design={m.design} />}
                {m.alternatives?.length > 0 && (
                  <div className="ds-alts">
                    {m.alternatives.map((alt, i) => (
                      <button
                        type="button"
                        key={i}
                        className="ds-alt"
                        onClick={() => useAlternative(alt)}
                      >
                        <span>Alternatif {i + 1}</span>
                        {alt}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
            {busy && (
              <article className="ds-msg ds-msg-ai">
                <span className="ds-msg-role">Design AI</span>
                <div className="ds-typing"><i /><i /><i /></div>
              </article>
            )}
          </div>
          {status && <p className="ds-status" role="status">{status}</p>}
          <p className="ds-hint">Hasil SVG bisa diunduh dan dipakai langsung. Semua desain tersimpan otomatis ke riwayat. ⌘/Ctrl + Enter untuk generate.</p>
        </div>
      </div>
    </section>
  );
};

export default DesignStudio;
