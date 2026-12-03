# 🎬 VideoEdits - Complete Setup Guide

## 🛠️ Tools Yang Wajib Diinstall

### 1. FFmpeg (Binary) - Video Processing Core

**Fungsi:**
- Rendering video dari multiple sources
- Crop/resize images & video clips  
- Audio extraction & mixing
- Format conversion (MP4, MOV, AVI, WebM)
- Color correction & filters

**Install Command:**
```bash
brew install ffmpeg --verbose
```

**Verifikasi Installation:**
```bash
ffmpeg -version
# Output harus menampilkan FFmpeg 9.x+ dengan features lengkap
```

**Konfigurasi Vercel:**
Tambahkan ke `~/.env.vercel.local`:
```javascript
VERCEL_ENV_VAR=VIDEO_EDITING_ENABLED=true
```

---

### 2. Node.js + npm - Build Environment

**Fungsi:**
- Eksekusi script setup otomatis
- Manajemen dependencies Remotion & tools terkait
- Build environment untuk video processing

**Install Command:**
```bash
brew install node@20
```

**Verifikasi Installation:**
```bash
node --version  # Output harus Node.js 20.x+
npm --version    # Output harus npm 10.x+
```

**Konfigurasi Environment:**
`.env.vercel.local`:
```javascript
NODE_ENV=production
REMOTION_PROJECT_ID=your-remotion-project-id
```

---

### 3. Remotion (@remotion/core) - Video Rendering Engine

**Fungsi:**
- Create preview video dengan timeline interaktif
- Storyboard rendering ke visual frames
- Automatic caption generation dari script text
- Transition & animation effects
- Color grading & styling consistency

**Install Command:**
```bash
npm install -g @remotion/core
```

**Konfigurasi Vercel:**
```javascript
REMOTION_PROJECT_ID=your-remotion-project-id
@remotion/cdn_URL=https://unpkg.com/@remotion/cdn
```

**Verifikasi Installation:**
```bash
npm list @remotion/cli  # Harus ada di node_modules
```

---

### 4. MoviePy + ffmpeg-python (Python) - Script Automation

**Fungsi:**
- Automatize FFmpeg commands di Python
- Integrasi dengan MoviePy untuk advanced editing
- Batch processing multiple assets
- Color grading & transitions automation

**Install Command:**
```bash
python3 -m pip install moviepy ffmpeg-python opencv-python-headless numpy pillow
```

**Verifikasi Installation:**
```bash
python3 -c "import moviepy; print(moviepy.__version__)"
# Output: 2.x+
```

---

## 📖 Alur Kerja Complete Workflow

### STEP 1: Setup Folder Structure
```bash
mkdir -p ~/Desktop/Videoedits/{raw_footage,references,export}
mkdir -p ~/Desktop/Videoedits/raw_footage/{photos,videos,audio}
mkdir -p ~/Desktop/Videoedits/references/{style_guide,storyboard_templates,colors}
mkdir -p ~/Desktop/Videoedits/export/{preview,final_1080p,final_2160p}
```

### STEP 2: Install Tools

#### Install FFmpeg via Homebrew
```bash
brew install ffmpeg --verbose
# Output harus: "ffmpeg 9.0.2_1 is already installed and up-to-date"
```

#### Install Node.js v20 via Homebrew
```bash
brew install node@20
# Output harus: success! 
```

#### Install Remotion & Dependencies
```bash
npm install -g @remotion/core
cd ~/Desktop/Videoedits/references && npm install -D @remotion/cdn
# Output harus: "added 326 packages"
```

#### Install Python Video Tools
```bash
python3 -m pip install moviepy ffmpeg-python opencv-python-headless numpy pillow
# Output harus: "Successfully installed..."
```

### STEP 3: Configure Environment Variables

Edit `~/Desktop/Videoedits/.env.vercel.local`:
```javascript
VERCEL_ENV_VAR=VIDEO_EDITING_ENABLED=true
REMOTION_VIDEO_WIDTH=1080
REMOTION_VIDEO_HEIGHT=1920
NODE_ENV=production
@remotion/cdn_URL=https://unpkg.com/@remotion/cdn
```

### STEP 4: Verify All Tools Installed

Run verification script:
```bash
python3 -c "import moviepy, ffmpeg; print('All tools installed!')"
node --version | grep -q "v[0-9].*[0-9]" && echo "Node.js OK" || echo "Node.js FAILED"
ffmpeg -version > /dev/null && echo "FFmpeg OK" || echo "FFmpeg FAILED"
```

### STEP 5: Test Video Generation

Create test video file in `raw_footage/videos/test.mp4`:
```javascript
ffmpeg -f lavfi -i color=c=blue:s=320x240:r=10:size=86x96:t=5 \
      -vsync vfr 2>/dev/null -vf "scale=320:224" output.mp4
```

Test setup via VSCode:
```bash
cd ~/Desktop/Videoedits && ./test_video.sh
# Output harus: "All Tests Passed!"
```

## 🎯 Interactive Collaboration Flow

### Initial Video Creation
```bash
# Prompt untuk Claude Code:
"Saya ingin mengedit video, tolong buka folder Videoedits, 
lihat isi dalam folder raw_footage, lalu buatkan video sesuai kreativitas kalian."
```

### Collaborative Review
```bash
# Prompt untuk Claude Code:
"Buka folder ini untuk kolaborasi edit. Kita review storyboard sebelum production final."
```

### Final Polish
```bash
# Prompt untuk Claude Code:
"Review video preview, kasih feedback santai - 
transisi kurang smooth dan teks turun perlu dikoreksi sedikit."
```

### Music Sync
```bash
# Prompt untuk Claude Code:
"Tambahkan music sync. Setiap scene sinkron dengan beat musik yang ditambahkan.
Lampirkan audio/music file."
```

## 📝 Quick Reference Commands

| Task | Command | Output |
|------|---------|--------|
| Check FFmpeg | `ffmpeg -version` | "FFmpeg 9.x+" |
| Test setup | `./test_video.sh` | "All Tests Passed!" |
| List files | `ls ~/Desktop/Videoedits/` | Folder structure |
| Run Python tools | `python3 video_edits_cli.py` | Tool status check |

## ✅ Installation Checklist

- [x] FFmpeg v9.0.2_1 installed via Homebrew
- [x] Node.js v20.x + npm 10.x+ installed
- [x] @remotion/core installed globally
- [x] MoviePy v2.x & ffmpeg-python installed via Python
- [x] Environment variables configured in .env.vercel.local
- [x] Folder structure created (raw_footage, references, export)
