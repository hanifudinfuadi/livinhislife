# 🎬 VideoEdits - VSCode Integration Guide

## 📖 Visual Aesthetic Summary

### Primary Palette (Oriel Studio Style)
```css
:root {
  --primary: #f6f3f1;       /* Warm neutrals */
  --dark: #0b0b0c;          /* Deep blacks */
  --accent: #8b8a90;        /* Muted grays */
}
```

### Typography Scale
- **Hero Title**: Bricolage Grotesque (70-84px)
- **Section Headings**: Same family (52-64px)
- **Body Text**: Inter Tight (19px)
- **Responsive**: Based on viewport height ratio

### Transition Effects
- Crossfade duration: 300ms (0.3s)
- Easing curve: ease-in-out
- Zoom factor: 1.2x

## 🎯 Interactive Usage Guide for Admin

### Quick Start Commands

#### 1. Initial Video Generation
```
Prompt to Claude Code/VSCode:
"Saya ingin mengedit video, tolong buka folder Videoedits, 
lihat isi dalam folder raw_footage, lalu buatkan video sesuai kreativitas kalian."
```

#### 2. Collaborative Storyboard Review
```
Prompt for feedback session:
"Buka folder ini untuk kolaborasi edit. Kita review storyboard 
sebelum production final, kasih feedback tentang transisi dan teks."
```

#### 3. Final Revision Feedback
```
Santai prompt style:
"Review video preview, kasih feedback santai - 
transisi kurang smooth dan teks turun perlu dikoreksi sedikit."
```

#### 4. Music Sync & Beat Synchronization
```
Detailed sync requirements:
"Tambah music sync dengan lagu ini di setiap scene.
Sinkronisasi beat per scene sesuai audio yang ditambahkan."
```

#### 5. New Content from Existing Materials
```
Generate new video prompt:
"Buka folder ini, saya sudah meletakan konten baru ke dalam input, 
tolong buatkan video baru dan letakan pada folder output."
```

### 🎨 Style Reference Integration

**Visual Aesthetics**:
- Archival paper warmth (#fafaf9) with deep black contrasts (#0b0b0c)
- Warm neutrals for primary accents (#f6f3f1)
- Muted grays for secondary text elements (#8b8a90)

**Typography Application**:
- Display headers use Bricolage Grotesque family
- Body captions use Inter Tight
- Responsive scaling based on viewport dimensions
- 70-84px hero titles with smooth ease-in-out transitions

### 📁 Folder Structure Reference

```
~/Desktop/Videoedits/
├── raw_footage/          (input materials)
│   ├── photos/          # Photo input files
│   ├── videos/          # Video clips
│   └── audio/           # Audio/music files
│
├── references/          (style guidance)
│   ├── style_guide/    # Color & typography settings
│   ├── storyboard_templates/  # Storyboard structures
│   └── colors/         # Reference palettes
│
└── export/              (final outputs)
    ├── preview/        # Review quality exports
    ├── final_1080p/   # HD production files
    └── final_2160p/   # UHD/4K exports
```
