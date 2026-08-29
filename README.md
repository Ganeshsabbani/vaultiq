# VaultIQ

**An offline-first, on-device document vault for banking & loan agents.** Scan a KYC document, and a local LLM extracts and files it against a customer automatically — no cloud calls, no per-document API cost, no internet dependency. Find it again later by asking in plain English.

Formerly prototyped as "AI BankDoc Companion."

---

## The problem

A bank/loan agent collects KYC documents (PAN card, Aadhar card, bank statements, driver's license, passport, utility bills) from many customers over the course of a day, often through several channels. When someone later needs one specific customer's document, digging through a phone's camera roll is slow. VaultIQ solves the *retrieval* half of that problem: every scanned document is read, understood, and filed against a customer automatically — entirely on the phone — then found again in seconds via a chat interface, and shared directly from the app.

## Key features

- **On-device OCR + structured extraction** — Google ML Kit reads the document, then a local Llama 3.2 1B model turns the raw, often noisy OCR text into structured fields (customer name, document type, ID number, DOB) using JSON-schema-constrained decoding.
- **Human-in-the-loop review** — nothing is saved automatically. A review screen pre-fills the extracted fields, flags likely duplicates (same document number already on file) and low-confidence extractions, and suggests linking to an existing customer instead of silently creating a new one.
- **Natural-language chat retrieval** — ask "show me Ganesh's PAN card" and get back the actual matching document(s), not a hallucinated guess. Deterministic customer-name matching and metadata filtering run first; semantic vector search (SQLite-Vec) is the fallback for fuzzier queries.
- **Customer-centric browsing** — a searchable customer list, per-customer document history, and native multi-select sharing, as an alternative to the chat for agents who'd rather browse.
- **App-level security** — salted-hash PIN lock with auto-lock on backgrounding, and a persistent audit log of every document saved, discarded, or shared.
- **Zero cloud dependency** — the LLM, the OCR engine, and the vector search all run locally. No document ever leaves the device.

## Architecture

```mermaid
graph TD
    subgraph UI["Screens"]
        CL[Customer List]
        CD[Customer Detail]
        CH[Chat]
    end

    subgraph SVC["Services"]
        OS[OCRService]
        LS[LlamaService]
        VD[VectorDatabase]
        SEC[SecurityService]
    end

    subgraph AI["On-device AI + native"]
        LLM[("Llama 3.2 1B<br/>chat . extraction . query parsing")]
        EMB[("all-MiniLM-L6-v2<br/>embeddings")]
        MLKIT[("ML Kit OCR")]
    end

    subgraph STORE["Storage (all local, all private)"]
        DB[("SQLite<br/>customers . documents . vectors . audit log")]
        IMG[("Scanned image files")]
    end

    CL -- "browse / search customers" --> VD
    CD -- "share selected files" --> IMG
    CH -- "ask a question" --> LS
    CH -- "look up matching docs" --> VD

    OS -- "recognize(imageUri)" --> MLKIT
    OS -- "raw noisy text" --> LS
    LS -- "structured extraction,<br/>chat, query parsing" --> LLM
    LS -- "text to 384-number vector" --> EMB
    VD -- "reads / writes" --> DB
    SEC -- "reads / writes PIN hash" --> IMG
```

### How chat retrieval works

```mermaid
flowchart TD
    A["Agent types a message"] --> B{"Does a real customer's name<br/>from the database appear<br/>in the text?"}
    B -- "yes, exactly one match" --> C["Fetch that customer's<br/>documents directly"]
    B -- "no / ambiguous" --> D["Ask Llama 3.2 to extract<br/>customerName + documentType<br/>as constrained JSON"]
    D --> E{"SQL search on name<br/>AND/OR document type"}
    E -- "found" --> F["Matched documents"]
    E -- "nothing" --> G["Vector search:<br/>closest documents by meaning"]
    C --> F
    G --> F
    F --> H{"Any documents found?"}
    H -- "yes" --> I["Show result card + thumbnails<br/>+ Share button —<br/>skip LLM text generation"]
    H -- "no" --> J["Ask Llama 3.2 for a<br/>helpful 'nothing found' reply"]
```

Retrieval is deliberately layered: a database lookup is deterministic and trustworthy, so it's tried first; the LLM is only asked to interpret intent when the direct lookup can't resolve it, and is never asked to confirm a *successful* match in free text (a 1B model can be talked into unpredictable refusals even with an explicit system prompt — that confirmation is templated instead).

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| App framework | React Native 0.76 (bare workflow) | Cross-platform, native module access for OCR/LLM |
| On-device LLM | Llama 3.2 1B-Instruct (Q4_K_M GGUF) via [`llama.rn`](https://github.com/mybigday/llama.rn) (`llama.cpp`) | Small enough to run acceptably on a mid-range phone |
| OCR | Google ML Kit via [`react-native-nitro-ocr`](https://github.com/mrousavy/react-native-nitro-ocr) | On-device, no cloud OCR cost |
| Vector search | [`sqlite-vec`](https://github.com/asg017/sqlite-vec) via [`op-sqlite`](https://github.com/OP-Engineering/op-sqlite) | Cosine-distance KNN as plain SQL, no separate vector DB |
| Sharing | [`react-native-share`](https://github.com/react-native-share/react-native-share) | Avoids Android's `FileUriExposedException` on local files |
| PIN hashing | [`js-sha256`](https://github.com/emn178/js-sha256) | Zero native deps, salted SHA-256 |

## Getting started

### Prerequisites

- Node.js 18+
- A configured [React Native Android environment](https://reactnative.dev/docs/set-up-your-environment) (JDK, Android SDK)
- A **physical Android device** is strongly recommended — a ~1B-parameter LLM is heavy for an emulator

### Setup

```bash
git clone https://github.com/Ganeshsabbani/vaultiq.git
cd vaultiq
npm install
```

The on-device models aren't in this repo (GitHub blocks files over 100MB, and they don't belong in git anyway). Download the two GGUF files below and place them in `android/app/src/main/assets/models/`:

| File | Approx. size | Purpose |
|---|---|---|
| `Llama-3.2-1B-Instruct-Q4_K_M.gguf` | ~800MB | Chat, extraction, query parsing |
| `all-MiniLM-L6-v2.Q4_K_M.gguf` | ~21MB | Text embeddings for vector search |

Both are standard Q4_K_M-quantized GGUF builds, available on Hugging Face.

Then build and run on a connected device:

```bash
npx react-native start
npx react-native run-android
```

The app extracts both models from its bundled assets into app storage on first launch — this can take a moment.

## Project structure

```
src/
├── components/        # DocumentReviewModal, ChatDocumentResults, BottomNavBar, ...
├── database/           # VectorDatabase.ts — customers, documents, embeddings, audit log
├── screens/             # HomeScreen, ChatView, CustomerListView, CustomerDetailView, LockScreen
├── services/            # LlamaService, OCRService, SecurityService, ModelManager, DocumentService
└── utils/                # shareDocuments.ts
patches/                # patch-package fixes for native module bugs
android/ · ios/         # native platform projects
```

## Honest scope

This started from a broader pitch that included Meta's ExecuTorch runtime and Whisper-based voice retrieval. Here's the current, accurate state:

| Capability | Status |
|---|---|
| Offline-first, on-device OCR + LLM extraction | ✅ Shipped |
| SQLite-Vec semantic search + metadata filtering | ✅ Shipped |
| Multi-customer data model, list/detail UI | ✅ Shipped |
| Chat-based natural-language retrieval | ✅ Shipped |
| PIN lock, auto-lock, audit log | ✅ Shipped |
| Native file sharing | ✅ Shipped |
| Llama 3.2 on **ExecuTorch** | ⏳ Runs on `llama.cpp` (via `llama.rn`) instead — a runtime swap, not yet done |
| Voice retrieval (Whisper) | ⏳ Not built — scoped for after the text pipeline stabilized |
| Database encryption at rest | ⏳ Deferred — combining `sqlite-vec` with SQLCipher is untested territory |

## License

MIT
