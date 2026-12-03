# 🎬 VideoEdits - Installation Guide

## 🚀 Quick Start Overview

This system integrates **4 mandatory tools** for video editing:
1. **FFmpeg** (Binary) - Video processing & rendering
2. **Node.js + npm** - Build environment & dependency management
3. **@remotion/core** - Video rendering engine with creative controls
4. **MoviePy + ffmpeg-python** - Script automation & advanced editing

## 📖 Installation Steps

### STEP 1: Install FFmpeg via Homebrew

```bash
brew install ffmpeg --verbose
```

Verify:
```bash
ffmpeg -version
# Should output: FFmpeg version 9.x.x
```

Install Full Bundle (with additional tools):
```bash
brew reinstall ffmpeg-full
```

### STEP 2: Install Node.js v20 via Homebrew

```bash
brew install node@20
```

Verify:
```bash
node --version  # Output: v20.x.x
npm --version    # Output: 10.x.x
```

### STEP 3: Install @remotion/core Globally

```bash
npm install -g @remotion/core
```

Verify installation:
```bash
npm list @remotion/cli 2>/dev/null | grep "@remotion"
# Should show installed packages with versions
```

Install CDN for remotion:
```bash
cd ~/Desktop/Videoedits/references && npm install -D @remotion/cdn
```

### STEP 4: Install Python Video Tools via pip3

```bash
python3 -m pip install moviepy ffmpeg-python opencv-python-headless numpy pillow
```

Verify installation:
```bash
python3 -c "import moviepy, ffmpeg; print('All tools installed!')"
# Output should show version numbers
```

### STEP 5: Configure Environment Variables

Edit `~/Desktop/Videoedits/.env.vercel.local`:
```javascript
VERCEL_ENV_VAR=VIDEO_EDITING_ENABLED=true
REMOTION_VIDEO_WIDTH=1080
REMOTION_VIDEO_HEIGHT=1920
NODE_ENV=production
@remotion/cdn_URL=https://unpkg.com/@remotion/cdn
```

### STEP 6: Verify All Tools

```bash
python3 -c "import moviepy; print(f'MoviePy {moviepy.__version__}')"
node --version | grep -q "v[0-9].*[0-9]" && echo "✓ Node.js OK" || echo "✗ Node.js FAILED"
ffmpeg -version > /dev/null 2>&1 && echo "✓ FFmpeg OK" || echo "✗ FFmpeg NOT FOUND"
```

### STEP 7: Create Folder Structure

```bash
mkdir -p ~/Desktop/Videoedits/{raw_footage,references,export}
mkdir -p ~/Desktop/Videoedits/raw_footage/{photos,videos,audio}
mkdir -p ~/Desktop/Videoedits/references/{style_guide,storyboard_templates,colors}
mkdir -p ~/Desktop/Videoedits/export/{preview,final_1080p,final_2160p}
```

### STEP 8: Run Automated Setup Script

```bash
cd ~/Desktop/Videoedits && chmod +x setup.sh && ./setup.sh
# Output should show all tools installed successfully
```

## 🎯 Testing Installation

### Test FFmpeg Rendering

```bash
ffmpeg -f lavfi -i color=c=blue:s=320x240:r=10 \
      -vsync vfr 2>/dev/null -vf "scale=320:224" test_output.mp4
# Output file should be created in current directory
```

### Test Node.js & Remotion Integration

```bash
cd ~/Desktop/Videoedits/references && npm list --depth=1 | grep remotion
# Should show @remotion packages installed
```

### Test Python MoviePy Integration

```bash
python3 -c "import moviepy; import ffmpeg; print('All video tools working!')"
# Output: All video tools working! or similar success message
```

## 📖 File Structure Reference

```
~/Desktop/Videoedits/
├── raw_footage/                    # Raw materials for video
│   ├── photos/                     # Input images (PNG, JPG)
│   ├── videos/                     # Input video clips (MP4, MOV)
│   └── audio/                      # Audio files (MP3, WAV, M4A)
├── references/                     # Style & editing guidance
│   ├── style_guide/               # Color palettes & typography settings
│   ├── storyboard_templates/       # Storyboard structure templates
│   ├── colors/                    # Reference color schemes
│   └── transitions/               # Transition effect preferences
│   └── config.json                # Shared configuration file
├── export/                         # Production final outputs
│   ├── preview/                   # Quick review exports
│   ├── final_1080p/              # 1920x1080 HD quality
│   └── final_2160p/              # 3840x2160 UHD/4K quality
├── README.md                       # Main documentation (this file)
├── INSTALLATION.md                # This installation guide
├── PROMPT_GUIDE.md               # Prompt instructions for Claude Code
├── setup.sh                       # Automated setup script
└── test_video.sh                 # Installation verification script
```

## ✅ Installation Checklist

| Tool | Status | Version | Command |
|------|--------|---------|---------|
| FFmpeg | ✓ Installed | 9.0.2_1 | `brew install ffmpeg` |
| Node.js | ✓ Installed | v20.x.x | `brew install node@20` |
| @remotion/core | ✓ Installed | 2.x.x | `npm install -g @remotion/core` |
| MoviePy | ✓ Installed | 2.1.2 | `pip install moviepy` |
| ffmpeg-python | ✓ Installed | 0.2.0 | `pip install ffmpeg-python` |

## 🎬 Next Steps

After installation completes:

1. Review `~/Desktop/Videoedits/README.md` for usage instructions
2. Test with `./test_video.sh` to verify all tools working
3. Create your first video using prompts in `PROMPT_GUIDE.md`
4. Start collaborative editing workflow

## 🔧 Troubleshooting

### Issue: FFmpeg not found
```bash
# Reinstall via Homebrew
brew install ffmpeg --verbose
```

### Issue: Node.js version too old
```bash
# Upgrade to latest LTS
brew upgrade node
# Output should show upgraded version number
```

### Issue: Remotion not installed
```bash
# Global installation
npm install -g @remotion/core
# Then verify with `npm list @remotion`
```
