import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import ImageCropper from './ImageCropper';
import { describeUploadError } from './uploadError';
import { CHUNK_SIZE, uploadImageInParts } from './chunkUpload';
import './PortfolioManager.css';

const API = (typeof window !== 'undefined' ? window.location.origin : '');
const API_BASE = API;

/* Uploaded files are stored with a site-relative path (e.g. /api/media/…).
   Media URLs are normalised to absolute here so they stay valid no matter which
   host serves the frontend (local dev, Vercel proxy, custom domain). */
const absoluteMedia = (url) => {
  if (!url || /^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return `${API}${url.startsWith('/') ? '' : '/'}${url}`;
};
const normalizeMedia = (url) => (url ? absoluteMedia(url) : url);
const categories = [
  { kind: 'documentation', label: 'Dokumentasi' },
  { kind: 'creative', label: 'Tulisan Kreatif' },
  { kind: 'novel', label: 'Novel Resmi' },
];
const fresh = { title: '', category: '', description: '', body: '', images: [], metadata: { autoplay_video: false, autoplay_music: false, cover_type: 'split', cover_ratio: 0, spine_ratio: 0.05, front_cover: '', spine_cover: '', back_cover: '' }, published: false, music_url: '', music_title: '', intro_video: '', font: '' };

const FONTS = [
  { value: '', label: 'Bawaan (Georgia)', family: 'Georgia, Times New Roman, serif' },
  { value: 'lora', label: 'Lora', family: "'Lora', Georgia, Times New Roman, serif" },
  { value: 'plus-jakarta', label: 'Plus Jakarta Sans', family: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { value: 'merriweather', label: 'Merriweather', family: "'Merriweather', Georgia, Times New Roman, serif" },
];

const LIMITS = {
  image: { bytes: 14 * 1024 * 1024, label: 'gambar' },
  video: { bytes: 100 * 1024 * 1024, label: 'video' },
  audio: { bytes: 30 * 1024 * 1024, label: 'audio' },
};
const limitOf = (kind) => LIMITS[kind] || LIMITS.video;

/* Tiga sisi sampul buku 3D. Admin mengunggah tiap sisi sebagai berkas
   tersendiri, jadi tidak ada lagi gambar panorama yang harus dipotong. */
const COVER_SLOTS = [
  { key: 'front_cover', label: 'Sampul depan', hint: 'Sisi depan buku 3D — biasanya rasio ±2:3 (potret).' },
  { key: 'spine_cover', label: 'Punggung buku', hint: 'Sisi kiri/tulang buku — rasio memanjang sempit (±1:10).' },
  { key: 'back_cover', label: 'Sampul belakang', hint: 'Sisi belakang buku — biasanya rasio ±2:3 (potret).' },
];

/* Pesan yang benar-benar terlihat: error jaringan (Failed to fetch) tidak punya
   .message yang informatif, dan file yang bukan gambar perlu ditolak lebih awal. */
const coverUploadError = (error) => {
  const raw = String(error?.message || '').trim();
  if (!raw || /failed to fetch|load failed|networkerror|network request failed/i.test(raw)) {
    return 'Koneksi ke server terputus saat mengunggah. Periksa jaringan lalu coba lagi.';
  }
  return raw;
};

const fileLooksLikeImage = (file) =>
  String(file.type || '').toLowerCase().startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(file.name || '');

/* Tiga slot sampul (depan · punggung · belakang). Tiap slot mengunggah berkas
   sendiri, menampilkan preview lokal sebelum diterapkan, lalu baru dikirim saat
   admin menekan tombol unggah. Galeri mini menunjukkan hasil persis seperti yang
   dipotong buku 3D di showcase. */
const CoverFoldEditor = ({ form, setForm, resolveUrl }) => {
  const [notice, setNotice] = useState('');

  // Draf per slot: berkas yang dipilih beserta preview lokal (object URL).
  const [drafts, setDrafts] = useState({});
  const [busySlot, setBusySlot] = useState('');
  const [progress, setProgress] = useState(0);
  const [errors, setErrors] = useState({});

  // Object URL milik draft perlu dilepas agar memori tidak menumpuk.
  const draftsRef = useRef({});
  draftsRef.current = drafts;
  useEffect(
    () => () => {
      Object.values(draftsRef.current).forEach((draft) => URL.revokeObjectURL(draft.preview));
    },
    []
  );

  const storedUrl = (key) => form.metadata?.[key] || (key === 'front_cover' ? form.images[0] || '' : '');

  const setSlotError = (key, message) =>
    setErrors((current) => ({ ...current, [key]: message }));

  const clearDraft = (key) =>
    setDrafts((current) => {
      const draft = current[key];
      if (draft) URL.revokeObjectURL(draft.preview);
      const next = { ...current };
      delete next[key];
      return next;
    });

  const chooseFile = (key, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setNotice('');
    if (!fileLooksLikeImage(file)) {
      setSlotError(key, 'Berkas bukan gambar. Gunakan JPG, PNG, WEBP, atau GIF.');
      return;
    }
    setSlotError(key, '');
    clearDraft(key);
    setDrafts((current) => ({
      ...current,
      [key]: { file, preview: URL.createObjectURL(file), name: file.name },
    }));
  };

  const applyDraft = async (key) => {
    const draft = drafts[key];
    if (!draft) return;
    setBusySlot(key);
    setProgress(0);
    setSlotError(key, '');
    setNotice('');
    try {
      const uploaded = await uploadImageInParts(API, draft.file, setProgress);
      const url = uploaded?.url || '';
      if (!url) throw new Error('Server tidak mengembalikan alamat gambar. Coba unggah ulang.');
      setForm((current) => ({
        ...current,
        // Showcase memakai images[0] sebagai sampul utama, jadi sampul depan
        // selalu menempati posisi pertama agar daftar dan kartu novel konsisten.
        images:
          key === 'front_cover'
            ? (current.images.length ? [url, ...current.images.slice(1)] : [url])
            : current.images,
        metadata: { ...current.metadata, [key]: url },
      }));
      clearDraft(key);
      setNotice(
        `${COVER_SLOTS.find((slot) => slot.key === key)?.label || 'Sampul'} berhasil diunggah. Klik "Simpan konten" agar buku 3D memakai gambar baru.`
      );
    } catch (uploadError) {
      setSlotError(key, coverUploadError(uploadError));
    } finally {
      setBusySlot('');
      setProgress(0);
    }
  };

  const removeSlot = (key) => {
    clearDraft(key);
    setSlotError(key, '');
    setNotice('');
    setForm((current) => ({
      ...current,
      images:
        key === 'front_cover'
          ? (current.images.length ? ['', ...current.images.slice(1)] : [])
          : current.images,
      metadata: { ...current.metadata, [key]: '' },
    }));
  };

  const renderSlot = ({ key, label, hint }) => {
    const draft = drafts[key];
    const saved = storedUrl(key);
    const src = draft?.preview || (saved ? resolveUrl(saved) : '');
    const busy = busySlot === key;
    const anyBusy = Boolean(busySlot);
    return (
      <figure className={`cover-slot cover-slot-${key}`} key={key} data-slot={key}>
        <div className={`cover-slot-frame${src ? '' : ' is-empty'}`}>
          {src ? (
            <img src={src} alt={`Preview ${label}`} />
          ) : (
            <span className="cover-slot-placeholder">Belum ada gambar</span>
          )}
          {draft && <span className="cover-slot-badge">Pratinjau — belum diterapkan</span>}
        </div>
        <figcaption>
          <strong>{label}</strong>
          <small>{hint}</small>
        </figcaption>
        <div className="cover-slot-actions">
          <label className={`cover-slot-pick${anyBusy ? ' is-disabled' : ''}`}>
            {draft ? 'Pilih gambar lain' : saved ? 'Ganti gambar' : 'Pilih gambar'}
            <input type="file" accept="image/*" disabled={anyBusy} onChange={(event) => chooseFile(key, event)} hidden />
          </label>
          {draft && (
            <>
              <button type="button" className="cover-slot-apply" disabled={anyBusy} onClick={() => applyDraft(key)}>
                {busy ? `Mengunggah… ${progress}%` : 'Gunakan gambar ini'}
              </button>
              <button type="button" className="cover-slot-cancel" disabled={anyBusy} onClick={() => clearDraft(key)}>
                Batal
              </button>
            </>
          )}
          {!draft && saved && (
            <button type="button" className="cover-slot-cancel" disabled={anyBusy} onClick={() => removeSlot(key)}>
              Hapus
            </button>
          )}
        </div>
        {errors[key] && <p role="alert" className="cover-slot-error">{errors[key]}</p>}
      </figure>
    );
  };

  return (
    <section className="cover-fold-editor">
      <p className="cover-editor-heading">Sampul buku 3D — unggah tiga sisi terpisah</p>
      <p className="cover-editor-tip">
        Pilih gambar untuk tiap sisi, periksa pratinjaunya, lalu klik “Gunakan gambar ini”. Buku 3D di showcase memakai
        gambar yang sudah disimpan. Side yang dikosongkan memakai warna kertas atau sampul depan.
      </p>

      <div className="cover-slots">{COVER_SLOTS.map(renderSlot)}</div>

      {notice && <p role="status" className="cover-editor-notice">{notice}</p>}
    </section>
  );
};

const PortfolioManager = ({ channel }) => {
  // Tiap channel punya "kind" tetap agar tab tidak melenceng dari route-nya.
  const [kind, setKind] = useState(
    channel === 'media' ? 'media' : channel === 'novel' ? 'novel' : 'documentation'
  );
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(fresh);
  const [editing, setEditing] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [settings, setSettings] = useState({});
  const [inquiries, setInquiries] = useState([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState([]);
  const [cropper, setCropper] = useState(null);
  const [dragIndex, setDragIndex] = useState(null);
  const fileInput = useRef(null);
  const videoInput = useRef(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const audioInput = useRef(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);

  const resolveUrl = (url) => (!url ? '' : url.startsWith('http') ? url : `${API}${url}`);

  const reloadItems = async (selectedKind = kind) => {
    const response = await fetch(`${API}/api/portfolio/content?kind=${selectedKind}&published_only=false`, { credentials: 'include' });
    if (!response.ok) throw new Error('Tidak dapat memuat konten. Silakan masuk ulang.');
    setItems(await response.json());
  };

  // Admin bisa membuka langsung tautan /admin/contact tanpa lewat menu,
  // jadi pesan perlu dimuat di sisinya sendiri, bukan hanya saat render.
  const reloadInquiries = async () => {
    try {
      const response = await fetch(`${API}/api/portfolio/inquiries`, { credentials: 'include' });
      if (response.status === 401 || response.status === 403) throw new Error('Sesi berakhir. Silakan masuk ulang.');
      if (!response.ok) throw new Error('Gagal memuat pesan.');
      const data = await response.json();
      setInquiries(Array.isArray(data) ? data : []);
    } catch (error) {
      setNotice(error.message || 'Gagal memuat pesan.');
    }
  };

  useEffect(() => {
    if (channel === 'media') {
      setKind('media');
      reloadItems('media').catch((error) => setNotice(error.message));
      return;
    }
    if (channel === 'novel') {
      setKind('novel');
      reloadItems('novel').catch((error) => setNotice(error.message));
      return;
    }
    if (channel === 'works' || channel === 'fragments') {
      reloadItems(kind).catch((error) => setNotice(error.message));
    }
    if (channel === 'hero' || channel === 'story') fetch(`${API}/api/portfolio/settings`).then((r) => r.json()).then(setSettings).catch(() => {});
    if (channel === 'contact') reloadInquiries();
  }, [channel, kind]);

  useEffect(() => () => { queue.forEach((entry) => URL.revokeObjectURL(entry.url)); }, []);

  const deleteInquiry = async (inquiryId) => {
    if (typeof window !== 'undefined' && !window.confirm('Hapus pesan ini?')) return;
    try {
      const response = await fetch(`${API}/api/portfolio/inquiries/${inquiryId}`, { method: 'DELETE', credentials: 'include' });
      if (!response.ok) throw new Error();
      setInquiries((prev) => prev.filter((item) => item.inquiry_id !== inquiryId));
      setNotice('Pesan dihapus.');
    } catch { setNotice('Gagal menghapus pesan.'); }
  };

  const exportInquiriesToExcel = () => {
    if (!inquiries.length) { setNotice('Belum ada pesan untuk diunduh.'); return; }
    const rows = inquiries.map((item, index) => ({
      'No': index + 1,
      'Tipe': item.type === 'novel_order' ? 'Pesanan Novel' : 'Pesan Kontak',
      'Subjek': item.subject || '',
      'Nama': item.name || '',
      'Email': item.email || '',
      'WhatsApp': item.phone || '',
      'Jumlah': item.details?.quantity || '',
      'Alamat': item.details?.address || '',
      'Novel': item.details?.novel || '',
      'Pesan': item.message || '',
      'Tanggal': item.created_at ? new Date(item.created_at).toLocaleString('id-ID') : '',
    }));
    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 5 }, { wch: 14 }, { wch: 28 }, { wch: 20 }, { wch: 28 }, { wch: 16 },
      { wch: 8 }, { wch: 30 }, { wch: 24 }, { wch: 50 }, { wch: 20 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Pesan Pengunjung');
    XLSX.writeFile(workbook, `pesan-pengunjung-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const changeKind = (next) => { setKind(next); setForm(fresh); setEditing(null); setEditingTitle(''); reloadItems(next).catch((error) => setNotice(error.message)); };

  const uploadBlob = async (file) => {
    // Dikirim bertahap: Vercel menolak body > 4.5 MB, jadi gambar dipotong per 3 MB.
    const uploaded = await uploadImageInParts(API_BASE, file);
    return uploaded?.url || '';
  };

  const uploadInParts = async (file, kind, onProgress) => {
    const uploadId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const total = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
    for (let index = 0; index < total; index += 1) {
      const chunk = file.slice(index * CHUNK_SIZE, Math.min(file.size, (index + 1) * CHUNK_SIZE));
      const data = new FormData();
      data.append('upload_id', uploadId);
      data.append('index', String(index));
      data.append('file', chunk, `part-${index}.bin`);
      const response = await fetch(`${API_BASE}/api/portfolio/upload-part`, { method: 'POST', body: data, credentials: 'include' });
      if (!response.ok) throw new Error(await describeUploadError(response));
      if (onProgress) onProgress(Math.round(((index + 1) / total) * 95));
    }
    const response = await fetch(`${API_BASE}/api/portfolio/upload-finish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ upload_id: uploadId, kind, filename: file.name, content_type: file.type }),
    });
    if (!response.ok) throw new Error(await describeUploadError(response));
    const uploaded = await response.json();
    if (onProgress) onProgress(100);
    return uploaded;
  };

  const uploadVideo = async (event) => {
    const file = (event.target.files || [])[0];
    event.target.value = '';
    if (!file) return;
    const limit = limitOf('video');
    if (file.size > limit.bytes) {
      setNotice(`Video lebih dari ${Math.round(limit.bytes / 1048576)} MB. Gunakan URL video (YouTube/Vimeo) atau kecilkan resolusinya.`);
      return;
    }
    setVideoBusy(true);
    setUploadProgress(0);
    setNotice('');
    try {
      const uploaded = await uploadInParts(file, 'video', setUploadProgress);
      setForm((current) => ({ ...current, intro_video: normalizeMedia(uploaded.url) }));
      setNotice('Video cuplikan berhasil diunggah.');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setVideoBusy(false);
      setUploadProgress(null);
    }
  };

  const uploadAudio = async (event) => {
    const file = (event.target.files || [])[0];
    event.target.value = '';
    if (!file) return;
    const limit = limitOf('audio');
    if (file.size > limit.bytes) {
      setNotice(`Lagu lebih dari ${Math.round(limit.bytes / 1048576)} MB. Kecilkan bitrate MP3-nya (mis. 128 kbps).`);
      return;
    }
    setAudioBusy(true);
    setUploadProgress(0);
    setNotice('');
    try {
      const uploaded = await uploadInParts(file, 'audio', setUploadProgress);
      setForm((current) => ({
        ...current,
        music_url: normalizeMedia(uploaded.url),
        music_title:
          current.music_title || String(uploaded.name || '').replace(/\.[^.]+$/, '') || '',
      }));
      setNotice('Lagu pengantar berhasil diunggah.');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setAudioBusy(false);
      setUploadProgress(null);
    }
  };

  /* Sampul depan yang diunggah lewat galeri foto menjadi sampul utama showcase.
     Tiga sisi sampul buku 3D (metadata.front_cover/back_cover/spine_cover) tidak
     disentuh di sini, jadi gambar sampul depan saja tidak menimpa punggung/belakang. */
  const detectCoverMeta = (url) => {
    if (!url) return;
    const image = new Image();
    image.onload = () => {
      const ratio = image.naturalWidth / image.naturalHeight;
      setForm((current) => ({
        ...current,
        metadata: {
          ...current.metadata,
          cover_ratio: Number(ratio.toFixed(4)),
        },
      }));
    };
    image.src = resolveUrl(url);
  };

  const startNextCrop = (remaining) => {
    if (!remaining.length) {
      setCropper(null);
      return;
    }
    setCropper({ src: remaining[0].url, fileName: remaining[0].file.name, index: null, file: remaining[0].file });
  };

  const handleFilesChosen = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    const next = [
      ...queue,
      ...files.map((file, index) => ({
        key: `${file.name}-${file.size}-${Date.now()}-${index}`,
        file,
        url: URL.createObjectURL(file),
      })),
    ];
    setQueue(next);
    if (!cropper) startNextCrop(next);
  };

  const acceptUpload = (url, target) => {
    if (target.index === null || target.index === undefined) {
      setForm((current) => ({ ...current, images: [...current.images, url] }));
      detectCoverMeta(url);
    } else {
      setForm((current) => ({
        ...current,
        images: current.images.map((image, index) => (index === target.index ? url : image)),
      }));
    }
    const rest = queue.slice(1);
    setQueue(rest);
    setNotice(
      target.index === null || target.index === undefined
        ? 'Gambar ditambahkan. Klik "Simpan konten" agar tersimpan.'
        : 'Gambar diganti. Klik "Simpan perubahan" agar tersimpan.'
    );
    startNextCrop(rest);
  };

  const handleCropConfirm = async (croppedFile) => {
    const target = cropper;
    if (!target) return;
    const url = await uploadBlob(croppedFile);
    if (!url) throw new Error('Gambar gagal diunggah.');
    acceptUpload(url, target);
  };

  const handleCropSkip = async () => {
    const target = cropper;
    if (!target) return;
    if (!target.file) {
      setCropper(null);
      return;
    }
    const url = await uploadBlob(target.file);
    if (!url) throw new Error('Gambar gagal diunggah.');
    acceptUpload(url, target);
  };

  const handleCropCancel = () => {
    const rest = queue.slice(1);
    setQueue(rest);
    startNextCrop(rest);
  };

  const recropExisting = async (index) => {
    const url = resolveUrl(form.images[index]);
    if (!url) return;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Gambar gagal dimuat.');
      const objectUrl = URL.createObjectURL(await response.blob());
      setCropper({ src: objectUrl, fileName: `foto-${index + 1}`, index });
    } catch (error) {
      setNotice(error.message);
    }
  };

  const removeImage = (index) => {
    setForm((current) => ({ ...current, images: current.images.filter((_, i) => i !== index) }));
  };

  const moveImage = (from, to) => {
    if (from === to) return;
    setForm((current) => {
      const images = [...current.images];
      const [moved] = images.splice(from, 1);
      images.splice(to, 0, moved);
      return { ...current, images };
    });
  };

  const save = async (event) => {
    event.preventDefault(); setBusy(true); setNotice('');
    try {
      const response = await fetch(`${API}/api/portfolio/content${editing ? `/${editing}` : `?kind=${kind}`}`, {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error('Konten gagal disimpan.');
      setForm(fresh); setEditing(null); setEditingTitle(''); setNotice('Konten berhasil disimpan.'); await reloadItems();
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  };

  const edit = (item) => {
    setEditing(item.content_id);
    setEditingTitle(item.title || '');
    setForm({ title: item.title, category: item.category, description: item.description || '', body: item.body || '', images: item.images || [], metadata: { autoplay_video: item.metadata?.autoplay_video ?? false, autoplay_music: item.metadata?.autoplay_music ?? false, cover_type: item.metadata?.cover_type || 'split', cover_ratio: Number(item.metadata?.cover_ratio || 0), spine_ratio: Number(item.metadata?.spine_ratio || 0.05), front_cover: item.metadata?.front_cover || '', spine_cover: item.metadata?.spine_cover || '', back_cover: item.metadata?.back_cover || '', author: item.metadata?.author || '', tagline: item.metadata?.tagline || '', badge: item.metadata?.badge || '', price: item.metadata?.price || '', pages: item.metadata?.pages || '', isbn: item.metadata?.isbn || '', publisher: item.metadata?.publisher || '', order_url: item.metadata?.order_url || '' }, published: item.published, music_url: item.music_url || '', music_title: item.music_title || '', intro_video: item.intro_video || '', font: item.font || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => { setEditing(null); setEditingTitle(''); setForm(fresh); setNotice(''); };

  const remove = async (item) => {
    if (!window.confirm(`Hapus “${item.title}”?`)) return;
    const response = await fetch(`${API}/api/portfolio/content/${item.content_id}`, { method: 'DELETE', credentials: 'include' });
    if (response.ok) { setNotice('Konten dihapus.'); await reloadItems(); } else setNotice('Konten gagal dihapus.');
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    const response = await fetch(`${API}/api/portfolio/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(settings) });
    setNotice(response.ok ? 'Konten halaman berhasil diperbarui.' : 'Konten halaman gagal disimpan.');
  };

  if (channel === 'hero' || channel === 'story') return <section className="portfolio-manager"><h2>{channel === 'hero' ? 'Pengaturan hero' : 'Cerita & narasi'}</h2><p>Perubahan tersimpan ke database dan dapat ditampilkan pada halaman portfolio.</p><form onSubmit={saveSettings} className="portfolio-form">
    {channel === 'hero' ? <><label>Judul utama<input value={settings.hero_title || ''} onChange={(e) => setSettings({ ...settings, hero_title: e.target.value })} /></label><label>Teks pengantar<textarea rows="4" value={settings.hero_subtitle || ''} onChange={(e) => setSettings({ ...settings, hero_subtitle: e.target.value })} /></label></> : <><label>Tentang saya<textarea rows="5" value={settings.about_text || ''} onChange={(e) => setSettings({ ...settings, about_text: e.target.value })} /></label><label>Email connect<input type="email" value={settings.contact_email || ''} onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })} /></label></>}
    <button className="admin-card-btn admin-card-btn-active">Simpan perubahan</button>{notice && <p>{notice}</p>}</form></section>;

  if (channel === 'contact') return <section className="portfolio-manager"><div className="portfolio-inquiries-head"><div><h2>Pesan pengunjung</h2><p>{inquiries.length} pesan masuk · diskusi cerita dari form kontak showcase</p></div><div className="portfolio-inquiries-actions"><button type="button" className="portfolio-upload-btn" onClick={reloadInquiries}>Muat ulang</button><button type="button" className="admin-card-btn admin-card-btn-active" onClick={exportInquiriesToExcel} disabled={!inquiries.length}>⬇ Unduh Excel</button></div></div><div className="portfolio-item-list">{inquiries.map((item) => <article className="portfolio-inquiry" key={item.inquiry_id}><div className="portfolio-inquiry-row"><strong>{item.type === 'novel_order' ? '🛒 Pesanan Novel · ' : ''}{item.name} · {item.email}{item.phone ? ` · ${item.phone}` : ''}</strong><button type="button" className="portfolio-inquiry-delete" onClick={() => deleteInquiry(item.inquiry_id)}>Hapus</button></div>{item.subject && <p><em>{item.subject}</em></p>}{item.details?.quantity && <p>Jumlah: {item.details.quantity}{item.details?.address ? ` · Alamat: ${item.details.address}` : ''}</p>}<p>{item.message}</p><small>{new Date(item.created_at).toLocaleString('id-ID')}</small></article>)}{!inquiries.length && <p>Belum ada pesan.</p>}</div>{notice && <p role="status">{notice}</p>}</section>;

  const mediaMode = channel === 'media';
  const availableCategories = channel === 'novel' ? categories.filter((entry) => entry.kind === 'novel') : categories;
  const pendingCount = queue.length;

  return <section className="portfolio-manager">
    <h2>{mediaMode ? 'Pustaka media' : channel === 'novel' ? 'Koleksi novel resmi' : 'Fragments & dokumentasi portfolio'}</h2>
    <p>Tambahkan setiap novel yang akan diterbitkan. Gambar pertama menjadi sampul pada showcase publik; gunakan status draf hingga novel siap ditampilkan.</p>
    {!mediaMode && <div className="portfolio-category-tabs">{availableCategories.map((entry) => <button key={entry.kind} className={kind === entry.kind ? 'active' : ''} onClick={() => changeKind(entry.kind)}>{entry.label}</button>)}</div>}

    {editing && (
      <div className="portfolio-editing-banner" role="status">
        <span>Sedang menyunting: <strong>{editingTitle || 'tanpa judul'}</strong></span>
        <button type="button" onClick={cancelEdit}>Batal edit</button>
      </div>
    )}

    <form className="portfolio-form" onSubmit={save}>
      <label>Judul<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label>{mediaMode ? 'Nama koleksi' : 'Genre'}<input required value={form.category} placeholder="Fiksi religi, fiksi kontemporer…" onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
      <label>Jenis font (opsional)
        <select value={form.font || ''} onChange={(e) => setForm({ ...form, font: e.target.value })}>
          <option value="">Bawaan (Georgia)</option>
          {FONTS.map((entry) => (
            <option key={entry.value} value={entry.value}>{entry.label}</option>
          ))}
        </select>
      </label>
      <label>Deskripsi singkat<textarea rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <label>Sinopsis lengkap<textarea rows="8" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></label>

      <div className="portfolio-upload-row">
        <input ref={fileInput} type="file" accept="image/*" multiple onChange={handleFilesChosen} hidden />
        <button type="button" className="portfolio-upload-btn" onClick={() => fileInput.current?.click()}>
          {pendingCount ? `Pilih sampul lagi (${pendingCount} menunggu)` : 'Unggah sampul novel'}
        </button>
        <span className="portfolio-upload-note">Gambar pertama dipakai sebagai sampul utama. Atur posisi gambar sebelum diunggah.</span>
      </div>

      {!!form.images.length && (
        <>
          <div className="portfolio-photo-list">
            {form.images.map((image, index) => (
              <div
                key={`${image}-${index}`}
                className={`portfolio-photo-item${dragIndex === index ? ' dragging' : ''}`}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragEnd={() => setDragIndex(null)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => { moveImage(dragIndex, index); setDragIndex(null); }}
              >
                <span className="portfolio-photo-order">{index + 1}</span>
                <img src={resolveUrl(image)} alt={`Foto ${index + 1}`} />
                <div className="portfolio-photo-tools">
                  <button type="button" onClick={() => recropExisting(index)}>Atur ulang</button>
                  <button type="button" onClick={() => moveImage(index, index - 1)} disabled={index === 0}>←</button>
                  <button type="button" onClick={() => moveImage(index, index + 1)} disabled={index === form.images.length - 1}>→</button>
                  <button type="button" onClick={() => moveImage(index, 0)} disabled={index === 0}>Jadikan utama</button>
                  <button type="button" className="portfolio-photo-remove" onClick={() => removeImage(index)}>Hapus</button>
                </div>
              </div>
            ))}
          </div>
          <p className="portfolio-photo-tip">Tarik kartu untuk mengubah urutan. Ubah posisi gambar dengan "Atur ulang", lalu simpan konten.</p>
        </>
      )}

      {kind === 'novel' && <CoverFoldEditor form={form} setForm={setForm} resolveUrl={resolveUrl} />}

      {kind === 'novel' && <div className="portfolio-extra-fields"><label>Nama penulis<input value={form.metadata.author || ''} onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, author: e.target.value } })} /></label><label>Tagline<input value={form.metadata.tagline || ''} placeholder="Doa, Jalan, dan Rumah untuk Jiwa yang Pulang" onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, tagline: e.target.value } })} /></label><label>Label status<input value={form.metadata.badge || ''} placeholder="Novel perdana - pre-order" onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, badge: e.target.value } })} /></label><label>Harga<input value={form.metadata.price || ''} placeholder="Rp 135.000" onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, price: e.target.value } })} /></label><label>Jumlah halaman<input value={form.metadata.pages || ''} onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, pages: e.target.value } })} /></label><label>ISBN<input value={form.metadata.isbn || ''} onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, isbn: e.target.value } })} /></label><label>Penerbit<input value={form.metadata.publisher || ''} onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, publisher: e.target.value } })} /></label><label>Tautan pemesanan<input value={form.metadata.order_url || ''} onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, order_url: e.target.value } })} /></label></div>}
      <label>Lagu pengantar (opsional)
        <input value={form.music_url || ''} placeholder="Kosongkan untuk memakai lagu bawaan, atau isi URL audio" onChange={(e) => setForm({ ...form, music_url: e.target.value })} />
      </label>
      <label>Judul lagu pengantar (opsional)
        <input value={form.music_title || ''} placeholder="Kosongkan untuk memakai “Dengarkan Hatiku”" onChange={(e) => setForm({ ...form, music_title: e.target.value })} />
      </label>
      <div className="portfolio-upload-row">
        <input ref={audioInput} type="file" accept="audio/mpeg,audio/mp3,audio/ogg,audio/wav,audio/mp4" onChange={uploadAudio} hidden />
        <button type="button" className="portfolio-upload-btn" disabled={audioBusy} onClick={() => audioInput.current?.click()}>
          {audioBusy ? `Mengunggah lagu… ${uploadProgress ?? 0}%` : 'Unggah lagu pengantar'}
        </button>
        {form.music_url && <button type="button" className="portfolio-photo-remove" onClick={() => setForm({ ...form, music_url: '' })}>Hapus lagu</button>}
        <span className="portfolio-upload-note">MP3/OGG/WAV, maksimal 30 MB — diunggah bertahap agar lolos batas server.</span>
      </div>
      <label>Video cuplikan (opsional)
        <input value={form.intro_video || ''} placeholder="/video/teaser-lamaran-16x9.mp4 atau URL video" onChange={(e) => setForm({ ...form, intro_video: e.target.value })} />
      </label>
      <div className="portfolio-upload-row">
        <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/ogg" onChange={uploadVideo} hidden />
        <button type="button" className="portfolio-upload-btn" disabled={videoBusy} onClick={() => videoInput.current?.click()}>
          {videoBusy ? `Mengunggah video… ${uploadProgress ?? 0}%` : 'Unggah video cuplikan'}
        </button>
        {form.intro_video && <button type="button" className="portfolio-photo-remove" onClick={() => setForm({ ...form, intro_video: '' })}>Hapus video</button>}
        <span className="portfolio-upload-note">MP4/WebM, maksimal 100 MB — diunggah bertahap agar lolos batas server.</span>
      </div>
      {form.intro_video && (
        <video className="portfolio-media-preview" src={resolveUrl(form.intro_video)} controls playsInline preload="metadata" />
      )}
      <label className="portfolio-publish"><input type="checkbox" checked={form.metadata.autoplay_video} onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, autoplay_video: e.target.checked } })} /> Putar video cuplikan otomatis saat dibuka (autoplay & loop)</label>
      <label className="portfolio-publish"><input type="checkbox" checked={form.metadata.autoplay_music} onChange={(e) => setForm({ ...form, metadata: { ...form.metadata, autoplay_music: e.target.checked } })} /> Putar lagu pengantar otomatis saat dibuka (autoplay & loop)</label>

      <label className="portfolio-publish"><input type="checkbox" checked={form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} /> Terbitkan di showcase publik</label>
      <div className="portfolio-form-actions"><button className="admin-card-btn admin-card-btn-active" disabled={busy}>{busy ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Simpan konten'}</button>{editing && <button type="button" onClick={cancelEdit}>Batal</button>}</div>{notice && <p role="status">{notice}</p>}
    </form>

    <h3>Daftar novel</h3><div className="portfolio-item-list">{items.map((item) => <article key={item.content_id}><div><strong>{item.title}</strong><span>{item.published ? 'Terbit' : 'Draf'} · {item.category} · {(item.images || []).length} sampul</span></div><div className="portfolio-item-actions"><button onClick={() => edit(item)}>Edit</button><button onClick={() => remove(item)}>Hapus</button></div></article>)}{!items.length && <p>Belum ada novel. Tambahkan novel pertama Anda di formulir di atas.</p>}</div>

    {cropper && (
      <ImageCropper
        src={cropper.src}
        fileName={cropper.fileName}
        title={cropper.index === null || cropper.index === undefined ? 'Atur foto sebelum diunggah' : 'Atur ulang foto'}
        onCancel={handleCropCancel}
        onConfirm={handleCropConfirm}
        onSkip={handleCropSkip}
      />
    )}
  </section>;
};

export default PortfolioManager;
