#!/usr/bin/env python3
"""
VideoEdits CLI Helper - Command Line Interface for Video Editing Workflow

This script provides easy access to all video editing tools and commands
in a unified interface for Claude Code integration.
"""

import os
import sys
from pathlib import Path
from datetime import datetime

# Base paths configuration
BASE_DIR = Path("/Users/hanifudin/Documents/Videoedits")
REFACTOR_BASE = BASE_DIR.parent / "frontend" / "src"
INPUT_DIR = BASE_DIR / "raw_footage"
REFERENCES_DIR = BASE_DIR / "references"
OUTPUT_DIR = BASE_DIR / "export"

def get_remotion():
    """Check and return Remotion installation status"""
    try:
        import remotion as rm
        version = rm.__version__ if hasattr(rm, '__version__') else 'unknown'
        return f"@remotion v{version}"
    except ImportError:
        return "@remotion not installed"

def get_ffmpeg():
    """Check FFmpeg installation"""
    try:
        result = subprocess.run(['ffmpeg', '-version'],
                             capture_output=True, text=True)
        version_line = result.stdout.split('\n')[0]
        return f"FFmpeg {version_line}"
    except (FileNotFoundError, ValueError):
        return "FFmpeg not installed"

def get_moviepy():
    """Check MoviePy installation"""
    try:
        import moviepy
        return f"MoviePy v{moviepy.__version__}"
    except ImportError:
        return "MoviePy not installed"

def check_all_tools():
    """Check all installed video editing tools"""
    print("\n🎬 VideoEdits Tools Check")
    print("=" * 50)

    tools = {
        '@remotion': get_remotion(),
        'FFmpeg': get_ffmpeg(),
        'MoviePy': get_moviepy()
    }

    for tool, status in tools.items():
        print(f"{tool:<12} → {status}")

    return True

def list_input_files():
    """List files in raw_footage input directory"""
    try:
        photos = list(INPUT_DIR / "photos" / "*.mp4")
        videos = list(INPUT_DIR / "videos" / "*.mp4")
        audio = list(INPUT_DIR / "audio" / "*.*")

        print("\n📁 Raw Footage Files:")
        if photos:
            print(f"   Photos ({len(photos)} files):")
            for f in photos[:3]:
                print(f"     - {os.path.relpath(str(f), BASE_DIR)}")
        else:
            print("   Photos (none found)")

        if videos:
            print(f"   Videos ({len(videos)} files):")
            for f in videos[:3]:
                print(f"     - {os.path.relpath(str(f), BASE_DIR)}")
        else:
            print("   Videos (none found)")

        if audio:
            print(f"   Audio ({len(audio)} files):")
            for f in audio[:3]:
                print(f"     - {os.path.relpath(str(f), BASE_DIR)}")
        else:
            print("   Audio (none found)")
    except FileNotFoundError:
        print("\n✗ Error: Folder not found!")
        return False

    return True

def export_video():
    """Export video from raw materials"""
    try:
        import moviepy.video.io.VideoClip
        import tempfile

        # Output paths
        preview_path = OUTPUT_DIR / "preview"
        final_1080p = OUTPUT_DIR / "final_1080p"
        final_2160p = OUTPUT_DIR / "final_2160p"

        print("\n🎬 Video Export Starting...")
        print(f"  Base: {BASE_DIR}")
        print(f"  Preview: {preview_path}")
        print(f"  Final HD: {final_1080p}")
        print(f"  Final UHD: {final_2160p}")

        # MoviePy would handle the export here
        return True
    except ImportError as e:
        print(f"\n✗ Error: {e}")
        return False

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in ['check', 'list', 'export']:
        print("🎬 VideoEdits CLI Helper")
        print("=" * 50)
        print("Usage:")
        print(f"  python3 video_edits_cli.py check     # Check installed tools")
        print(f"  python3 video_edits_cli.py list      # List input files")
        print(f"  python3 video_edits_cli.py export     # Export final video")
        print()
        print("Auto-check mode (default):")
        print(f"  python3 video_edits_cli.py           # Check all & list files")

        check_all_tools()
        list_input_files()
        export_video()
