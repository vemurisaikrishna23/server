# 🏦 Bank Document Autofill — single-file Streamlit app

Upload an image or PDF (passbook, cheque, statement, app screenshot, or
handwritten note) → an OpenRouter vision model extracts the bank fields →
you verify and save.

**Everything lives in one file:** `app.py`. No Tesseract, no PaddleOCR, no
poppler, no system packages.

## Files

```
bank_autofill_single/
├── app.py              # the entire app (single file, ~700 lines)
├── requirements.txt
├── .env.example        # copy to .env and add your key
└── README.md
```

## Setup

1. **Get an OpenRouter API key** at <https://openrouter.ai/keys>.
   The free tier (`google/gemma-4-31b-it:free`) costs nothing.

2. **Configure your key** — pick one:
   ```bash
   cp .env.example .env
   # then edit .env and paste your key
   ```
   …or paste it into the sidebar at runtime,
   …or set the env var: `export OPENROUTER_API_KEY=sk-or-v1-...`

3. **Install dependencies and run:**
   ```bash
   pip install -r requirements.txt
   streamlit run app.py
   ```

The app opens at <http://localhost:8501>.

## How it works

1. **Intake** — file is validated (size, extension), images are EXIF-rotated,
   PDFs are rasterized in pure Python via `pypdfium2`.
2. **LLM extraction** — page images are sent to OpenRouter (default
   `google/gemma-4-31b-it`) with a strict JSON schema prompt. The model
   reads the document directly — no OCR step.
3. **Post-processing** — IFSC normalized + format-checked, account number
   reduced to digits and length-checked, bank name fuzzy-matched against
   a known list, label auto-derived as `"Bank · Branch"`, handwriting
   confidence capped, and IFSC↔bank cross-validated for warnings.
4. **Validation gate** — hard checks before save (IFSC regex, account
   length, required fields).
5. **Save** — confirmed accounts go to `confirmed_records/accounts.json`;
   every change is logged to `confirmed_records/audit.json` with the
   account number masked.

## Pages

- **➕ Add Bank Account** — upload / camera / manual entry, with confidence
  chips on each field.
- **✏️ Update Account** — pick an existing account, upload a new
  document, side-by-side compare, choose `Keep` / `Use extracted` /
  `Edit manually` per field.
- **📒 My Accounts** — list of saved accounts (account number masked).
- **🧾 Audit Trail** — full history of create / update / delete events.

## Switching models

In the sidebar's **Model** dropdown, or via `OPENROUTER_MODEL` in your
`.env`. Any vision-capable model on OpenRouter works — Gemma 4 31B is
the default; Gemma 3 27B and Qwen2.5-VL are good alternatives.

## Why no OCR fallback?

You asked for OpenRouter as the only backend because OCR (Tesseract /
PaddleOCR) is unreliable on real-world documents — blurry phone photos,
handwritten notes, unusual layouts. Modern multimodal LLMs handle these
in one pass with much higher accuracy. If the API call fails, the app
shows a clear error and lets you retry / switch models / type manually.
