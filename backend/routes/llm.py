"""Klien LLM langsung ke provider (tanpa proxy Emergent).

Kenapa file ini ada: `emergentintegrations.LlmChat` hanya berfungsi bila
diberi key `sk-emergent-...` — key selain itu dikirim apa adanya ke provider
dan model harus ditulis lengkap dengan prefix provider. Alih-alih bergantung
pada satu jenis key, modul ini memilih key apa pun yang tersedia di
environment:

    OPENAI_API_KEY                 -> openai/gpt-4o-mini
    ANTHROPIC_API_KEY              -> anthropic/claude-3-5-sonnet-latest
    GEMINI_API_KEY / GOOGLE_API_KEY  -> gemini/gemini-3.5-flash-lite
    EMERGENT_LLM_KEY               -> tetap didukung lewat LlmChat (proxy)

Variabel opsional:
    AI_MODEL_PROVIDER + AI_MODEL_NAME  -> paksa provider/model tertentu
    AI_FALLBACK_PROVIDERS              -> urutan fallback antar-provider
                                          (mis. "openai,anthropic,gemini")
    OPENAI_MODEL / ANTHROPIC_MODEL / GEMINI_MODEL -> nama model per provider
    GEMINI_MODEL_CHAIN                 -> daftar model Gemini yang dipakai
                                          bergantian bila model utama penuh
                                          (503) atau kena limit (429)
    GEMINI_API_KEY_SUFFIXES            -> akhiran key tambahan untuk rotasi
                                          kunci (mis. "_2,_3" membaca
                                          GEMINI_API_KEY_2 dan GEMINI_API_KEY_3)
    GEMINI_THINKING_LEVEL              -> off|low|medium|high (low default)
    AI_MAX_TOKENS / AI_MODEL_REQUEST_TIMEOUT / AI_TOTAL_TIMEOUT
    AI_RETRY_ATTEMPTS / AI_RETRY_BASE_DELAY -> jumlah & jeda retry per model

Ketahanan (supaya asisten tidak pernah "gagal total" dalam sekali jalan):
1. Rotasi MODEL: satu provider (Gemini) punya banyak model; kalau model
   utama sedang high demand (503), tidak tersedia (404) atau kena limit
   (429), otomatis pindah ke model berikutnya di GEMINI_MODEL_CHAIN.
2. Rotasi KUNCI: GEMINI_API_KEY_2, _3, dst. dicoba bila kunci utama kehabisan
   kuota. Semua kunci diuji dengan format yang benar, jadi key baru seperti
   "AQ.Ab8..." (Google AI Studio) maupun key lama "AIza..." tetap jalan.
3. Circuit breaker: model yang baru gagal di-cooldown sehingga permintaan
   berikutnya langsung memakai model yang sehat. Kuota yang barusan habis
   tidak dicoba ulang sampai batas waktu yang cukup panjang.
4. Retry singkat dengan backoff hanya untuk error yang memang sementara.
5. Model yang balas tapi outputnya kosong (mis. sisa token habis karena
   "thinking") tidak langsung dianggap sukses. Bila provider menolak
   `thinkingConfig`, permintaan diulang tanpa setting tersebut.
6. Bila semua kandidat tetap gagal, pesan error menyebutkan perkiraan waktu
   model pulih (bukan hanya dump JSON mentah), sehingga UI bisa menjelaskan
   apa yang terjadi.

Jika BEBERAPA key dipasang sekaligus, sistem memakai fallback berantai:
openai -> anthropic -> gemini, dan di dalam Gemini berputar antar-model.
"""

import asyncio
import json
import os
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Dict, List, Optional

try:
    import litellm
except ImportError:  # litellm tidak terpasang
    litellm = None


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return default


def _max_output_tokens() -> int:
    return _int_env("AI_MAX_TOKENS", 65536)


class LLMNotConfigured(Exception):
    """Tidak ada key/model yang bisa dipakai."""


class LLMError(Exception):
    """Provider menolak atau gagal merespons."""


@dataclass
class ModelConfig:
    provider: str
    model: str
    api_key: str
    api_base: Optional[str] = None
    # Penanda kunci alternatif (GEMINI_API_KEY_2, ...) supaya cooldown kuota
    # dihitung per kunci, bukan menghukum semua kunci sekaligus.
    key_tag: str = ""

    @property
    def label(self) -> str:
        return f"{self.provider}/{self.model}{self.key_tag}"

    @property
    def cooldown_key(self) -> str:
        return self.label


# Urutan prioritas pencarian key. Yang pertama ditemukan dipakai.
_KEY_SOURCES = (
    ("openai", "OPENAI_API_KEY", "gpt-4o-mini"),
    ("anthropic", "ANTHROPIC_API_KEY", "claude-3-5-sonnet-latest"),
    ("gemini", "GEMINI_API_KEY", "gemini-3.5-flash-lite"),
    ("gemini", "GOOGLE_API_KEY", "gemini-3.5-flash-lite"),
    # Provider OpenAI-compatible lain (Groq, Together, DeepSeek, OpenRouter…)
    ("openai", "LLM_API_KEY", "gpt-4o-mini"),
)

# Nama env untuk model khusus per-provider (opsional, menimpa default).
_MODEL_ENV = {
    "openai": "OPENAI_MODEL",
    "anthropic": "ANTHROPIC_MODEL",
    "gemini": "GEMINI_MODEL",
}

# Model Gemini cadangan. Urutan: paling stabil & hemat kuota lebih dulu.
# -lite lebih jarang kena "high demand" dibanding model flash penuh.
# Model yang sudah dihapus untuk pengguna baru (mis. gemini-2.5-* -> 404)
# tidak dimasukkan; model baru bisa ditambah lewat GEMINI_MODEL_CHAIN.
_DEFAULT_GEMINI_CHAIN = (
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite-preview",
    "gemini-3.8-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash",
    "gemini-flash-latest",
)


def _gemini_model_chain() -> List[str]:
    """Daftar model Gemini: GEMINI_MODEL dulu, lalu GEMINI_MODEL_CHAIN."""
    ordered: List[str] = []
    primary = _env("GEMINI_MODEL")
    if primary:
        ordered.append(primary)
    raw = _env("GEMINI_MODEL_CHAIN")
    extra = raw.split(",") if raw else []
    for name in [*extra, *_DEFAULT_GEMINI_CHAIN]:
        name = (name or "").strip()
        if name and name not in ordered:
            ordered.append(name)
    return ordered


def _fallback_chain() -> List[tuple]:
    """Baca AI_FALLBACK_PROVIDERS (mis. 'openai,anthropic,gemini').

    Kalau tidak di-set, pakai urutan default: openai -> anthropic -> gemini.
    """
    raw = _env("AI_FALLBACK_PROVIDERS")
    if not raw:
        return [("openai", "OPENAI_API_KEY", "gpt-4o-mini"),
                ("anthropic", "ANTHROPIC_API_KEY", "claude-3-5-sonnet-latest"),
                ("gemini", "GEMINI_API_KEY", "gemini-3.5-flash-lite")]
    chain = []
    for name in [p.strip().lower() for p in raw.split(",") if p.strip()]:
        for provider, env_name, default_model in _KEY_SOURCES:
            if provider == name and env_name not in [c[1] for c in chain]:
                chain.append((provider, env_name, default_model))
    return chain or [("openai", "OPENAI_API_KEY", "gpt-4o-mini")]


# ------------------------------------------------------------------------------
# Circuit breaker: model/provider yang baru gagal sementara diistirahatkan.
# Kunci: label "provider/model" -> timestamp kapan boleh dicoba lagi.
# ------------------------------------------------------------------------------
_COOLDOWN: Dict[str, float] = {}
_COOLDOWN_SECONDS = 60.0
_COOLDOWN_MAX = 300.0
_QUOTA_COOLDOWN_DEFAULT = 30 * 60.0
_QUOTA_COOLDOWN_MAX = 6 * 3600.0


def _now() -> float:
    return time.monotonic()


def _in_cooldown(label: str) -> bool:
    until = _COOLDOWN.get(label)
    if until is None:
        return False
    if until <= _now():
        _COOLDOWN.pop(label, None)
        return False
    return True


def _penalize(label: str, error: Optional[Exception] = None, key: Optional[str] = None) -> None:
    """Tandai model sedang tidak sehat; makin sering gagal, makin lama.

    Bila error menyertakan `retryDelay` (kuota harian Gemini, mis.
    "retry in 6h40m"), pakai jeda itu agar model tidur sampai kuotanya pulih.
    `key` adalah `ModelConfig.cooldown_key` (label + penanda kunci) sehingga
    cooldown kunci alternatif tidak menidurkan kunci lain.
    """
    bucket = key or label
    failures = _COOLDOWN.get(f"{bucket}#count", 0) + 1
    _COOLDOWN[f"{bucket}#count"] = failures
    delay = min(_COOLDOWN_SECONDS * (2 ** (failures - 1)), _COOLDOWN_MAX)
    if error is not None:
        raw_delay = _extract_retry_delay(error)
        if raw_delay is not None:
            delay = max(delay, min(raw_delay, _QUOTA_COOLDOWN_MAX))
        elif _is_quota_error(error):
            # Kuota habis tanpa info retry: jangan dicoba ulang tiap request
            # (dulu hanya 60s, sehingga error 429 terus berulang ke UI).
            delay = max(delay, _QUOTA_COOLDOWN_DEFAULT)
    _COOLDOWN[bucket] = _now() + delay
    if error is not None:
        print(f"[llm] {label} di-cooldown {delay:.0f}s: {error}")


def _extract_retry_delay(error: Exception) -> Optional[float]:
    import re

    msg = str(error)
    match = re.search(r"retry in ([0-9]+(?:\.[0-9]+)?)(h|m|s)", msg, re.IGNORECASE)
    if match:
        value = float(match.group(1))
        unit = match.group(2).lower()
        return value * {"h": 3600.0, "m": 60.0, "s": 1.0}[unit]
    # Gemini: "Please retry in 34.52s." (bukan "34.52 s", jadi regex `(h|m|s)`
    # di atas tidak menangkapnya -> dulu model di-cooldown 60s saja lalu 429 lagi).
    match = re.search(r"retry in ([0-9]+(?:\.[0-9]+)?)\s*s\b", msg, re.IGNORECASE)
    if match:
        return float(match.group(1))
    return None


def _reward(label: str, key: Optional[str] = None) -> None:
    bucket = key or label
    _COOLDOWN.pop(bucket, None)
    _COOLDOWN.pop(f"{bucket}#count", None)


def _is_quota_error(exc: Exception) -> bool:
    """Kuota/kredit habis -> percuma diulang cepat, langsung cari pengganti."""
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    msg = str(exc).lower()
    if code == 429:
        return True
    for token in ("insufficient_quota", "credit_balance", "no credits",
                  "billing", "quota", "exceeded your current quota",
                  "credit balance is too low", "rate limit reached",
                  "resource_exhausted", "per day", "per minute",
                  "tokens per"):
        if token in msg:
            return True
    return False


def _is_bad_request(exc: Exception) -> bool:
    """Payload ditolak (400). Contoh nyata: thinkingConfig tidak didukung model.

    API key tidak valid juga dilaporkan Gemini sebagai 400; itu beda dengan
    payload yang ditolak dan harus dianggap fatal (bukan dicoba ke model lain).
    """
    msg = str(exc).lower()
    if "api key" in msg or "api_key" in msg:
        return False
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code == 400:
        return True
    return "invalid_argument" in msg


def _is_model_missing(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    msg = str(exc).lower()
    return code == 404 or "no longer available" in msg or "not found" in msg


class _HttpStatusError(Exception):
    """Bungkus error HTTP dengan kode status agar bisa dinilai _is_transient."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.code = status


def _expand_config(config: ModelConfig) -> List[ModelConfig]:
    """Perluas satu config menjadi beberapa kandidat (rotasi model Gemini).

    Dipakai endpoint streaming yang menerima satu config: bila model itu
    penuh/limit, endpoint tetap bisa pindah ke model Gemini lain alih-alih
    langsung menampilkan error. Kunci cadangan (GEMINI_API_KEY_2, ...) ikut
    dicoba di belakang supaya kuota habis pada satu kunci tidak menghentikan
    asisten.
    """
    expanded = [config]
    if config.provider == "gemini" and "/" not in config.model:
        keys = [config.api_key]
        for key in _extra_gemini_keys(config.api_key):
            if key not in keys:
                keys.append(key)
        # Trik hemat kuota: setiap kunci punya jatah kuota PER MODEL, jadi
        # model utama kunci #2 dicoba lebih dulu sebelum model cadangan #1.
        # Model yang sudah di-cooldown untuk kunci itu tidak dipakai lagi.
        model_order = [config.model, *_gemini_model_chain()]
        for index, key in enumerate(keys):
            tag = "" if index == 0 else f"#{index + 1}"
            for model in model_order:
                if key == config.api_key and tag == "":
                    candidate = config if model == config.model else ModelConfig(
                        config.provider, model, key, config.api_base, tag
                    )
                else:
                    candidate = ModelConfig(config.provider, model, key, config.api_base, tag)
                if _in_cooldown(candidate.cooldown_key):
                    continue
                if all(c.label != candidate.label for c in expanded):
                    expanded.append(candidate)
        # Kandidat yang sedang cooldown tetap ditaruh paling belakang sebagai
        # percobaan terakhir (mis. model pulih lebih cepat dari perkiraan).
        for index, key in enumerate(keys):
            tag = "" if index == 0 else f"#{index + 1}"
            for model in model_order:
                candidate = ModelConfig(config.provider, model, key, config.api_base, tag)
                if all(c.label != candidate.label for c in expanded):
                    expanded.append(candidate)
    healthy = [c for c in expanded if not _in_cooldown(c.label)]
    resting = [c for c in expanded if _in_cooldown(c.label)]
    return healthy + resting


def _extra_gemini_keys(primary: str) -> List[str]:
    """Kunci Gemini tambahan dari GEMINI_API_KEY_2, _3, ... (opsional)."""
    suffixes = _env("GEMINI_API_KEY_SUFFIXES").split(",") if _env("GEMINI_API_KEY_SUFFIXES") else []
    names = [f"GEMINI_API_KEY{s.strip()}" for s in suffixes if s.strip()]
    # Tanpa konfigurasi eksplisit, tetap baca _2.._5 bila ada (gratis dicoba).
    names += [f"GEMINI_API_KEY_{i}" for i in range(2, 6)]
    keys: List[str] = []
    for name in names:
        key = _env(name)
        if key and key != primary and key not in keys:
            keys.append(key)
    return keys


def _candidates() -> List[ModelConfig]:
    """Semua kandidat model: tiap provider + rotasi model Gemini.

    Kandidat yang sedang cooldown ditaruh paling belakang, bukan dibuang,
    supaya masih ada peluang terakhir kalau kandidat sehat lainnya gagal.
    """
    configs = resolve_all_models()
    expanded: List[ModelConfig] = []
    seen_labels = set()
    for config in configs:
        for candidate in _expand_config(config):
            if candidate.label in seen_labels:
                continue
            seen_labels.add(candidate.label)
            expanded.append(candidate)

    healthy = [c for c in expanded if not _in_cooldown(c.label)]
    resting = [c for c in expanded if _in_cooldown(c.label)]
    return healthy + resting


def resolve_all_models() -> List[ModelConfig]:
    """Kembalikan SEMUA kombinasi provider+key yang tersedia di environment.

    Dipakai untuk fallback berantai: kalau provider pertama gagal,
    coba berikutnya secara otomatis.
    """
    configs: List[ModelConfig] = []
    forced_provider = _env("AI_MODEL_PROVIDER")
    forced_model = _env("AI_MODEL_NAME")
    base_url = _env("LLM_API_BASE") or None

    seen = set()
    # Provider yang dipaksa AI_MODEL_PROVIDER selalu paling depan.
    if forced_provider:
        key_map = {
            "openai": _env("OPENAI_API_KEY") or _env("LLM_API_KEY"),
            "anthropic": _env("ANTHROPIC_API_KEY"),
            "gemini": _env("GEMINI_API_KEY") or _env("GOOGLE_API_KEY"),
        }
        key = key_map.get(forced_provider, "")
        if key and not key.startswith("sk-emergent-"):
            model = (forced_model
                     or _env(_MODEL_ENV.get(forced_provider, ""))
                     or _DEFAULT_MODELS.get(forced_provider, "gpt-4o-mini"))
            configs.append(ModelConfig(forced_provider, model, key, base_url))
            seen.add(forced_provider)

    # Sisanya ikuti urutan fallback chain, hanya yang belum masuk daftar.
    for provider, env_name, default_model in _fallback_chain():
        if provider in seen:
            continue
        key = _env(env_name)
        if key and not key.startswith("sk-emergent-"):
            model = _env(_MODEL_ENV.get(provider, "")) or _DEFAULT_MODELS.get(provider, default_model)
            configs.append(ModelConfig(provider, model, key, base_url))
            seen.add(provider)

    # Pastikan provider dengan key yang ada tapi tidak ada di fallback chain
    # tetap ikut sebagai kandidat terakhir.
    for provider, env_name, default_model in _KEY_SOURCES:
        if provider in seen:
            continue
        key = _env(env_name)
        if key and not key.startswith("sk-emergent-"):
            model = _env(_MODEL_ENV.get(provider, "")) or _DEFAULT_MODELS.get(provider, default_model)
            configs.append(ModelConfig(provider, model, key, base_url))
            seen.add(provider)
    return configs


_DEFAULT_MODELS = {
    "openai": "gpt-4o-mini",
    "anthropic": "claude-3-5-sonnet-latest",
    "gemini": "gemini-3.5-flash-lite",
}


def _env(name: str) -> str:
    return (os.environ.get(name) or "").strip()


def resolve_model() -> ModelConfig:
    """Tentukan provider/model/key yang akan dipakai, atau lempar LLMNotConfigured."""
    forced_provider = _env("AI_MODEL_PROVIDER")
    forced_model = _env("AI_MODEL_NAME")
    base_url = _env("LLM_API_BASE") or None

    if forced_provider:
        key = {
            "openai": _env("OPENAI_API_KEY") or _env("LLM_API_KEY"),
            "anthropic": _env("ANTHROPIC_API_KEY"),
            "gemini": _env("GEMINI_API_KEY") or _env("GOOGLE_API_KEY"),
        }.get(forced_provider) or ""
        if key and not key.startswith("sk-emergent-"):
            # AI_MODEL_PROVIDER harus dihormati walau AI_MODEL_NAME kosong;
            # kalau tidak, provider pertama yang punya key (mis. OpenAI yang
            # kreditnya habis) akan dipilih dan endpoint langsung gagal.
            model = (
                forced_model
                or _env(_MODEL_ENV.get(forced_provider, ""))
                or _DEFAULT_MODELS.get(forced_provider, "gpt-4o-mini")
            )
            return ModelConfig(forced_provider, model, key, base_url)

    for provider, env_name, default_model in _KEY_SOURCES:
        key = _env(env_name)
        if key and not key.startswith("sk-emergent-"):
            # Jangan campur: model default milik provider asalnya, bukan
            # milik AI_MODEL_PROVIDER (dulu bisa jadi "gemini/gpt-4o-mini").
            model = forced_model or _env(_MODEL_ENV.get(provider, "")) or default_model
            return ModelConfig(provider, model, key, base_url)

    emergent = _env("EMERGENT_LLM_KEY")
    if emergent:
        return ModelConfig(
            forced_provider or "openai",
            forced_model or "gpt-4o-mini",
            emergent,
            None,
        )

    raise LLMNotConfigured(
        "Layanan AI belum dikonfigurasi. Set OPENAI_API_KEY (atau "
        "ANTHROPIC_API_KEY / GEMINI_API_KEY) di environment server, lalu restart backend."
    )


def is_configured() -> bool:
    try:
        models = resolve_all_models()
    except LLMNotConfigured:
        return False
    if not models:
        return False
    # litellm mendukung semua provider; tanpa litellm, Gemini tetap bisa via REST.
    if litellm is not None:
        return True
    return any(model.provider == "gemini" for model in models)


def provider_label() -> str:
    try:
        models = _candidates()
        return " -> ".join(m.label for m in models) if models else "unconfigured"
    except LLMNotConfigured:
        return "unconfigured"


def available_models() -> List[str]:
    """Daftar model yang saat ini TIDAK sedang cooldown (untuk audit UI)."""
    try:
        return [m.label for m in _candidates() if not _in_cooldown(m.cooldown_key)]
    except LLMNotConfigured:
        return []


def retry_after_seconds() -> int:
    """Perkiraan waktu (detik) sampai ada model yang pulih lagi.

    Dipakai endpoint agar bisa mengirim header `Retry-After` dan UI dapat
    menampilkan "coba lagi dalam X menit" alih-alih menyuruh pengguna
    menekan tombol berulang kali.
    """
    try:
        candidates = _candidates()
    except LLMNotConfigured:
        return 0
    if any(not _in_cooldown(c.cooldown_key) for c in candidates):
        return 0
    remaining = [
        _COOLDOWN[c.cooldown_key] - _now()
        for c in candidates
        if c.cooldown_key in _COOLDOWN
    ]
    if not remaining:
        return 0
    return max(1, int(min(remaining)))


def health_snapshot() -> Dict[str, str]:
    """Status ringkas: model mana yang sedang cooldown (untuk endpoint audit)."""
    snapshot: Dict[str, str] = {}
    for key, until in list(_COOLDOWN.items()):
        if key.endswith("#count"):
            continue
        remaining = until - _now()
        snapshot[key] = "healthy" if remaining <= 0 else f"cooldown {remaining:.0f}s"
    return snapshot


def _completion_kwargs(config: ModelConfig, messages: List[Dict], stream: bool) -> Dict:
    kwargs: Dict = {
        "model": f"{config.provider}/{config.model}",
        "messages": messages,
        "api_key": config.api_key,
        "stream": stream,
        "max_tokens": _max_output_tokens(),
    }
    if config.api_base:
        kwargs["api_base"] = config.api_base
    # Key berformat Emergent harus lewat proxy Emergent.
    if config.api_key.startswith("sk-emergent-"):
        from emergentintegrations.llm.utils import get_integration_proxy_url

        kwargs["api_base"] = get_integration_proxy_url() + "/llm"
        kwargs["custom_llm_provider"] = "openai"
        kwargs["model"] = config.model
    return kwargs


def _to_gemini_payload(messages: List[Dict]) -> Dict:
    """Konversi pesan gaya OpenAI (system/user/assistant) ke format Gemini REST."""
    system_texts: List[str] = []
    contents: List[Dict] = []
    for message in messages:
        role = (message.get("role") or "user").lower()
        text = message.get("content") or ""
        if not text:
            continue
        if role == "system":
            system_texts.append(text)
        elif role in ("assistant", "model"):
            contents.append({"role": "model", "parts": [{"text": text}]})
        else:
            contents.append({"role": "user", "parts": [{"text": text}]})
    payload: Dict = {
        "contents": contents,
        "generationConfig": {
            "maxOutputTokens": _max_output_tokens(),
            "temperature": 0.7,
        },
    }
    if not contents:
        # Gemini menolak `contents: []` (400). Minimal satu pesan user.
        contents.append({"role": "user", "parts": [{"text": "Lanjutkan."}]})
    if system_texts:
        payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_texts)}]}
    return payload


# Model yang menolak `thinkingConfig` (mis. Gemma melalui endpoint Gemini).
_THINKING_UNSUPPORTED_MODELS: set = set()


def _gemini_generation_config(model: str, messages: List[Dict]) -> Dict:
    """Generation config Gemini + pengaturan "thinking".

    Gemini 2.5+/3.x menghabiskan maxOutputTokens untuk "thinking" lebih dulu.
    Untuk chat/revisi teks, thinking minimalkan saja (thinkingLevel=low) supaya
    respons cepat dan tidak kosong. Set GEMINI_THINKING_LEVEL=off untuk
    mematikan, atau medium/high bila butuh penalaran lebih dalam.

    Bila provider menolak (400 "Thinking level is not supported for this
    model"), model dicatat dan retry berikutnya otomatis tanpa thinkingConfig —
    dulu error 400 ini membuat seluruh percobaan gagal.
    """
    generation = _to_gemini_payload(messages)["generationConfig"]
    level = (_env("GEMINI_THINKING_LEVEL") or "low").lower()
    if level in ("low", "medium", "high") and model not in _THINKING_UNSUPPORTED_MODELS:
        generation["thinkingConfig"] = {"thinkingLevel": level}
    return generation


def _gemini_request_body(model: str, messages: List[Dict]) -> Dict:
    body = _to_gemini_payload(messages)
    body["generationConfig"] = _gemini_generation_config(model, messages)
    return body


def _friendly_provider_error(prefix: str, status: int, detail: str) -> str:
    """Ringkas error provider menjadi satu baris yang berguna bagi pengguna.

    Dulu detail JSON 300 karakter pertama ikut tampil di UI ("Gemini HTTP 429:
    { "error": { "code": 429 ..."), sehingga pengguna hanya melihat potongan
    JSON tanpa tahu harus berbuat apa. Sekarang pesan menyebut penyebabnya.
    """
    import re

    message = ""
    try:
        parsed = json.loads(detail)
        error = parsed.get("error") if isinstance(parsed, dict) else None
        if isinstance(error, dict):
            message = str(error.get("message") or "")
        elif isinstance(parsed, dict):
            message = str(parsed.get("message") or "")
    except (json.JSONDecodeError, TypeError):
        message = detail
    message = " ".join(message.split())

    if status == 429:
        retry = _extract_retry_delay(_HttpStatusError(status, message)) if message else None
        if retry:
            minutes = max(1, round(retry / 60))
            if retry >= 3600:
                hours = retry / 3600
                when = f"{hours:.1f} jam"
            else:
                when = f"{minutes} menit"
            return f"{prefix}: kuota habis, coba lagi sekitar {when} lagi."
        return f"{prefix}: kuota/limit terlampaui (HTTP 429)."
    if status in (401, 403):
        return f"{prefix}: API key ditolak (HTTP {status}). Periksa key di .env."
    if status == 400 and ("api key not valid" in message.lower() or "api_key_invalid" in message.lower()):
        # Gemini melaporkan kunci salah sebagai 400, bukan 401.
        return f"{prefix}: API key tidak valid. Periksa GEMINI_API_KEY di .env."
    if status == 404:
        return f"{prefix}: model tidak tersedia lagi (HTTP 404). Perbarui GEMINI_MODEL/CHAIN."
    if status == 400 and "thinking" in message.lower():
        return f"{prefix}: model tidak mendukung thinkingConfig (HTTP 400)."
    if status == 400:
        return f"{prefix}: permintaan ditolak provider (HTTP 400)."
    if status >= 500:
        return f"{prefix}: server provider sedang sibuk (HTTP {status})."
    if message:
        return f"{prefix} HTTP {status}: {message[:200]}"
    return f"{prefix} HTTP {status}"


def _gemini_rest_generate(config: "ModelConfig", messages: List[Dict], timeout: float) -> str:
    """Panggil Gemini langsung via REST (tanpa litellm).

    Dipakai di serverless (Vercel) di mana litellm tidak dipasang. Hanya butuh
    standard library, jadi bundle fungsi tetap kecil dan cold start cepat.
    """
    try:
        return _gemini_rest_generate_once(config, messages, timeout)
    except _HttpStatusError as exc:
        # Model tanpa dukungan thinkingConfig (mis. Gemma) menolak payload.
        # Coba sekali lagi tanpa thinkingConfig, jangan buang model itu.
        if exc.code == 400 and "thinking" in str(exc).lower():
            _THINKING_UNSUPPORTED_MODELS.add(config.model)
            return _gemini_rest_generate_once(config, messages, timeout)
        raise


def _gemini_rest_generate_once(
    config: "ModelConfig", messages: List[Dict], timeout: float
) -> str:
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{config.model}:generateContent"
    )
    data = json.dumps(_gemini_request_body(config.model, messages)).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json", "x-goog-api-key": config.api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = json.load(response)
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "ignore")[:2000]
        if exc.code == 400 and "thinking" in detail.lower():
            # Tegaskan agar hanya retry khusus thinkingConfig yang dijalankan
            # (408/429 yang kebetulan memuat kata "thinking" tidak ikut).
            message = _friendly_provider_error("Gemini", 400, detail)
            if "thinkingConfig" not in message:
                message += " (thinkingConfig)"
            raise _HttpStatusError(400, message) from exc
        raise _HttpStatusError(
            exc.code, _friendly_provider_error("Gemini", exc.code, detail)
        ) from exc
    except urllib.error.URLError as exc:
        if isinstance(getattr(exc, "reason", None), (TimeoutError, OSError)):
            raise _HttpStatusError(504, f"Gemini timeout setelah {timeout:.0f} detik") from exc
        raise LLMError(f"Gemini tidak dapat dihubungi: {exc.reason}") from exc
    except TimeoutError as exc:
        raise _HttpStatusError(504, f"Gemini timeout setelah {timeout:.0f} detik") from exc

    candidates = payload.get("candidates") or []
    if not candidates:
        feedback = (payload.get("promptFeedback") or {}).get("blockReason")
        raise LLMError(f"Gemini tidak mengembalikan kandidat (blockReason={feedback}).")
    first = candidates[0] or {}
    parts = (first.get("content") or {}).get("parts") or []
    text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
    if not text.strip() and first.get("finishReason") == "MAX_TOKENS":
        # Habis token sebelum sempat menulis (thinking memakan kuota) -> error
        # agar rotasi ke model lain / retry dilakukan, bukan balasan kosong.
        raise _HttpStatusError(503, "Gemini kehabisan token output (MAX_TOKENS).")
    return text


async def _gemini_stream(
    config: "ModelConfig", messages: List[Dict], timeout: float
):
    """Async generator teks dari Gemini via REST SSE (streamGenerateContent).

    Memakai urllib di thread terpisah lalu meneruskan potongan teks ke event
    loop melalui queue, sehingga tetap hanya butuh standard library (aman untuk
    Vercel) namun teks tampil bertahap.
    """

    async def _iterate():
        loop = asyncio.get_running_loop()
        queue: "asyncio.Queue" = asyncio.Queue()
        finished = object()

        def push(item) -> None:
            loop.call_soon_threadsafe(queue.put_nowait, item)

        def worker() -> None:
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"{config.model}:streamGenerateContent?alt=sse"
            )
            data = json.dumps(_gemini_request_body(config.model, messages)).encode("utf-8")
            request = urllib.request.Request(
                url,
                data=data,
                headers={"Content-Type": "application/json", "x-goog-api-key": config.api_key},
                method="POST",
            )
            try:
                with urllib.request.urlopen(request, timeout=timeout) as response:
                    for raw_line in response:
                        line = raw_line.decode("utf-8", "ignore").strip()
                        if not line.startswith("data:"):
                            continue
                        chunk = line[5:].strip()
                        if not chunk or chunk == "[DONE]":
                            continue
                        try:
                            payload = json.loads(chunk)
                        except json.JSONDecodeError:
                            continue
                        for candidate in payload.get("candidates") or []:
                            parts = (candidate.get("content") or {}).get("parts") or []
                            text = "".join(
                                p.get("text", "") for p in parts if isinstance(p, dict)
                            )
                            if text:
                                push(("text", text))
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode("utf-8", "ignore")[:2000]
                push(("error", _HttpStatusError(
                    exc.code, _friendly_provider_error("Gemini", exc.code, detail)
                )))
            except urllib.error.URLError as exc:
                push(("error", LLMError(f"Gemini tidak dapat dihubungi: {exc.reason}")))
            except (TimeoutError, OSError) as exc:
                push(("error", _HttpStatusError(504, f"Gemini timeout: {exc}")))
            finally:
                push(("done", finished))

        threading.Thread(target=worker, daemon=True).start()
        while True:
            kind, value = await queue.get()
            if kind == "done":
                return
            if kind == "error":
                raise value
            yield value

    async for text in _iterate():
        yield text


_TRANSIENT_STATUS_CODES = {429, 500, 502, 503, 504}
_MAX_RETRIES = max(1, _int_env("AI_RETRY_ATTEMPTS", 2))
_RETRY_BASE_DELAY = max(0.0, float(_env("AI_RETRY_BASE_DELAY") or "0.8"))


def _is_transient(exc: Exception) -> bool:
    code = getattr(exc, "code", None)
    if isinstance(code, int):
        return code in _TRANSIENT_STATUS_CODES
    status = getattr(exc, "status_code", None)
    if isinstance(status, int):
        return status in _TRANSIENT_STATUS_CODES
    if isinstance(exc, urllib.error.URLError):
        return True
    msg = str(exc).lower()
    for token in ("429", "500", "502", "503", "504", "unavailable", "overloaded",
                  "rate limit", "timeout", "network", "connection"):
        if token in msg:
            return True
    return False


def _summarize_failure(errors: List[Exception]) -> str:
    """Pesan akhir yang bisa dibaca manusia, bukan tumpukan JSON mentah."""
    if not errors:
        return "Tidak ada model AI yang bisa dicoba."
    # Pesan paling informatif: biasanya yang menyebut kuota / kunci salah.
    last = errors[-1]
    quota = [e for e in errors if _is_quota_error(e)]
    missing = [e for e in errors if _is_model_missing(e)]
    flagged = quota or errors
    reason = min((str(e) for e in flagged), key=len)[:300]
    if quota and len(quota) == len(errors):
        head = "Kuota/limit semua provider AI sedang habis"
    elif len({str(e) for e in errors}) == 1:
        head = "Semua provider AI menolak permintaan"
    else:
        head = "Semua provider AI sedang tidak tersedia"
    if missing:
        head += " (sebagian model sudah tidak tersedia)"
    wait = retry_after_seconds()
    if wait:
        head += f". Perkiraan pulih sekitar {max(1, round(wait / 60))} menit"
    return f"{head}. Error terakhir: {reason}"


async def complete(config: Optional[ModelConfig] = None, messages: Optional[List[Dict]] = None, timeout: float = 120.0) -> str:
    """Kirim percakapan ke model dengan FALLBACK antar-provider.

    Bila `config` tidak diberikan, sistem akan mencoba SEMUA kandidat:
    tiap provider sesuai `AI_FALLBACK_PROVIDERS` (default:
    openai -> anthropic -> gemini) dan setiap model di `GEMINI_MODEL_CHAIN`.
    Kandidat yang sedang cooldown dipakai paling akhir, jadi kalau semua
    sedang bermasalah pun tetap ada percobaan terakhir.

    `timeout` = batas waktu PER MODEL. `AI_TOTAL_TIMEOUT` (default 180s)
    = batas total seluruh percobaan. Tanpa batas total, satu model yang
    menggantung (read timeout) bisa menghabiskan jatah waktu serverless
    sehingga kandidat cadangan tidak pernah dicoba.
    """
    if messages is None:
        messages = []
    # Gemini SELALU lewat REST sendiri (walau litellm terpasang di server lokal).
    # Litellm memakai model default & kredensialnya sendiri, sehingga
    # GEMINI_MODEL_CHAIN/GEMINI_MODEL, rotasi kunci, dan thinkingConfig tidak
    # ikut terpakai.
    candidates: List[ModelConfig] = []
    for candidate in (_expand_config(config) if config is not None else _candidates()):
        if any(c.label == candidate.label for c in candidates):
            continue
        # Tanpa litellm, provider non-Gemini tidak bisa dipanggil.
        if candidate.provider != "gemini" and litellm is None:
            continue
        candidates.append(candidate)
    if config is None and not candidates:
        raise LLMNotConfigured(
            "Tidak ada API key AI yang terkonfigurasi. Set minimal satu dari "
            "OPENAI_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY di .env lalu restart backend."
        )
    if not candidates:
        raise LLMNotConfigured(
            "Tidak ada model AI yang tersedia. Periksa OPENAI_API_KEY / "
            "ANTHROPIC_API_KEY / GEMINI_API_KEY di .env lalu restart backend."
        )
    # Model yang baru kehabisan kuota tidak dicoba ulang (kecuali semuanya
    # sedang cooldown, maka tetap dicoba sebagai jalan terakhir).
    fresh = [c for c in candidates if not _in_cooldown(c.cooldown_key)]
    candidates = fresh or candidates

    deadline = time.monotonic() + _int_env("AI_TOTAL_TIMEOUT", 180)
    last_error: Optional[Exception] = None
    errors: List[Exception] = []
    for candidate in candidates:
        attempt = 0
        while True:
            attempt += 1
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise LLMError(
                    "Semua provider gagal (batas waktu total habis). "
                    f"Error terakhir: {last_error}"
                )
            per_model_timeout = max(5.0, min(timeout, remaining))
            try:
                if candidate.provider == "gemini":
                    content = await asyncio.wait_for(
                        asyncio.to_thread(
                            _gemini_rest_generate, candidate, messages, per_model_timeout
                        ),
                        timeout=per_model_timeout + 5,
                    )
                elif litellm is not None:
                    response = await asyncio.wait_for(
                        litellm.acompletion(
                            **_completion_kwargs(candidate, messages, stream=False),
                            timeout=per_model_timeout,
                        ),
                        timeout=per_model_timeout + 5,
                    )
                    content = response.choices[0].message.content
                else:
                    last_error = LLMError(
                        f"Provider {candidate.provider} butuh litellm yang tidak terpasang."
                    )
                    errors.append(last_error)
                    break
                if content and content.strip():
                    _reward(candidate.label, candidate.cooldown_key)
                    return content
                raise LLMError("Model mengembalikan respons kosong.")
            except LLMNotConfigured:
                raise
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # network / auth / quota / model error
                last_error = exc
                errors.append(exc)
                # litellm yang menandai 429/503, tapi bila provider "OpenAI-
                # compatible" mengembalikan error kuota teks, tetap dilewati.
                # 400 (mis. thinkingConfig tidak didukung) TIDAK dianggap
                # fatal: kandidat berikutnya tetap dicoba.
                hard_fail = _is_quota_error(exc) or _is_model_missing(exc)
                if not hard_fail and not _is_transient(exc):
                    hard_fail = not _is_bad_request(exc)
                if hard_fail:
                    _penalize(candidate.label, exc, candidate.cooldown_key)
                    break
                retriable = attempt < _MAX_RETRIES and _is_transient(exc)
                if retriable and (deadline - time.monotonic()) > _RETRY_BASE_DELAY * 2:
                    delay = _RETRY_BASE_DELAY * (2 ** (attempt - 1))
                    print(f"[llm] {candidate.label} gagal (percobaan {attempt}/{_MAX_RETRIES}): {exc} — coba lagi dalam {delay:.1f} detik...")
                    await asyncio.sleep(delay)
                    continue
                # 429/5xx bukan salah model secara permanen, tapi cooldown tetap
                # dipasang supaya permintaan berikutnya langsung ke model lain.
                # Untuk 429 dipakai info "retry in .." dari provider supaya
                # model tidak dicoba lagi sebelum kuotanya pulih.
                _penalize(candidate.label, exc, candidate.cooldown_key)
                break

    raise LLMError(_summarize_failure(errors))


async def _ensure_agen(factory):
    """Pastikan factory (fungsi/lambda) selalu menghasilkan async generator.

    `factory()` bisa mengembalikan async generator langsung, atau coroutine
    (mis. hasil `asyncio.wait_for(...)`), yang harus di-await dulu.
    """
    result = factory()
    if asyncio.iscoroutine(result):
        result = await result
    return result


async def _await_agen(stream):
    """Bungkus objek stream (mis. hasil litellm) menjadi async generator."""
    async for item in stream:
        yield item


async def _iter_with_deadline(make_agen, deadline: float):
    """Teruskan item dari async generator, tetapi batasi total waktu.

    `asyncio.wait_for` hanya membatasi pembuatan stream. Bila server
    mengirim koneksi lalu diam (kasus "read operation timed out" yang
    menggantung), loop bisa menunggu selamanya. Wrapper ini memaksa
    pembuatan generator DAN setiap potongan tiba sebelum `deadline`.
    """
    agen = await asyncio.wait_for(
        _ensure_agen(make_agen), timeout=max(1.0, deadline - time.monotonic())
    )
    try:
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise _HttpStatusError(504, "Batas waktu model habis (tidak ada respons).")
            try:
                item = await asyncio.wait_for(agen.__anext__(), timeout=remaining)
            except StopAsyncIteration:
                return
            yield item
    finally:
        try:
            await agen.aclose()
        except Exception:
            pass


async def stream_complete(config: Optional[ModelConfig], messages: List[Dict], timeout: float = 120.0):
    """Async generator berisi potongan teks dari model.

    - Gemini selalu lewat REST streaming (tanpa litellm), jadi kompatibel
      dengan Vercel yang tidak memasang litellm dan bebas dari kebocoran
      ClientSession aiohttp milik litellm.
    - Provider lain memakai streaming litellm bila tersedia; bila tidak,
      hasil lengkap dikirim sekaligus.
    - Bila sebuah kandidat gagal SEBELUM mengirim teks, kandidat berikutnya
      dicoba otomatis.
    """
    if config is None:
        candidates = _candidates()
    else:
        candidates = _expand_config(config)

    if not candidates:
        text = await complete(config, messages, timeout=timeout)
        if text:
            yield text
        return

    # Placeholder model yang sudah di-cooldown untuk kunci itu dibuang: kalau
    # kuotanya baru habis 30 menit lalu, mencobanya lagi hanya membuat
    # pengguna menunggu lalu mendapat error 429 yang sama.
    fresh = [c for c in candidates if not _in_cooldown(c.cooldown_key)]
    candidates = fresh or candidates

    last_error: Optional[Exception] = None
    errors: List[Exception] = []
    # Timeout lebih pendek dari batas waktu total agar masih ada ruang untuk
    # kandidat lain bila model pertama menggantung.
    deadline = time.monotonic() + _int_env("AI_TOTAL_TIMEOUT", 180)
    for candidate in candidates:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        per_model_timeout = max(20.0, min(timeout, remaining / 2))
        if candidate.provider == "gemini":
            emitted = False
            model_deadline = time.monotonic() + per_model_timeout
            try:
                async for delta in _iter_with_deadline(
                    lambda: _gemini_stream(candidate, messages, per_model_timeout),
                    model_deadline,
                ):
                    emitted = True
                    yield delta
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                last_error = exc
                errors.append(exc)
                _penalize(candidate.label, exc, candidate.cooldown_key)
                if emitted:
                    # Sebagian teks sudah tampil, jangan diulang dari awal.
                    raise LLMError(str(exc)) from exc
                continue
            if emitted:
                _reward(candidate.label, candidate.cooldown_key)
                return
            last_error = LLMError(f"{candidate.label} mengembalikan respons kosong.")
            errors.append(last_error)
            _penalize(candidate.label, last_error, candidate.cooldown_key)
            continue

        if litellm is None:
            text = await complete(candidate, messages, timeout=per_model_timeout)
            if text:
                yield text
                return
            continue

        emitted = False
        response = None
        model_deadline = time.monotonic() + per_model_timeout
        try:
            response = await asyncio.wait_for(
                litellm.acompletion(
                    **_completion_kwargs(candidate, messages, stream=True),
                    timeout=per_model_timeout,
                ),
                timeout=per_model_timeout,
            )
            async for chunk in _iter_with_deadline(
                lambda: _await_agen(response), model_deadline
            ):
                try:
                    delta = chunk.choices[0].delta.content
                except (AttributeError, IndexError):
                    delta = None
                if delta:
                    emitted = True
                    yield delta
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            last_error = exc
            errors.append(exc)
            if not emitted:
                # Belum ada teks terkirim -> aman pindah ke model berikutnya.
                _penalize(candidate.label, exc, candidate.cooldown_key)
                continue
            raise LLMError(str(exc)) from exc
        finally:
            # Tutup koneksi httpx agar file descriptor tidak menumpuk di server
            # long-running (penyebab "event loop is closed" / FD leak).
            if response is not None:
                try:
                    await response.aclose()
                except Exception:
                    pass
        if emitted:
            _reward(candidate.label, candidate.cooldown_key)
            return
        # Respons kosong: anggap gagal, coba model berikutnya.
        last_error = LLMError(f"{candidate.label} mengembalikan respons kosong.")
        errors.append(last_error)
        _penalize(candidate.label, last_error, candidate.cooldown_key)

    raise LLMError(_summarize_failure(errors))
