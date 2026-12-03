# 🎬 VideoEdits - Prompt Guide for Claude Code

## 📖 Cara Menggunakan Script Prompt

Setiap kali mau edit video, gunakan prompt berikut sesuai stage editing:

### 1️⃣ Initial Video Creation (Video Pertama)

**Copy & Paste Prompt ini:**
```
Saya ingin mengedit video, tolong buka folder Videoedits, lihat isi dalam folder raw_footage,
lalu buatkan video sesuai kreativitas kalian. Cek juga referensi di folder references/style_guide
dan storyboard_templates.

Folder struktur:
- raw_footage/photos: [path-to-photos]
- raw_footage/videos: [path-to-videos]
- raw_footage/audio: [path-to-audio-files]
- references/colors: [palette-colors]
- references/storyboard: [storyboard-templates]

Output expected:
- Preview video di folder export/preview
- Storyboard review untuk kolaborasi edit
```

### 2️⃣ Collaborative Editing Session (Review Bersama)

**Copy & Paste Prompt ini:**
```
Buka folder ini untuk collaborative editing. Saya mau review storyboard dan berikan feedback 
mengenai:

1. Scene duration appropriateness - berapa durasi tiap scene harus
2. Text placement & timing - dimana teks harus muncul dan kapan
3. Color grading preferences - warna yang ingin saya pakai di setiap scene
4. Transition effects - transisi apakah smooth atau dramatic

Folder struktur:
- Export preview sudah ada [file-name].mp4
- Raw footage materials: [list-materials]
- Reference style guide: references/style_guide/

Kirimkan storyboard untuk review dan buatkan revised version sesuai feedback dari saya.
```

### 3️⃣ Final Review & Revisions (Revisi Santai)

**Copy & Paste Prompt ini:**
```
Review video final, kasih feedback santai seperti ngobrol sama temen:

"Transisi kurang smooth antara scene X dan Y, 
teks turun perlu dikoreksi sedikit di bagian Z,
warna di scene 3 terlalu terang, tolong adjust ke palette yang ada di references/colors."

Folder untuk revisi:
- Current output: export/preview/[filename].mp4
- Raw materials: raw_footage/photos/, videos/, audio/
- References for guidance: references/style_guide/, colors/

Buat revised version dengan feedback ini, lalu kirim preview baru untuk review lagi.
```

### 4️⃣ Music Sync & Beat Synchronization (Musik Sinkronisasi)

**Copy & Paste Prompt ini:**
```
Saya mau tambahkan music sync dan beat synchronization untuk final production:

Lampirkan audio/music file: [link-or-path-to-audio-file]

Kirimkan prompt ini dengan detail:

1. Music/beat breakdown - break down struktur musik, where beats hit
2. Sync requirements - scene X harus sinkron di beat Y, transition Z harus align with chorus
3. Final output requirement - export ke 4K atau 1080p sesuai preference

Folder untuk processing:
- Audio files: raw_footage/audio/[filename].mp3/m4a
- Visual timeline to sync: export/preview/current.mp4
- Style guide for visual rhythm: references/style_guide/

Buatkan beat synchronization dengan music ini, kirim preview untuk approval dulu.
```

## 📖 Quick Reference Commands

| Action | Prompt Type | Expected Response |
|--------|-------------|-------------------|
| Initial video gen | 1️⃣ | Storyboard preview |
| Collaborative review | 2️⃣ | Revised storyboard with notes |
| Final revision | 3️⃣ | Approved version with feedback |
| Music sync | 4️⃣ | Beat-synced final export |

## 🎨 Style Guidelines Reference

- **Visual Aesthetic**: Warm neutrals, deep blacks (#f6f3f1 & #0b0b0c)
- **Typography**: Bricolage Grotesque hero + Inter Tight body text
- **Transitions**: Fade in/out 0.3s with ease-in-out easing curve
- **Color Grading**: Maintain consistency across scenes based on style_guide
