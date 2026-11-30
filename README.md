# Voice Khata

> **Aap boliye, hisaab sambhalega.**  
> A voice-first digital *udhaar* (credit) ledger built for Indian kirana shopkeepers — manage customer credit, payments, balances, and WhatsApp reminders through natural Hindi and Hinglish conversations.

---

## The Problem

Millions of Indian kirana shopkeepers still track daily *udhaar* on paper notebooks (*bahi-khata*) or avoid digital apps because:
- Typing customer names and amounts during peak shop hours slows them down.
- Most accounting apps are English-first and overloaded with complex dashboards.
- Small mistakes in financial entries cause disputes with regular customers.

## Our Solution

**Voice Khata** turns natural spoken Hindi and Hinglish into verified ledger entries in seconds — with **zero external AI API dependency** for transaction parsing:

1. **Speak naturally** in Hindi or Hinglish (`hi-IN` / `en-IN`).
2. **Instant local NLP** extracts the intent, customer name (with fuzzy matching), and amount (digits, English, or Hindi number words).
3. **Confirm before saving** — the app asks *"Haan / Nahi"* by voice and on-screen buttons before touching the database.
4. **Server-verified ledger** — Supabase PostgreSQL saves the entry, recomputes the customer's balance via a SQL view, and the app speaks the updated balance back in Hindi.

---

## Core Voice Workflows

| Feature | Example Voice Command | What Happens |
|---|---|---|
| **Add Udhaar** | *"Sharma ji ko 450 rupaye ka samaan udhaar diya"* | Confirms customer & amount → saves credit → speaks updated balance |
| **Record Payment** | *"Sharma ji ne 200 rupaye diye"* | Confirms payment → saves entry → speaks updated balance |
| **Check Balance** | *"Sharma ji ka kitna baaki hai?"* | Speaks outstanding balance & opens customer ledger |
| **Top Dues** | *"Sabse zyada kiska baaki hai?"* | Speaks top 3 customers with highest outstanding balances |
| **WhatsApp Reminder** | *"Sharma ji ko yaad dila do"* | Prepares polite Hindi `wa.me` reminder (asks phone via voice if missing) |
| **Undo Last Entry** | *"Galat hai"* / *"Wapas karo"* | Confirms & voids the latest entry without deleting audit history |
| **New Customer** | Any unknown customer name | Asks *"Naya customer hai? … ko jodun?"* before continuing |

---

## Smart Voice & Error Handling

- **Devanagari + Roman + Hinglish**: Transliterates Devanagari to Latin so Hindi script and Hinglish share one parsing pipeline.
- **Hindi Number Expressions**: Understands digits (`450`), English (`four fifty`), and Hindi words (*"chaar sau pachaas"*, *"dhai sau"*, *"sawa sau"*, *"dedh hazaar"*).
- **Fuzzy Name Matching**: Consonant-skeleton matching handles spelling/pronunciation variations (`Sharma`, `Sarma`, `शर्मा`) and prompts disambiguation (*"Sharma ji ya Verma ji?"*) when two names are close.
- **High-Value Guard**: Amounts above ₹10,000 are read back in words for an extra confirmation step.
- **Manual Fallback**: Automatically opens a touch-friendly number pad and customer selector if the microphone is unavailable or recognition fails twice.

---

## Security & Financial Data Integrity

- **No Frontend Balance Math**: Outstanding balances are computed in PostgreSQL via the `customer_balances` view (`SUM(credit) - SUM(payment)` where `voided_at IS NULL`).
- **Immutable Ledger**: A database trigger (`ledger_guard`) blocks updates or deletions on financial rows; reversals only set `voided_at` and `voided_by`.
- **Idempotent Writes**: Transaction UUIDs are generated before confirmation so network retries never create duplicate entries.
- **Row Level Security (RLS)**: Every table (`profiles`, `shops`, `customers`, `ledger_entries`) is locked to the authenticated shopkeeper via `my_shop()`, with `anon` access completely revoked.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, Lucide React |
| **Voice Input / Output** | Web Speech API (`SpeechRecognition` & `SpeechSynthesis`) |
| **NLP & Matching** | Custom rule-based Hindi/Hinglish parser + consonant-skeleton fuzzy matcher |
| **Backend & Auth** | Supabase (PostgreSQL, Auth, Row Level Security) |
| **Reminders** | WhatsApp `wa.me` deep links |
| **Hosting** | Vercel |

---

## Project Structure

```text
voice-khata/
├── src/
│   ├── App.tsx                      # Auth screen, main ledger UI & voice state machine
│   └── services/
│       ├── supabase.ts              # Supabase client (anon/publishable key only)
│       ├── speechRecognition.ts     # hi-IN / en-IN STT with 1.2s silence & 6s timeout
│       ├── speechSynthesis.ts       # Hindi TTS response speaker
│       ├── amountParser.ts          # Devanagari transliteration & Hindi number parser
│       ├── customerMatcher.ts       # Fuzzy consonant-skeleton customer matcher
│       ├── voiceParser.ts           # Rule-based intent classifier
│       ├── ledgerService.ts         # Supabase CRUD, voiding & view queries
│       └── whatsappService.ts       # Polite Hindi WhatsApp reminder generator
├── supabase/
│   └── migrations/
│       └── 001_init.sql             # Schema, views, triggers & RLS policies
├── .env.example
└── README.md
```

---

## Local Setup

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Run the migration**: Open **SQL Editor → New Query** in Supabase, paste [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql), and click **Run**.
3. **Configure Auth**: In **Authentication → Providers → Email**, turn off *Confirm email* for quick testing.
4. **Set environment variables**:
   ```bash
   cp .env.example .env
   ```
   Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from **Supabase → Project Settings → API**.
5. **Install & run**:
   ```bash
   npm install
   npm run dev
   ```
   Open `http://localhost:5173` in **Chrome** or **Edge** (Chromium is required for Web Speech API).

---

## Deploying to Vercel

1. Push this repository to GitHub (`.env`, `node_modules/`, and `dist/` are excluded via `.gitignore`).
2. Import the repository in [vercel.com](https://vercel.com) with Build Command `npm run build` and Output Directory `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel **Environment Variables**.
4. Add your deployed Vercel URL under **Supabase → Authentication → URL Configuration**.
