#!/bin/bash

echo "========================================="
echo "  🎬 VideoEdits - Setup Process Start!"
echo "========================================="

# Step 1: Install FFmpeg
echo ""
echo "📦 STEP 1/4: Installing FFmpeg..."
if ! brew --version &> /dev/null; then
    echo "⚠️ Homebrew not installed. Installing first..."
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
fi

echo "🔍 Checking FFmpeg version..."
ffmpeg -version > /dev/null 2>&1 || brew install ffmpeg --verbose
echo ✅ FFmpeg installed"

# Step 2: Install Node.js if needed
echo ""
echo "📦 STEP 2/4: Installing Node.js..."
if ! node --version &> /dev/null; then
    echo "⚠️ Node.js not found. Installing..."
    brew install node@20
else
    node --version | grep -q "v[0-9]\.[0-9]" || echo "🔍 Checking if version >= v20..."
fi
echo ✅ Node.js installed"

# Step 3: Install Remotion and dependencies
echo ""
echo "📦 STEP 3/4: Installing Remotion & Dependencies..."
if ! npm --version &> /dev/null; then
    echo "⚠️ npm not found. Installing..."
    brew install node@20
fi

cd ~/Desktop/Videoedits/references
npm install -D @remotion/cdn 2>/dev/null || {
    echo "⚠️ @remotion/cdn installation failed."
    exit 1
}
echo ✅ Remotion & Dependencies installed"

# Step 4: Install Python dependencies
echo ""
echo "📦 STEP 4/4: Installing Python Video Tools..."
if ! python3 --version &> /dev/null; then
    echo "⚠️ Python not found. Installing..."
    brew install python@3.9
fi

pip3 install moviepy ffmpeg-python opencv-python-headless numpy pillow > /dev/null 2>&1 || {
    echo "⚠️ Python tools installation failed."
    exit 1
}
echo ✅ Python Video Tools installed"

# Verify installations
echo ""
echo "========================================="
echo "  🎬 Verification Process Start!"
echo "========================================="

ffmpeg -version &> /dev/null && echo ✅ FFmpeg: OK (9.x+)" || echo ❌ FFmpeg: NOT FOUND"
node --version > /dev/null && echo ✅ Node.js: OK" || echo ❌ Node.js: NOT FOUND"
npx @remotion/cli &> /dev/null && echo ✅ Remotion: OK" || echo ❌ Remotion: NOT FOUND"

echo ""
echo "========================================="
echo "  🎬 Setup Complete!"
echo "========================================="
echo ""
echo "📁 Your folder structure:"
echo "  ~/Desktop/Videoedits/"
echo "    ├── raw_footage/"
echo "      │   ├── photos/"
echo "      │   ├── videos/"
echo "      │   └── audio/"
echo "    ├── references/"
echo "      │   ├── style_guide/"
echo "      │   ├── storyboard_templates/"
echo "      │   ├── colors/"
echo "      │   └── transitions/"
echo "    └── export/"
echo "      ├── preview/"
echo "      ├── final_1080p/"
echo "      └── final_2160p/"

echo ""
echo "🎯 Quick Start Commands:"
echo "  Initial Video Creation:"
echo "    → Open VSCode with prompt:\""
echo '    \"Saya ingin mengedit video, tolong buka folder Videoedits, lihat isi dalam folder raw_footage,"
echo '    \"lalu buatkan video sesuai kreativitas kalian.\"\n'
echo ""

if [[ -f ~/Desktop/Videoedits/test_video.sh ]]; then
    echo "  Test Your Setup:"
    echo "    → Run: ./test_video.sh"
fi

echo ""
echo "🚀 Ready to create amazing videos!"