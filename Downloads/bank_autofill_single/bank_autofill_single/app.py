"""
Bank Document Autofill — single-file Streamlit app.

Primary backend: OpenRouter vision LLM (default: google/gemma-4-31b-it).
No Tesseract / PaddleOCR / cv2 / poppler required. The model reads the
document image (or PDF page rasters) directly. PDFs are rendered to
images locally with pypdfium2 (no system dependencies).

Run:
  pip install -r requirements.txt
  streamlit run app.py

Configuration (env vars or .env file in the same directory):
  OPENROUTER_API_KEY     required
  OPENROUTER_MODEL       optional, default: google/gemma-4-31b-it
                         free tier:    google/gemma-4-31b-it:free
                         alternatives: google/gemma-3-27b-it,
                                       google/gemma-4-26b-a4b-it,
                                       qwen/qwen2.5-vl-72b-instruct
  OPENROUTER_BASE_URL    optional, default: https://openrouter.ai/api/v1
  SAVE_DIR               optional, default: ./confirmed_records
  MAX_PDF_PAGES          optional, default: 4
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import time
from dataclasses import dataclass, field
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

import requests
import streamlit as st
from PIL import Image, ImageOps

# Optional HEIC support (silently no-op if not installed)
try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
except Exception:
    pass


# =============================================================================
# .env loading (no python-dotenv dependency)
# =============================================================================

def _load_dotenv(path: str = ".env") -> None:
    p = Path(path)
    if not p.exists():
        return
    for line in p.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v

_load_dotenv()


# =============================================================================
# Config
# =============================================================================

DEFAULT_MODEL = os.environ.get("OPENROUTER_MODEL", "google/gemma-4-31b-it")
DEFAULT_BASE_URL = os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
SAVE_DIR = Path(os.environ.get("SAVE_DIR", "./confirmed_records"))
SAVE_DIR.mkdir(parents=True, exist_ok=True)
MAX_PDF_PAGES = int(os.environ.get("MAX_PDF_PAGES", "4"))

ACCOUNTS_FILE = SAVE_DIR / "accounts.json"
AUDIT_FILE = SAVE_DIR / "audit.json"

MODEL_OPTIONS = [
    "google/gemma-4-31b-it",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it",
    "google/gemma-3-27b-it",
    "google/gemma-3-27b-it:free",
    "google/gemma-3-12b-it",
    "google/gemma-3-12b-it:free",
    "qwen/qwen2.5-vl-72b-instruct",
    "qwen/qwen2.5-vl-32b-instruct:free",
]

ALLOWED_IMAGE_EXT = {"jpg", "jpeg", "png", "webp", "heic", "heif", "bmp", "tif", "tiff"}
ALLOWED_PDF_EXT = {"pdf"}
ALLOWED_EXT = ALLOWED_IMAGE_EXT | ALLOWED_PDF_EXT
MAX_BYTES = 15 * 1024 * 1024  # 15 MB


# =============================================================================
# Reference data: known Indian banks + IFSC prefix map
# =============================================================================

BANKS: dict[str, list[str]] = {
    "State Bank of India":        ["SBIN"],
    "HDFC Bank":                  ["HDFC"],
    "ICICI Bank":                 ["ICIC"],
    "Axis Bank":                  ["UTIB"],
    "Kotak Mahindra Bank":        ["KKBK"],
    "Punjab National Bank":       ["PUNB"],
    "Bank of Baroda":             ["BARB"],
    "Canara Bank":                ["CNRB"],
    "Union Bank of India":        ["UBIN"],
    "Bank of India":              ["BKID"],
    "Indian Bank":                ["IDIB"],
    "Indian Overseas Bank":       ["IOBA"],
    "Central Bank of India":      ["CBIN"],
    "UCO Bank":                   ["UCBA"],
    "IDBI Bank":                  ["IBKL"],
    "IDFC FIRST Bank":            ["IDFB"],
    "Yes Bank":                   ["YESB"],
    "IndusInd Bank":              ["INDB"],
    "Federal Bank":               ["FDRL"],
    "RBL Bank":                   ["RATN"],
    "South Indian Bank":          ["SIBL"],
    "Karnataka Bank":             ["KARB"],
    "Karur Vysya Bank":           ["KVBL"],
    "City Union Bank":            ["CIUB"],
    "Tamilnad Mercantile Bank":   ["TMBL"],
    "DCB Bank":                   ["DCBL"],
    "Bandhan Bank":               ["BDBL"],
    "AU Small Finance Bank":      ["AUBL"],
    "Equitas Small Finance Bank": ["ESFB"],
    "Ujjivan Small Finance Bank": ["UJVN"],
    "Bank of Maharashtra":        ["MAHB"],
    "Punjab & Sind Bank":         ["PSIB"],
    "Jammu & Kashmir Bank":       ["JAKA"],
    "Standard Chartered Bank":    ["SCBL"],
    "Citibank":                   ["CITI"],
    "HSBC":                       ["HSBC"],
    "DBS Bank India":             ["DBSS"],
}

PREFIX_TO_BANK = {p: name for name, prefixes in BANKS.items() for p in prefixes}
CANONICAL_NAMES = list(BANKS.keys())

ALIASES: dict[str, str] = {
    "sbi": "State Bank of India", "state bank": "State Bank of India",
    "hdfc": "HDFC Bank", "icici": "ICICI Bank", "axis": "Axis Bank",
    "kotak": "Kotak Mahindra Bank", "pnb": "Punjab National Bank",
    "bob": "Bank of Baroda", "boi": "Bank of India",
    "canara": "Canara Bank", "union bank": "Union Bank of India",
    "iob": "Indian Overseas Bank", "central bank": "Central Bank of India",
    "uco": "UCO Bank", "idbi": "IDBI Bank", "idfc": "IDFC FIRST Bank",
    "yes bank": "Yes Bank", "indusind": "IndusInd Bank",
    "federal": "Federal Bank", "rbl": "RBL Bank",
    "south indian": "South Indian Bank", "kvb": "Karur Vysya Bank",
    "tmb": "Tamilnad Mercantile Bank", "bandhan": "Bandhan Bank",
    "au bank": "AU Small Finance Bank", "equitas": "Equitas Small Finance Bank",
    "ujjivan": "Ujjivan Small Finance Bank", "maharashtra": "Bank of Maharashtra",
    "dbs": "DBS Bank India",
}


# =============================================================================
# Field model + helpers
# =============================================================================

@dataclass
class FieldValue:
    value: str = ""
    confidence: float = 0.0
    status: str = "manual"   # high | review | manual

    def to_dict(self) -> dict:
        return {"value": self.value, "confidence": round(self.confidence, 2), "status": self.status}


def status_from_conf(conf: float, value: str) -> str:
    if not value:
        return "manual"
    if conf >= 0.85:
        return "high"
    if conf >= 0.6:
        return "review"
    return "manual"


def normalize_text(s: str) -> str:
    s = (s or "").replace("\u00a0", " ")
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def digits_only(s: str) -> str:
    return re.sub(r"\D", "", s or "")


IFSC_RE = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")


def normalize_ifsc(s: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", s or "").upper()


def is_valid_ifsc(s: str) -> bool:
    return bool(IFSC_RE.match(normalize_ifsc(s)))


def fuzzy(a: str, b: str) -> float:
    return SequenceMatcher(None, a.lower(), b.lower()).ratio()


def normalize_bank_name(value: str) -> str:
    v = normalize_text(value)
    if not v:
        return ""
    low = v.lower()
    for alias, canonical in ALIASES.items():
        if alias in low:
            return canonical
    best, best_ratio = v, 0.0
    for canonical in CANONICAL_NAMES:
        r = fuzzy(v, canonical)
        if r > best_ratio:
            best, best_ratio = canonical, r
    return best if best_ratio >= 0.85 else v


def mask_account_number(num: str) -> str:
    digits = digits_only(num)
    if len(digits) <= 4:
        return digits
    return "*" * (len(digits) - 4) + digits[-4:]


# =============================================================================
# File intake — pure-Python, no system deps
# =============================================================================

class IntakeError(Exception):
    pass


def _ext(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def validate_file(filename: str, size_bytes: int) -> str:
    ext = _ext(filename)
    if ext not in ALLOWED_EXT:
        raise IntakeError(f"Unsupported file type '.{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXT))}.")
    if size_bytes > MAX_BYTES:
        raise IntakeError(f"File too large ({size_bytes / 1e6:.1f} MB). Limit is {MAX_BYTES / 1e6:.0f} MB.")
    return ext


def load_images(file_bytes: bytes, ext: str, max_pdf_pages: int = MAX_PDF_PAGES) -> list[Image.Image]:
    """Returns a list of PIL.Image, EXIF-rotated and converted to RGB."""
    if ext in ALLOWED_IMAGE_EXT:
        img = Image.open(io.BytesIO(file_bytes))
        img = ImageOps.exif_transpose(img)
        return [img.convert("RGB")]

    if ext in ALLOWED_PDF_EXT:
        try:
            import pypdfium2 as pdfium
        except ImportError as e:
            raise IntakeError("pypdfium2 is required for PDF support. Install with: pip install pypdfium2") from e

        pdf = pdfium.PdfDocument(file_bytes)
        n = min(len(pdf), max_pdf_pages)
        images: list[Image.Image] = []
        for i in range(n):
            page = pdf[i]
            bitmap = page.render(scale=2.0)  # ~144 DPI for clear text
            images.append(bitmap.to_pil().convert("RGB"))
        return images

    raise IntakeError(f"Unsupported extension: {ext}")


def downscale(img: Image.Image, max_side: int = 1600) -> Image.Image:
    w, h = img.size
    s = max(w, h)
    if s <= max_side:
        return img
    scale = max_side / s
    return img.resize((int(w * scale), int(h * scale)), Image.LANCZOS)


def image_to_data_url(img: Image.Image, max_side: int = 1600, quality: int = 85) -> str:
    img = downscale(img.convert("RGB"), max_side=max_side)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


# =============================================================================
# OpenRouter LLM extractor
# =============================================================================

SYSTEM_PROMPT = """You are a precise bank-document data extractor.

You are shown one or more images of a SINGLE document: a bank passbook page,
cancelled cheque, bank statement page, banking-app screenshot, or a
handwritten note with bank details.

Extract these fields exactly as they appear on the document:
  - bank_name              (e.g. "State Bank of India", "HDFC Bank")
  - account_number         (digits only, no spaces or dashes)
  - ifsc_code              (uppercase, format: 4 letters + '0' + 6 alphanumerics)
  - branch                 (the branch name, NOT the full address)
  - account_holder_name    (the customer / account holder; null if not visible)

CRITICAL RULES:
  1. NEVER confuse the account number with: cheque number, UTR / RRN /
     reference number, transaction ID, CIF / customer ID, MICR code,
     branch code, mobile / phone number, or Aadhaar number.
     Look for labels like "Account No", "A/C No", "SB A/C", "Current A/C".
  2. IFSC must be exactly 11 characters: 4 letters + '0' + 6 alphanumerics.
     If you cannot see one cleanly, return null. DO NOT GUESS.
  3. Account number is typically 9 to 18 digits.
  4. For each field, also return a confidence between 0 and 1:
       1.0 = clearly printed and unambiguous
       0.7 = readable but slightly noisy
       0.4 = handwritten or partially obscured, best guess
       0.0 = field not present / cannot read
  5. If the document is handwritten, cap all confidences at 0.7.
  6. Return ONLY valid JSON in the schema below. No prose, no markdown
     fences, no commentary.

JSON schema:
{
  "doc_type": "bank_passbook | bank_statement | cancelled_cheque | bank_app_screenshot | handwritten_note | unknown",
  "bank_name":           {"value": <string|null>, "confidence": <0..1>},
  "account_number":      {"value": <string|null>, "confidence": <0..1>},
  "ifsc_code":           {"value": <string|null>, "confidence": <0..1>},
  "branch":              {"value": <string|null>, "confidence": <0..1>},
  "account_holder_name": {"value": <string|null>, "confidence": <0..1>},
  "notes": <string>   // <= 1 short sentence, e.g. "blurry top edge", "" if nothing
}
"""

_JSON_FENCE_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL)


class LLMError(Exception):
    pass


def parse_json_loose(raw: str) -> dict:
    """Tolerant JSON parser: strips fences, finds first {...}."""
    if not raw or not raw.strip():
        raise LLMError("Empty response from model.")
    m = _JSON_FENCE_RE.search(raw)
    candidate = m.group(1) if m else None
    if candidate is None:
        i, j = raw.find("{"), raw.rfind("}")
        if i == -1 or j == -1 or j < i:
            raise LLMError(f"No JSON object found in response: {raw[:300]}")
        candidate = raw[i: j + 1]
    try:
        return json.loads(candidate)
    except json.JSONDecodeError as e:
        raise LLMError(f"Could not parse JSON: {e}; raw: {candidate[:300]}") from e


def call_openrouter(
    images: list[Image.Image],
    *,
    api_key: str,
    model: str,
    base_url: str = DEFAULT_BASE_URL,
    timeout: int = 120,
    max_retries: int = 2,
) -> dict:
    """Call OpenRouter chat/completions with image content. Returns parsed JSON dict."""
    if not api_key:
        raise LLMError("OpenRouter API key is missing. Set it in the sidebar or OPENROUTER_API_KEY env var.")
    if not images:
        raise LLMError("No images to send.")

    data_urls = [image_to_data_url(im) for im in images[:3]]  # cap 3 pages
    user_content: list[dict] = [
        {"type": "text",
         "text": "Extract the bank account fields from this document. Return JSON only."},
    ]
    for url in data_urls:
        user_content.append({"type": "image_url", "image_url": {"url": url}})

    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ],
        "temperature": 0.0,
        "max_tokens": 600,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": os.environ.get("OPENROUTER_REFERER", "http://localhost:8501"),
        "X-Title": os.environ.get("OPENROUTER_TITLE", "Bank Autofill"),
    }
    url = f"{base_url.rstrip('/')}/chat/completions"

    last_err: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
            if resp.status_code == 429 or 500 <= resp.status_code < 600:
                last_err = LLMError(f"OpenRouter HTTP {resp.status_code}: {resp.text[:300]}")
                time.sleep(1.5 * (attempt + 1))
                continue
            if resp.status_code >= 400:
                raise LLMError(f"OpenRouter HTTP {resp.status_code}: {resp.text[:500]}")
            data = resp.json()
            content = ((data.get("choices") or [{}])[0].get("message") or {}).get("content", "")
            if isinstance(content, list):  # some providers return list-of-parts
                content = "\n".join(p.get("text", "") for p in content if isinstance(p, dict))
            return parse_json_loose(str(content))
        except requests.RequestException as e:
            last_err = e
            time.sleep(1.5 * (attempt + 1))
    raise LLMError(f"OpenRouter call failed after {max_retries + 1} attempts: {last_err}")


# =============================================================================
# Post-processing: normalize, cross-validate, derive label
# =============================================================================

def _coerce_field(raw: Any) -> tuple[str, float]:
    """Accepts {value, confidence}, plain string, or None."""
    if raw is None:
        return "", 0.0
    if isinstance(raw, dict):
        v = raw.get("value")
        c = float(raw.get("confidence", 0.0) or 0.0)
        return (str(v).strip() if v else ""), c
    if isinstance(raw, (str, int, float)):
        s = str(raw).strip()
        return s, (0.7 if s else 0.0)
    return "", 0.0


def post_process(parsed: dict, source_filename: str) -> dict:
    """Build the canonical result shape from a raw LLM JSON."""
    fields: dict[str, FieldValue] = {}
    for key in ("bank_name", "account_number", "ifsc_code", "branch", "account_holder_name"):
        v, c = _coerce_field(parsed.get(key))
        fields[key] = FieldValue(value=v, confidence=c)

    # Normalize account number → digits only
    fields["account_number"].value = digits_only(fields["account_number"].value)
    if fields["account_number"].value and not (9 <= len(fields["account_number"].value) <= 18):
        fields["account_number"].confidence = min(fields["account_number"].confidence, 0.4)

    # Normalize IFSC
    fields["ifsc_code"].value = normalize_ifsc(fields["ifsc_code"].value)
    if fields["ifsc_code"].value and not is_valid_ifsc(fields["ifsc_code"].value):
        fields["ifsc_code"].confidence = min(fields["ifsc_code"].confidence, 0.4)

    # Normalize bank name
    if fields["bank_name"].value:
        fields["bank_name"].value = normalize_bank_name(fields["bank_name"].value)

    # If IFSC is valid and bank weak/missing, fill bank from prefix
    ifsc_v = fields["ifsc_code"].value
    if is_valid_ifsc(ifsc_v):
        from_prefix = PREFIX_TO_BANK.get(ifsc_v[:4])
        if from_prefix and (not fields["bank_name"].value or fields["bank_name"].confidence < 0.7):
            fields["bank_name"].value = from_prefix
            fields["bank_name"].confidence = max(fields["bank_name"].confidence, 0.9)

    # Handwriting cap
    doc_type = (parsed.get("doc_type") or "unknown").strip()
    if doc_type == "handwritten_note":
        for k in fields:
            fields[k].confidence = min(fields[k].confidence, 0.65)

    # Derive label
    bank, branch = fields["bank_name"].value, fields["branch"].value
    if bank and branch:
        label_v, label_c = f"{bank} · {branch}", min(fields["bank_name"].confidence, fields["branch"].confidence)
    elif bank:
        label_v, label_c = bank, fields["bank_name"].confidence
    else:
        label_v, label_c = "", 0.0
    fields["label"] = FieldValue(value=label_v, confidence=label_c)

    # Status from confidence
    for f in fields.values():
        f.status = status_from_conf(f.confidence, f.value)

    # Cross-validation warnings
    warnings: list[str] = []
    if is_valid_ifsc(ifsc_v) and fields["bank_name"].value:
        expected = PREFIX_TO_BANK.get(ifsc_v[:4])
        if expected and expected.lower() != fields["bank_name"].value.lower():
            warnings.append(
                f"IFSC prefix '{ifsc_v[:4]}' suggests {expected}, "
                f"but extracted bank is '{fields['bank_name'].value}'."
            )
    notes = (parsed.get("notes") or "").strip()
    if notes:
        warnings.append(f"Model note: {notes}")

    review_required = [k for k, f in fields.items() if f.status in ("review", "manual")]

    return {
        "success": any(f.value for f in fields.values()),
        "doc_type": doc_type,
        "fields": fields,
        "review_required": review_required,
        "warnings": warnings,
        "source_filename": source_filename,
    }


# =============================================================================
# Validation (hard gates before save)
# =============================================================================

class ValidationError(ValueError):
    pass


def validate_for_save(form: dict) -> tuple[dict, list[str]]:
    cleaned = {
        "bank_name":      normalize_bank_name(form.get("bank_name", "")),
        "label":          normalize_text(form.get("label", "")),
        "account_number": digits_only(form.get("account_number", "")),
        "ifsc_code":      normalize_ifsc(form.get("ifsc_code", "")),
        "branch":         normalize_text(form.get("branch", "")),
        "account_holder_name": normalize_text(form.get("account_holder_name", "")),
    }

    if len(cleaned["bank_name"]) < 2:
        raise ValidationError("Bank name is required.")
    if len(cleaned["label"]) < 2:
        raise ValidationError("Label is required.")
    if not (9 <= len(cleaned["account_number"]) <= 18):
        raise ValidationError(
            f"Account number must be 9–18 digits (got {len(cleaned['account_number'])})."
        )
    if not is_valid_ifsc(cleaned["ifsc_code"]):
        raise ValidationError(
            "IFSC must be 4 letters + '0' + 6 alphanumerics (e.g. SBIN0001234)."
        )
    if len(cleaned["branch"]) < 2:
        raise ValidationError("Branch is required.")

    warnings: list[str] = []
    expected = PREFIX_TO_BANK.get(cleaned["ifsc_code"][:4])
    if expected and expected.lower() != cleaned["bank_name"].lower():
        warnings.append(
            f"IFSC prefix suggests {expected} but bank name is '{cleaned['bank_name']}'."
        )
    return cleaned, warnings


# =============================================================================
# Storage (JSON files in SAVE_DIR)
# =============================================================================

def _read_json(path: Path, default):
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8") or "null") or default
    except Exception:
        return default


def _write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def list_accounts() -> list[dict]:
    return _read_json(ACCOUNTS_FILE, [])


def find_by_account_number(num: str) -> dict | None:
    target = digits_only(num)
    for a in list_accounts():
        if digits_only(a.get("account_number", "")) == target:
            return a
    return None


def save_account(account: dict) -> dict:
    accounts = list_accounts()
    if "id" not in account:
        account["id"] = datetime.utcnow().strftime("acc_%Y%m%d%H%M%S%f")
        account["created_at"] = datetime.utcnow().isoformat()
        accounts.append(account)
    else:
        for i, a in enumerate(accounts):
            if a["id"] == account["id"]:
                account["updated_at"] = datetime.utcnow().isoformat()
                accounts[i] = {**a, **account}
                break
        else:
            accounts.append(account)
    _write_json(ACCOUNTS_FILE, accounts)
    return account


def delete_account(account_id: str) -> bool:
    accounts = list_accounts()
    new_list = [a for a in accounts if a["id"] != account_id]
    if len(new_list) == len(accounts):
        return False
    _write_json(ACCOUNTS_FILE, new_list)
    return True


def log_audit(event: dict) -> None:
    audit = _read_json(AUDIT_FILE, [])
    event = {**event, "timestamp": datetime.utcnow().isoformat()}
    if event.get("account_number"):
        event["account_number"] = mask_account_number(event["account_number"])
    audit.append(event)
    _write_json(AUDIT_FILE, audit)


def list_audit() -> list[dict]:
    return list(reversed(_read_json(AUDIT_FILE, [])))


# =============================================================================
# Pipeline (one entry point: bytes → result)
# =============================================================================

def run_pipeline(file_bytes: bytes, filename: str, *, api_key: str, model: str) -> dict:
    ext = validate_file(filename, len(file_bytes))
    images = load_images(file_bytes, ext)
    parsed = call_openrouter(images, api_key=api_key, model=model)
    result = post_process(parsed, source_filename=filename)
    result["preview_image"] = images[0]
    result["raw_model_response"] = parsed
    result["model_used"] = model
    return result


# =============================================================================
# Streamlit UI
# =============================================================================

st.set_page_config(page_title="Bank Document Autofill", page_icon="🏦", layout="wide")

st.markdown(
    """
    <style>
    .chip { display:inline-block; padding:3px 10px; border-radius:12px;
            font-size:0.78rem; font-weight:600; margin-left:6px; }
    .chip-high   { background:#D1FAE5; color:#065F46; }
    .chip-review { background:#FEF3C7; color:#92400E; }
    .chip-manual { background:#FEE2E2; color:#991B1B; }
    .small-muted { color:#6B7280; font-size:0.85rem; }
    .stButton>button { border-radius: 8px; }
    </style>
    """,
    unsafe_allow_html=True,
)

# ---------- Sidebar: settings ----------
with st.sidebar:
    st.title("🏦 Bank Autofill")
    st.caption("Document → Extract → Verify → Save")

    st.subheader("OpenRouter")
    api_key = st.text_input(
        "API key",
        value=os.environ.get("OPENROUTER_API_KEY", ""),
        type="password",
        help="Get yours at https://openrouter.ai/keys",
    )
    model = st.selectbox(
        "Model",
        MODEL_OPTIONS,
        index=MODEL_OPTIONS.index(DEFAULT_MODEL) if DEFAULT_MODEL in MODEL_OPTIONS else 0,
        help="Vision-capable models. ':free' models have no token cost but stricter rate limits.",
    )

    if api_key.strip():
        st.success("API key set")
    else:
        st.warning("Enter an API key to enable extraction")

    st.divider()
    page = st.radio(
        "Navigate",
        ["➕ Add Bank Account", "✏️ Update Account", "📒 My Accounts", "🧾 Audit Trail"],
        label_visibility="collapsed",
    )
    st.divider()
    st.caption(f"**Storage:** `{SAVE_DIR.resolve()}`")
    st.caption("Supported: JPG, PNG, WEBP, HEIC, PDF — passbooks, cheques, statements, app screenshots, handwritten notes.")


# ---------- Helpers for UI ----------

def _chip(field: FieldValue) -> str:
    css = {"high": "chip-high", "review": "chip-review", "manual": "chip-manual"}[field.status]
    label = {"high": "✅ High", "review": "⚠️ Review", "manual": "✏️ Manual"}[field.status]
    pct = int(round(field.confidence * 100))
    return f"<span class='chip {css}'>{label} · {pct}%</span>"


FIELD_ORDER = [
    ("bank_name",           "Bank Name",           False),
    ("label",               "Label",               False),
    ("account_number",      "Account Number",      False),
    ("ifsc_code",           "IFSC Code",           False),
    ("branch",              "Branch",              False),
    ("account_holder_name", "Account Holder Name", True),
]


def render_summary(result: dict) -> None:
    cols = st.columns(3)
    cols[0].metric("Document type", result["doc_type"].replace("_", " ").title())
    cols[1].metric("Backend", result.get("model_used", "OpenRouter"))
    cols[2].metric("Fields filled", sum(1 for f in result["fields"].values() if f.value))
    for w in result.get("warnings", []):
        st.warning(w)


def render_form(result: dict, key_prefix: str, prefill_overrides: dict | None = None) -> dict:
    """Returns the user-edited values."""
    fields: dict[str, FieldValue] = result["fields"]
    out = {}
    for key, label, optional in FIELD_ORDER:
        f = fields.get(key, FieldValue())
        prefill_value = (prefill_overrides or {}).get(key, f.value)

        col_input, col_chip = st.columns([5, 1])
        with col_input:
            display_label = label + (" (optional)" if optional else "")
            if key == "ifsc_code":
                out[key] = st.text_input(display_label, value=prefill_value, max_chars=11,
                                         key=f"{key_prefix}_{key}").upper()
            elif key == "account_number":
                out[key] = st.text_input(display_label, value=prefill_value, max_chars=18,
                                         key=f"{key_prefix}_{key}")
            else:
                out[key] = st.text_input(display_label, value=prefill_value, key=f"{key_prefix}_{key}")
        with col_chip:
            st.markdown("&nbsp;", unsafe_allow_html=True)
            st.markdown(_chip(f), unsafe_allow_html=True)
    return out


# ---------- Page: Add ----------

def page_add():
    st.title("Add Bank Account")
    st.caption("Upload a passbook, cheque, statement, app screenshot, or handwritten note. "
               "The vision model reads the document, the form auto-fills, you confirm before saving.")

    tabs = st.tabs(["📁 Upload file", "📷 Take a photo", "✍️ Manual entry"])

    with tabs[0]:
        up = st.file_uploader("Upload an image or PDF", type=sorted(ALLOWED_EXT),
                              accept_multiple_files=False)
        if up is not None:
            _process_and_render(up.getvalue(), up.name, key_prefix="upload")

    with tabs[1]:
        cam = st.camera_input("Capture document with your camera")
        if cam is not None:
            _process_and_render(cam.getvalue(), cam.name or "camera.jpg", key_prefix="camera")

    with tabs[2]:
        st.caption("Type details manually, no upload needed.")
        empty_result = {
            "fields": {k: FieldValue() for k, _, _ in FIELD_ORDER},
            "doc_type": "manual",
            "warnings": [],
            "review_required": [],
            "model_used": "manual",
            "source_filename": "manual",
        }
        form_values = render_form(empty_result, key_prefix="manual")
        if st.button("💾 Save", type="primary", key="manual_save"):
            _try_save(form_values, source="manual")


def _process_and_render(file_bytes: bytes, filename: str, key_prefix: str):
    cache_key = f"_result_{key_prefix}"
    file_id_key = f"_file_id_{key_prefix}"
    file_id = (filename, len(file_bytes), model)

    if st.session_state.get(file_id_key) != file_id:
        if not api_key.strip():
            st.error("Add your OpenRouter API key in the sidebar to extract.")
            return
        with st.spinner(f"Reading document with `{model}`…"):
            try:
                result = run_pipeline(file_bytes, filename, api_key=api_key, model=model)
                st.session_state[cache_key] = result
                st.session_state[file_id_key] = file_id
            except IntakeError as e:
                st.error(f"Could not read file: {e}")
                return
            except LLMError as e:
                st.error(f"Extraction failed: {e}")
                return
            except Exception as e:
                st.error(f"Unexpected error during extraction: {e}")
                return

    result = st.session_state[cache_key]

    left, right = st.columns([1, 1.3])
    with left:
        st.markdown("**Preview**")
        if result.get("preview_image") is not None:
            st.image(result["preview_image"], use_container_width=True)
        st.caption(f"Backend: `{result.get('model_used')}`")
        with st.expander("View raw model response"):
            st.code(json.dumps(result.get("raw_model_response", {}), indent=2), language="json")

    with right:
        render_summary(result)
        st.divider()
        st.markdown("### Verify & edit")
        st.caption("Yellow chips mean we recommend you double-check before saving.")
        form_values = render_form(result, key_prefix=key_prefix)

        c1, c2, c3 = st.columns(3)
        if c1.button("💾 Confirm & Save", type="primary", key=f"{key_prefix}_save"):
            _try_save(form_values, source=filename, raw_extraction=result)
        if c2.button("🔄 Reprocess", key=f"{key_prefix}_reprocess"):
            st.session_state.pop(cache_key, None)
            st.session_state.pop(file_id_key, None)
            st.rerun()
        if c3.button("🧹 Reset", key=f"{key_prefix}_reset"):
            for k in list(st.session_state.keys()):
                if k.startswith(f"{key_prefix}_"):
                    del st.session_state[k]
            st.rerun()


def _try_save(form_values: dict, source: str, raw_extraction: dict | None = None):
    try:
        cleaned, warnings = validate_for_save(form_values)
    except ValidationError as e:
        st.error(f"Cannot save: {e}")
        return

    existing = find_by_account_number(cleaned["account_number"])
    if existing:
        st.warning(
            f"⚠️ An account with this number already exists "
            f"({existing.get('label') or existing.get('bank_name')}). "
            f"Use **Update Account** instead."
        )
        return

    for w in warnings:
        st.warning(w)

    saved = save_account({**cleaned, "source": source})
    log_audit({
        "event": "create",
        "account_id": saved["id"],
        "source": source,
        "bank_name": saved["bank_name"],
        "ifsc_code": saved["ifsc_code"],
        "account_number": saved["account_number"],
        "model": (raw_extraction or {}).get("model_used"),
        "doc_type": (raw_extraction or {}).get("doc_type"),
    })
    st.success(f"✅ Saved {saved['label']} (ID: `{saved['id']}`)")
    st.balloons()


# ---------- Page: Update ----------

def page_update():
    st.title("Update Bank Account")
    accounts = list_accounts()
    if not accounts:
        st.info("No accounts saved yet. Add one from **Add Bank Account** first.")
        return

    options = {
        f"{a.get('label') or a.get('bank_name')} · {mask_account_number(a['account_number'])}": a["id"]
        for a in accounts
    }
    label = st.selectbox("Choose an account to update", list(options.keys()))
    account = next((a for a in accounts if a["id"] == options[label]), None)
    if not account:
        st.error("Account not found.")
        return

    st.caption("Upload a fresh document for this account. We'll compare and let you choose which fields to update.")

    up = st.file_uploader("Upload new document", type=sorted(ALLOWED_EXT), key="upd_uploader")

    if up is None:
        st.markdown("##### Currently saved")
        safe = {k: account[k] for k in
                ["bank_name", "label", "account_number", "ifsc_code", "branch", "account_holder_name"]
                if k in account}
        safe["account_number"] = mask_account_number(safe.get("account_number", ""))
        st.json(safe)
        return

    cache_key = "_upd_result"
    file_id_key = "_upd_file_id"
    file_id = (up.name, up.size, account["id"], model)

    if st.session_state.get(file_id_key) != file_id:
        if not api_key.strip():
            st.error("Add your OpenRouter API key in the sidebar.")
            return
        with st.spinner(f"Reading new document with `{model}`…"):
            try:
                result = run_pipeline(up.getvalue(), up.name, api_key=api_key, model=model)
                st.session_state[cache_key] = result
                st.session_state[file_id_key] = file_id
            except (IntakeError, LLMError) as e:
                st.error(f"Failed: {e}")
                return

    result = st.session_state[cache_key]

    left, right = st.columns([1, 1.4])
    with left:
        st.markdown("**Preview**")
        if result.get("preview_image") is not None:
            st.image(result["preview_image"], use_container_width=True)

    with right:
        render_summary(result)
        st.divider()
        st.markdown("### Compare existing vs extracted")

        chosen: dict[str, str] = {}
        for key, lbl, optional in FIELD_ORDER:
            old_val = (account.get(key) or "").strip()
            new_field: FieldValue = result["fields"].get(key, FieldValue())
            new_val = new_field.value.strip()
            changed = bool(new_val) and (old_val != new_val)

            st.markdown(f"**{lbl}**" + (" *(optional)*" if optional else ""))
            cols = st.columns([3, 3, 3])
            cols[0].text_input("Existing",
                               value=mask_account_number(old_val) if key == "account_number" else old_val,
                               key=f"old_{key}", disabled=True)
            cols[1].text_input("Extracted",
                               value=mask_account_number(new_val) if key == "account_number" else new_val,
                               key=f"new_{key}", disabled=True)
            if changed:
                pick = cols[2].radio("Choose",
                                     ["Keep existing", "Use extracted", "Edit manually"],
                                     index=1, key=f"pick_{key}", horizontal=False)
            else:
                cols[2].markdown("&nbsp;<br><span class='small-muted'>No change</span>",
                                 unsafe_allow_html=True)
                pick = "Keep existing"

            if pick == "Keep existing":
                chosen[key] = old_val
            elif pick == "Use extracted":
                chosen[key] = new_val
            else:
                chosen[key] = st.text_input(f"Manual {lbl}", value=new_val or old_val,
                                            key=f"manual_{key}")
            st.divider()

        c1, c2 = st.columns(2)
        if c1.button("💾 Apply changes", type="primary"):
            try:
                cleaned, warnings = validate_for_save(chosen)
            except ValidationError as e:
                st.error(f"Cannot save: {e}")
                return
            for w in warnings:
                st.warning(w)

            changes = {}
            for k, v in cleaned.items():
                if (account.get(k) or "") != v:
                    changes[k] = {"from": account.get(k, ""), "to": v}
            if not changes:
                st.info("Nothing changed.")
                return

            saved = save_account({**account, **cleaned, "id": account["id"]})
            log_audit({
                "event": "update",
                "account_id": account["id"],
                "source": up.name,
                "model": result.get("model_used"),
                "changes": changes,
                "account_number": cleaned["account_number"],
            })
            st.success(f"✅ Updated {len(changes)} field(s) on {saved['label']}.")
        if c2.button("Cancel"):
            st.session_state.pop(cache_key, None)
            st.session_state.pop(file_id_key, None)
            st.rerun()


# ---------- Page: List ----------

def page_list():
    st.title("My Bank Accounts")
    accounts = list_accounts()
    if not accounts:
        st.info("No accounts saved yet.")
        return
    st.caption(f"{len(accounts)} saved account(s)")
    for acc in reversed(accounts):
        masked = mask_account_number(acc["account_number"])
        with st.expander(f"🏦 {acc.get('label') or acc.get('bank_name')} · {masked}"):
            cols = st.columns(2)
            cols[0].markdown(f"**Bank Name:** {acc.get('bank_name', '—')}")
            cols[0].markdown(f"**Branch:** {acc.get('branch', '—')}")
            cols[0].markdown(f"**IFSC:** `{acc.get('ifsc_code', '—')}`")
            cols[1].markdown(f"**Account Number:** `{masked}`")
            cols[1].markdown(f"**Holder:** {acc.get('account_holder_name') or '—'}")
            cols[1].markdown(f"**Created:** {acc.get('created_at', '—')[:19].replace('T', ' ')}")
            if acc.get("updated_at"):
                cols[1].markdown(f"**Updated:** {acc['updated_at'][:19].replace('T', ' ')}")
            if st.button("🗑️ Delete", key=f"del_{acc['id']}"):
                delete_account(acc["id"])
                log_audit({
                    "event": "delete",
                    "account_id": acc["id"],
                    "account_number": acc["account_number"],
                })
                st.rerun()


# ---------- Page: Audit ----------

def page_audit():
    st.title("Audit Trail")
    st.caption("Every create / update / delete is logged here. Account numbers are masked for safety.")
    events = list_audit()
    if not events:
        st.info("No audit events yet.")
        return
    for ev in events:
        ts = ev.get("timestamp", "")[:19].replace("T", " ")
        verb = ev.get("event", "?").upper()
        emoji = {"CREATE": "🟢", "UPDATE": "🟡", "DELETE": "🔴"}.get(verb, "⚪")
        with st.expander(f"{emoji} {verb} · {ts} · {ev.get('bank_name', '')}"):
            st.json(ev)


# ---------- Routing ----------
if page.startswith("➕"):
    page_add()
elif page.startswith("✏️"):
    page_update()
elif page.startswith("📒"):
    page_list()
else:
    page_audit()
