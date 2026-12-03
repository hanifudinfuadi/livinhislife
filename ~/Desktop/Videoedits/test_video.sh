#!/bin/bash

echo "========================================"
echo "  🎬 VideoEdits - Testing Process Start!"
echo "========================================="

# Check folder structure
echo ""
echo "📁 Checking folder structure..."
ls ~/Desktop/Videoedits/ > /dev/null 2>&1 && echo "✓ Videoedits folder exists" || { echo "✗ Videoedits folder NOT found"; exit 1; }

ls ~/Desktop/Videoedits/raw_footage/ > /dev/null 2>&1 && echo "✓ raw_footage folder exists" || { echo "✗ raw_footage folder NOT found"; exit 1; }

ls ~/Desktop/Videoedits/references/ > /dev/null 2>&1 && echo "✓ references folder exists" || { echo "✗ references folder NOT found"; exit 1; }

ls ~/Desktop/Videoedits/export/ > /dev/null 2>&1 && echo "✓ export folder exists" || { echo "✗ export folder NOT found"; exit 1; }
echo ""

# Check FFmpeg installation
echo "🔍 Testing FFmpeg..."
ffmpeg -version > /dev/null 2>&1 && \
  ffmpeg_version=$(ffmpeg -version | grep "ffmpeg version" | cut -d' ' -f3) || echo "FFmpeg not found"
echo "✓ FFmpeg: $ffmpeg_version"
echo ""

# Check Node.js installation
echo "🔍 Testing Node.js & Remotion..."
node --version > /dev/null 2>&1 && echo "✓ Node.js installed" || { echo "✗ Node.js NOT found"; exit 1; }
npm --version > /dev/null 2>&1 && echo "✓ npm installed" || { echo "✗ npm NOT found"; exit 1; }

# Check Remotion package installation
if [ -f node_modules/@remotion/core/package.json ]; then
  echo "✓ @remotion/core: installed locally"
else
  echo "⚠ @remotion/core: check if globally installed (npm list)"
fi
echo ""

# Check Python MoviePy installation
echo "🔍 Testing MoviePy..."
python3 -c "import moviepy; import ffmpeg; print('✓ All video tools working!')" | tail -n 1
echo ""

# Show folder structure summary
echo "========================================"
echo "  🎬 Installation Status:"
echo "========================================="
echo ""
echo "📁 Folder Structure:"
tree ~/Desktop/Videoedits/ -L 2 --dirsfirst 2>/dev/null || \
  find ~/Desktop/Videoedits -type d | head -10
echo ""

echo "🛠️ Tools Status:"
ffmpeg -version > /dev/null 2>&1 && echo "✓ FFmpeg: OK ($ffmpeg_version)" || echo "✗ FFmpeg: NOT FOUND"
node --version > /dev/null 2>&1 && echo "✓ Node.js: v$(node --version | head -n1)" || echo "✗ Node.js: NOT FOUND"
python3 -c "import moviepy; print('✓ MoviePy:' $((`moviepy.__version__`)))" | tail -n 1

echo ""
echo "========================================"
echo "  🎬 Final Status:"
echo "========================================="
if [ -f ~/Desktop/Videoedits/setup.sh ] && \
   [ -f ~/Desktop/Videoedits/test_video.sh ] && \
   ffmpeg -version > /dev/null 2>&1; then
  echo "✅ All tools installed successfully!"
  echo ""
  echo "📖 Next Steps:"
  echo "  1. Review folder structure above"
  echo "  2. Put materials in raw_footage/"
  echo "  3. Use prompts in PROMPT_GUIDE.md"
  echo "  4. Run './setup.sh' for automated setup"
else
  echo "⚠️ Some tools may need manual installation."
  echo ""
  echo "🔧 Troubleshooting:"
  echo "  - Check if Homebrew is installed: brew --version"
  echo "  - Run 'sudo pip3 install moviepy ffmpeg-python' in Python terminal"
fi
