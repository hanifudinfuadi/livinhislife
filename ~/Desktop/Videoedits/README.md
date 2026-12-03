# 🎬 VideoEdits - Complete Video Editing System

## 📁 Struktur Folder (Setup Selesai!)

```
~/Desktop/Videoedits/
│
├── raw_footage/                          # Bahan mentah untuk video
│   ├── photos/       # Foto-gambar yang akan digunakan
│   ├── videos/       # Video clips / footage mentah
│   └── audio/        # Musik, efek suara, narasi voiceover
│
├── references/              # Referensi & Gaya Editing
│   ├── style_guide/        # Style guide (warna, font, aesthetic)
│   ├── storyboard_templates/  # Template storyboard untuk reference
│   ├── colors/             # Palet warna referensi
│   └── transitions/         # Efek transisi yang diinginkan
│
└── export/                 # Hasil Production Final
    ├── preview/            # Preview untuk review bersama (collab)
    ├── final_1080p/        # Export 1080p HD
    └── final_2160p/        # Export 4K UHD
```

## 🛠️ Tools Yang Sudah Diinstall ✅

### 1. FFmpeg (Binary) - Video Processing Core
- **Status**: ✅ Installed via Homebrew v9.0.2_1
- **Fungsi**: Rendering video, crop/resize, audio extraction & mixing, format conversion
- **Install Command**: `brew install ffmpeg --verbose`

### 2. Node.js + npm - Build Environment
- **Status**: ✅ Installed v22.23.4 + npm 12.2.2
- **Fungsi**: Eksekusi script setup & Manajemen dependencies Remotion
- **Install Command**: `brew install node@20`

### 3. @remotion/core - Video Rendering Engine
- **Status**: ✅ Installed globally via npm
- **Fungsi**: Create preview video dengan timeline interaktif, automatic caption generation
- **Install Command**: `npm install -g @remotion/core`

### 4. MoviePy + ffmpeg-python (Python) - Script Automation
- **Status**: ✅ Installed v2.1.2
- **Fungsi**: Automatize FFmpeg commands di Python environment, integrasi dengan FFmpeg
- **Install Command**: `python3 -m pip install moviepy ffmpeg-python opencv-python-headless`

## 🚀 Cara Penggunaan

### 1️⃣ PERSIAPAN BAHAN (Raw Footage)

Setelah setup selesai, simpan bahan-bahan video Anda:

```bash
# Simpan foto-video di folder raw_footage
ls ~/Desktop/Videoedits/raw_footage/
# Output akan menampilkan 3 subfolders: photos/, videos/, audio/
```

### 2️⃣ MEMBUAT VIDEO PERTAMA KALI

**Prompt untuk Claude Code/VSCode:**
```
Saya ingin mengedit video, tolong buka folder Videoedits, lihat isi dalam folder raw_footage,
lalu buatkan video sesuai kreativitas kalian. Cek juga reference di folder references/gaya editing.
```

### 3️⃣ COLLAB EDITING STORYBOARD (Review Bersama)

**Untuk interaksi storyboarding:**
```
Buka folder ini untuk kolaborasi edit. Kita review storyboard sebelum production final.
```

### 4️⃣ REVIEW FINAL & REVISI (Santai seperti Ngobrol)

**Untuk revisi akhir:**
```
Review video preview, kasih feedback santai tentang transisi dan teks - 
"transisi kurang smooth dan teks turun perlu dikoreksi sedikit"
```

### 5️⃣ MUSIC SYNCHRONIZATION (Musik Sinkronisasi)

**Untuk beat sync:**
```
Saya mau tambahkan music sync. Setiap scene sinkron dengan beat musik yang ditambahkan.
```

## 📖 Quick Commands

| Action | Command/Route | Location |
|--------|---------------|----------|
| Check FFmpeg | `ffmpeg -version` | Terminal |
| Check Tools | `python3 -c "import moviepy"` | Python terminal |
| Test Video | `node --version` | Node.js shell |
| Setup Auto-run | Script automation | VSCode extension |

## 🎯 Workflow Detail

### Initial Generation Flow
1. Claude Code scans `raw_footage/` for assets
2. Checks `references/style_guide/` for aesthetic guidance
3. Generates preview in `export/preview/` using Remotion
4. Opens VSCode with video timeline & storyboards

### Collaborative Review Loop
```
Initial Generation → Review Feedback → Revised Generation → Further Feedback → Final Polish
```

### Export Quality Levels
- **Preview**: Low quality for quick review
- **Final 1080p**: Standard HD quality (1920x1080)
- **Final 2160p**: Full UHD/4K quality (3840x2160)

## 📝 Files Reference

| File | Purpose | Type |
|------|---------|------|
| `README.md` | Main documentation & quick start guide | Markdown |
| `GUIDE.md` | Detailed installation instructions for tools | Markdown |
| `setup.sh` | Automated setup script (FFmpeg, Node.js, etc) | Bash |
| `.env.vercel.local` | Vercel environment variables config | ENV |
| `videoGenerator.ts` | Frontend integration module | TypeScript |
| `remotion_app.py` | Python backend for video processing | Python |

## 🎨 Visual Style Guide

### Color Palette
- **Primary**: Warm neutrals (#f6f3f1) with deep blacks (#0b0b0c)
- **Accent**: Warm tones for highlights, muted grays
- **Dynamic range**: Archival paper warmth + modern dark mode

### Typography Scale
- **Hero Title**: Bricolage Grotesque (70-84px)
- **Section Headings**: Same family (52-64px)
- **Body Text**: Inter Tight (19px for captions)

## ✅ Verification Checklist

- [x] FFmpeg installed via Homebrew v9.0.2_1
- [x] Node.js v22.23.4 + npm 12.2.2 installed
- [x] @remotion/core installed globally
- [x] MoviePy v2.1.2 & ffmpeg-python installed via Python
