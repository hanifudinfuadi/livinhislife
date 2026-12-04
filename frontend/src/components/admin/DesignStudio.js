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

/* Ekstrak elemen teks dari SVG untuk diedit */
const extractTextElements = (svg) => {
  if (!svg) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, 'image/svg+xml');
  const texts = [];
  doc.querySelectorAll('text, tspan').forEach((el, idx) => {
    const text = el.textContent?.trim();
    if (text) {
      texts.push({
        id: `text-${idx}`,
        content: text,
        x: el.getAttribute('x'),
        y: el.getAttribute('y'),
        fontSize: el.getAttribute('font-size') || el.style.fontSize,
        fontFamily: el.getAttribute('font-family') || el.style.fontFamily,
        fill: el.getAttribute('fill') || el.style.fill,
        fontWeight: el.getAttribute('font-weight') || el.style.fontWeight,
        textAnchor: el.getAttribute('text-anchor') || el.style.textAnchor,
        element: el,
      });
    }
  });
  return texts;
};

/* Ekstrak warna dari SVG */
const extractColors = (svg) => {
  if (!svg) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, 'image/svg+xml');
  const colors = new Set();
  doc.querySelectorAll('*').forEach((el) => {
    ['fill', 'stroke', 'stop-color'].forEach((attr) => {
      const val = el.getAttribute(attr) || el.style[attr];
      if (val && val !== 'none' && val !== 'transparent') {
        colors.add(val);
      }
    });
  });
  return Array.from(colors);
};

/* Terapkan perubahan ke SVG */
const applySvgEdits = (originalSvg, edits) => {
  if (!originalSvg) return originalSvg;
  const parser = new DOMParser();
  const doc = parser.parseFromString(originalSvg, 'image/svg+xml');
  
  // Edit teks
  if (edits.texts) {
    doc.querySelectorAll('text, tspan').forEach((el, idx) => {
      const edit = edits.texts[idx];
      if (edit) {
        if (edit.content !== undefined) el.textContent = edit.content;
        if (edit.fontSize) el.setAttribute('font-size', edit.fontSize);
        if (edit.fontFamily) el.setAttribute('font-family', edit.fontFamily);
        if (edit.fill) el.setAttribute('fill', edit.fill);
        if (edit.fontWeight) el.setAttribute('font-weight', edit.fontWeight);
        if (edit.textAnchor) el.setAttribute('text-anchor', edit.textAnchor);
      }
    });
  }
  
  // Edit warna
  if (edits.colorMap) {
    doc.querySelectorAll('*').forEach((el) => {
      ['fill', 'stroke', 'stop-color'].forEach((attr) => {
        const current = el.getAttribute(attr) || el.style[attr];
        if (current && edits.colorMap[current]) {
          el.setAttribute(attr, edits.colorMap[current]);
        }
      });
    });
  }
  
  const serializer = new XMLSerializer();
  return serializer.serializeToString(doc.documentElement);
};

const FONT_OPTIONS = [
  { value: 'system-ui, sans-serif', label: 'System UI' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: '"Times New Roman", serif', label: 'Times New Roman' },
  { value: '"Helvetica Neue", Helvetica, Arial, sans-serif', label: 'Helvetica' },
  { value: '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif', label: 'Segoe UI' },
  { value: '"Roboto", sans-serif', label: 'Roboto' },
  { value: '"Inter", sans-serif', label: 'Inter' },
  { value: '"Poppins", sans-serif', label: 'Poppins' },
  { value: '"Montserrat", sans-serif', label: 'Montserrat' },
  { value: '"Playfair Display", serif', label: 'Playfair Display' },
  { value: '"Merriweather", serif', label: 'Merriweather' },
  { value: '"Lora", serif', label: 'Lora' },
];

const DesignEditor = ({ design, onSave, onClose, originalSvg }) => {
  const [textEdits, setTextEdits] = useState([]);
  const [colorMap, setColorMap] = useState({});
  const [previewSvg, setPreviewSvg] = useState(originalSvg);
  const [activeTab, setActiveTab] = useState('colors'); // 'colors' | 'typography' | 'text'

  useEffect(() => {
    if (design?.svg) {
      const texts = extractTextElements(design.svg);
      const colors = extractColors(design.svg);
      setTextEdits(texts.map(t => ({ ...t })));
      const initialColorMap = {};
      colors.forEach(c => { initialColorMap[c] = c; });
      setColorMap(initialColorMap);
      setPreviewSvg(design.svg);
    }
  }, [design]);

  useEffect(() => {
    if (design?.svg) {
      const updated = applySvgEdits(design.svg, { texts: textEdits, colorMap });
      setPreviewSvg(updated);
    }
  }, [textEdits, colorMap, design]);

  const handleTextChange = (id, field, value) => {
    setTextEdits(prev => prev.map(t => t.id === id ? { ...t, [field]: value } : t));
  };

  const handleColorChange = (originalColor, newColor) => {
    setColorMap(prev => ({ ...prev, [originalColor]: newColor }));
  };

  const handleSave = () => {
    const finalSvg = applySvgEdits(originalSvg, { texts: textEdits, colorMap });
    onSave({ ...design, svg: finalSvg });
  };

  const handleReset = () => {
    if (design?.svg) {
      const texts = extractTextElements(design.svg);
      const colors = extractColors(design.svg);
      setTextEdits(texts.map(t => ({ ...t })));
      const initialColorMap = {};
      colors.forEach(c => { initialColorMap[c] = c; });
      setColorMap(initialColorMap);
    }
  };

  const tabButtons = [
    { id: 'colors', label: '🎨 Warna', count: Object.keys(colorMap).length },
    { id: 'typography', label: '🔤 Tipografi', count: textEdits.length },
    { id: 'text', label: '📝 Teks', count: textEdits.length },
  ];

  return (
    <div className="ds-editor">
      <div className="ds-editor-header">
        <h3>Workspace Editor Desain</h3>
        <div className="ds-editor-tabs">
          {tabButtons.map(tab => (
            <button
              key={tab.id}
              type="button"
              className={`ds-editor-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label} <span className="ds-tab-count">{tab.count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="ds-editor-content">
        <div className="ds-editor-preview">
          <div
            className="ds-design-preview"
            role="img"
            aria-label="Preview desain yang diedit"
            dangerouslySetInnerHTML={{ __html: previewSvg }}
          />
        </div>

        <div className="ds-editor-sidebar">
          {activeTab === 'colors' && (
            <div className="ds-editor-section">
              <h4>Palet Warna</h4>
              <p className="ds-editor-hint">Klik warna untuk mengubahnya. Perubahan langsung terlihat di preview.</p>
              {Object.entries(colorMap).map(([original, current]) => (
                <div key={original} className="ds-color-edit-row">
                  <input
                    type="color"
                    value={current}
                    onChange={(e) => handleColorChange(original, e.target.value)}
                    className="ds-color-picker"
                    title={original}
                  />
                  <span className="ds-color-original" style={{ color: original }}>{original}</span>
                  <span className="ds-color-arrow">→</span>
                  <span className="ds-color-current" style={{ color: current }}>{current}</span>
                </div>
              ))}
              {Object.keys(colorMap).length === 0 && <p className="ds-muted">Tidak ada warna terdeteksi di SVG.</p>}
            </div>
          )}

          {activeTab === 'typography' && (
            <div className="ds-editor-section">
              <h4>Tipografi</h4>
              <p className="ds-editor-hint">Ubah font family dan ukuran untuk semua elemen teks.</p>
              {textEdits.map((text, idx) => (
                <div key={text.id} className="ds-typography-edit-row">
                  <label>
                    <span>Teks {idx + 1}</span>
                    <select
                      value={text.fontFamily || 'system-ui, sans-serif'}
                      onChange={(e) => handleTextChange(text.id, 'fontFamily', e.target.value)}
                      className="ds-font-select"
                    >
                      {FONT_OPTIONS.map(f => (
                        <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Ukuran</span>
                    <input
                      type="number"
                      value={parseInt(text.fontSize) || 16}
                      onChange={(e) => handleTextChange(text.id, 'fontSize', `${e.target.value}px`)}
                      className="ds-font-size-input"
                      min="8"
                      max="120"
                    />
                  </label>
                  <label>
                    <span>Warna</span>
                    <input
                      type="color"
                      value={text.fill || '#000000'}
                      onChange={(e) => handleTextChange(text.id, 'fill', e.target.value)}
                      className="ds-font-color-input"
                    />
                  </label>
                </div>
              ))}
              {textEdits.length === 0 && <p className="ds-muted">Tidak ada elemen teks terdeteksi di SVG.</p>}
            </div>
          )}

          {activeTab === 'text' && (
            <div className="ds-editor-section">
              <h4>Konten Teks</h4>
              <p className="ds-editor-hint">Edit teks langsung. Gunakan Shift+Enter untuk baris baru.</p>
              {textEdits.map((text, idx) => (
                <div key={text.id} className="ds-text-edit-row">
                  <label>
                    <span>Teks {idx + 1}</span>
                    <textarea
                      value={text.content}
                      onChange={(e) => handleTextChange(text.id, 'content', e.target.value)}
                      className="ds-text-content-input"
                      rows={2}
                      placeholder="Masukkan teks..."
                    />
                  </label>
                  <div className="ds-text-align">
                    <label>
                      <input
                        type="radio"
                        name={`align-${text.id}`}
                        value="start"
                        checked={text.textAnchor === 'start' || !text.textAnchor}
                        onChange={(e) => handleTextChange(text.id, 'textAnchor', e.target.value)}
                      />
                      <span>Kiri</span>
                    </label>
                    <label>
                      <input
                        type="radio"
                        name={`align-${text.id}`}
                        value="middle"
                        checked={text.textAnchor === 'middle'}
                        onChange={(e) => handleTextChange(text.id, 'textAnchor', e.target.value)}
                      />
                      <span>Tengah</span>
                    </label>
                    <label>
                      <input
                        type="radio"
                        name={`align-${text.id}`}
                        value="end"
                        checked={text.textAnchor === 'end'}
                        onChange={(e) => handleTextChange(text.id, 'textAnchor', e.target.value)}
                      />
                      <span>Kanan</span>
                    </label>
                  </div>
                </div>
              ))}
              {textEdits.length === 0 && <p className="ds-muted">Tidak ada elemen teks terdeteksi di SVG.</p>}
            </div>
          )}
        </div>
      </div>

      <div className="ds-editor-actions">
        <button type="button" className="ds-btn ds-btn-ghost" onClick={handleReset}>Reset</button>
        <button type="button" className="ds-btn ds-btn-ghost" onClick={onClose}>Tutup</button>
        <button type="button" className="ds-btn ds-btn-primary" onClick={handleSave}>Simpan Perubahan</button>
      </div>
    </div>
  );
};

const DesignCard = ({ design, onEdit, onDownload }) => {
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
      <div className="ds-design-actions">
        {cleaned && (
          <button
            type="button"
            className="ds-btn ds-btn-ghost"
            onClick={onDownload}
          >
            ⬇ Unduh SVG
          </button>
        )}
        {cleaned && (
          <button
            type="button"
            className="ds-btn ds-btn-primary"
            onClick={() => onEdit(design, cleaned)}
          >
            ✏️ Edit di Workspace
          </button>
        )}
      </div>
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

  // Editor state
  const [editingDesign, setEditingDesign] = useState(null);
  const [editingOriginalSvg, setEditingOriginalSvg] = useState('');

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
    setEditingDesign(null);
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

  const handleEditDesign = (design, originalSvg) => {
    setEditingDesign(design);
    setEditingOriginalSvg(originalSvg);
  };

  const handleSaveDesign = (updatedDesign) => {
    // Update the design in messages
    setMessages(prev => prev.map(m => {
      if (m.design && m.design.title === editingDesign?.title) {
        return { ...m, design: updatedDesign };
      }
      return m;
    }));
    setEditingDesign(null);
    setStatus('Desain diperbarui dan disimpan ke riwayat.');
  };

  const handleCloseEditor = () => {
    setEditingDesign(null);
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
            <br />
            <strong>Workspace Editor:</strong> klik "Edit di Workspace" pada hasil desain untuk mengubah warna, font, dan teks langsung.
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

      {editingDesign ? (
        /* Editor Workspace Mode */
        <div className="ds-editor-fullscreen">
          <DesignEditor
            design={editingDesign}
            originalSvg={editingOriginalSvg}
            onSave={handleSaveDesign}
            onClose={handleCloseEditor}
          />
        </div>
      ) : (
        /* Normal Mode */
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
                  {m.design && (
                    <DesignCard
                      design={m.design}
                      onEdit={handleEditDesign}
                      onDownload={() => {
                        const cleaned = sanitizeSvg(m.design.svg);
                        const blob = new Blob([cleaned], { type: 'image/svg+xml' });
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = `${(m.design.title || 'desain-ai').replace(/[^\w-]+/g, '-').toLowerCase()}.svg`;
                        link.click();
                        URL.revokeObjectURL(url);
                      }}
                    />
                  )}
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
      )}
    </section>
  );
};

export default DesignStudio;