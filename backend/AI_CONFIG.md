# AI Configuration Setup for NOVELIST AI (Asisten Karya Tulis)

## PENTING! Environment Variables Required

Sebelum menggunakan Asisten Karya Tulis, ANDA HARUSDAKKONFIGURASI provider AI berikut:

### Pilihan Provider (PILIH SALAH SATU!)

#### OPSI 1: OPENAI (Recommended - Paling fleksibel)
```bash
OPENAI_API_KEY=sk-your-openai-key
AI_MODEL_PROVIDER=openai
AI_MODEL_NAME=gpt-4o-mini
```

Dapatkan key: https://platform.openai.com/api-keys

#### OPSI 2: ANTHROPIC (Best untuk creative writing)
```bash
ANTHROPIC_API_KEY=sk-ant-your-anthropic-key
AI_MODEL_PROVIDER=anthropic  
AI_MODEL_NAME=claude-3-5-sonnet-latest
```

Dapatkan key: https://console.anthropic.com/api/keys

#### OPSI 3: GOOGLE/GEMINI (Best untuk context panjang)
```bash
GEMINI_API_KEY=your-gemini-api-key
AI_MODEL_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
```

Dapatkan key: https://aistudio.google.com/app/apikey

### Ketahanan: rotasi model, rotasi kunci & batas waktu

```bash
# Model Gemini dipakai bergantian bila model utama penuh (503) / limit (429) / hilang (404)
GEMINI_MODEL_CHAIN=gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3.1-flash-lite-preview,gemini-3.8-flash,gemini-3-flash-preview,gemini-3.5-flash,gemini-flash-latest
# Kunci cadangan (opsional): tiap kunci punya jatah kuota free tier sendiri
GEMINI_API_KEY_2=AQ.Ab8...
# Batas waktu TOTAL per permintaan (detik), bukan per model
AI_TOTAL_TIMEOUT=150
# Retry singkat per model (jeda tumbuh 2x)
AI_RETRY_ATTEMPTS=2
AI_RETRY_BASE_DELAY=0.8
# Thinking Gemini (off|low|medium|high). Model yang menolak dimatikan otomatis.
GEMINI_THINKING_LEVEL=low
```

Catatan penting soal error 429 (`You exceeded your current quota`):

- Gemini free tier memberi kuota **per model per hari** (mis. 20 request/hari
  untuk `gemini-3.x-flash`). Error 429 muncul ketika kuota model itu habis,
  bukan karena seluruh provider mati.
- Sistem kini otomatis pindah ke model lain di `GEMINI_MODEL_CHAIN`, lalu ke
  `GEMINI_API_KEY_2`/`_3` bila ada, lalu ke OpenAI/Anthropic bila kreditnya
  terisi. Model yang kuotanya habis **berhenti dicoba** sampai waktu yang
  disebut provider (mis. "retry in 4h7m") sehingga pesan 429 tidak muncul
  berulang di UI.
- Bila semua model kena 429, endpoint menjawab HTTP 429 dengan header
  `Retry-After`; UI menampilkan "Perkiraan pulih dalam X menit" dan tombol
  **Coba lagi** langsung berfungsi.
- Model yang sudah dihentikan Google untuk pengguna baru (mis. `gemini-2.5-*`)
  dibalas 404 dan tidak dimasukkan ke rantai default.
- Kunci berformat baru (`AQ.Ab8...` dari Google AI Studio) dan lama (`AIza...`)
  sama-sama dikirim lewat header `x-goog-api-key`.

Catatan penting soal `The read operation timed out`:

- Artinya koneksi ke provider jalan, tetapi provider **tidak mengirim respons**
  dalam batas waktu (model "thinking" lambat, prompt sangat panjang, atau
  provider sedang padat). Ini bukan error konfigurasi.
- Bila kebetulan hanya provider itu yang terpasang, dulu sekali timeout
  langsung "Semua provider gagal" karena waktu fungsi habis sebelum kandidat
  cadangan dicoba. Sekarang tiap model punya timeout sendiri dan ada batas
  total, jadi model cadangan & provider lain (
  `AI_FALLBACK_PROVIDERS=gemini,openai,anthropic`) tetap dicoba.
- Di UI, pesan yang gagal menampilkan tombol **Coba lagi**, **Coba sebagai
  penulis draf**, dan bar **Bot** untuk memilih asisten lain tanpa mengetik ulang.

## Langkah Konfigurasi:

1. Copy template file: `cp .env.example .env`
2. Edit dengan API key Anda sendiri
3. Restart backend: `pkill -f "uvicorn" && uvicorn main:app --host 0.0.0.0 --port 8000`
4. Test configuration: `curl http://localhost:8000/api/ai/writing/skills`

## Checklist Implementasi:

✅ Skills directory structure created  
✅ Novelist AI skill guidance file (novelist-ai.md)  
✅ Skill registry loader (__init__.py)  
✅ All 5 writing modes supported  
✅ Frontend UI complete  
✅ Admin menu item added  

## Yang Masih Perlu Konfigurasi:

❌ OPENAI_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY - Set satu!
❌ Backend restart setelah setting variables
❌ Verify dengan test API endpoint
