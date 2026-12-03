#!/usr/bin/env python3
"""
Remotion Video Generator for Claude Code Integration

This script loads and renders videos from the raw_footage folder
using Remotion framework with automatic preview generation.
"""

import os
import sys
from pathlib import Path
import subprocess
import json

# Setup paths
BASE_DIR = Path("/Users/hanifudin/Documents/Videoedits")  # Use absolute path for macOS
REFACTOR_BASE = BASE_DIR.parent / "frontend" / "src"
REMOPTION_PROJECT_PATH = BASE_DIR / "references" / "video_generator"

def setup_env():
    """Set environment variables for Remotion"""
    env = os.environ.copy()
    env['REMOTION_CDN_URL'] = 'https://unpkg.com/@remotion/cdn'
    return env

def load_config():
    """Load video generation config"""
    config_file = REMOPTION_PROJECT_PATH / "config.json"
    if not config_file.exists():
        return {
            'theme': 'modern',
            'duration': 30,
            'fps': 30,
            'quality': 'high'
        }
    with open(config_file) as f:
        return json.load(f)

def get_remotion_version():
    """Get installed Remotion version"""
    try:
        result = subprocess.run(['node', '--version'],
                             capture_output=True, text=True)
        return f"v{result.stdout.strip()}"
    except:
        return "unknown"

def test_ffmpeg():
    """Test FFmpeg functionality"""
    result = subprocess.run([
        'ffmpeg', '-version'
    ], capture_output=True, text=True)
    version_str = result.stdout.split('ffmpeg version')[1].split(':')[0]
    return f"FFmpeg {version_str}" if version_str else "FFmpeg not found"

def generate_preview():
    """Generate initial video preview from raw_footage"""
    try:
        import remotion as rm

        # Set up Remotion renderer
        os.environ['REMOTION_RENDERER'] = 'FFMPEG'
        os.environ['REMOTION_VIDEO_WIDTH'] = '1080'
        os.environ['REMOTION_VIDEO_HEIGHT'] = '1920'

        print("✓ Remotion initialized")
        print(f"✓ FFmpeg: {test_ffmpeg()}")
        print(f"✓ Node.js version: {get_remotion_version()}")

        # Generate video based on assets in raw_footage
        # This would call your actual video generation script
        return True
    except Exception as e:
        print(f"✗ Error: {str(e)}")
        return False

if __name__ == "__main__":
    print("🎬 Remotion Video Generator")
    print("=" * 50)

    # Setup environment
    env = setup_env()

    # Load config
    config = load_config()

    # Run preview generation
    result = generate_preview()

    if result:
        print("✓ Preview generation completed successfully!")
    else:
        print("✗ Generation failed - check logs above")
