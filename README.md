# Privacy PDF Studio

An **offline-first** PDF, Image, and Office utility suite built as a Progressive Web App (PWA) where all document processing runs 100% locally in your browser with zero file uploads, paired with an optional backend service for downloading YouTube, Facebook, and Instagram Reels media.

---

## Features

### 100% Offline-First Browser Tools (No Server Uploads)
- **Combine Images & PDFs → PDF:** Mix JPG, PNG, WebP images and PDF files together in any order without converting twice.
- **JPG to PDF:** Configure page size (`A4`, `US Letter`, `Fit to Image Size`), orientation (`Portrait`, `Landscape`, `Auto`), margins (`None`, `10px`, `20px`), and image quality compression.
- **Merge PDF:** Combine multiple PDFs in custom order.
- **Split PDF:** Extract page ranges, split every *N* pages, or extract all pages into a `.zip`.
- **PDF to JPG / PDF to PNG:** Render PDF pages at selectable DPI/quality with previews and `.zip` batch download.
- **Unlock PDF:** Decrypt password-protected PDFs locally when you enter the password (or strip owner restrictions).
- **Compress PDF:** Reduce PDF file size locally with Low / Medium / High presets and before/after size comparison.
- **Compress Image:** Batch compress JPG, PNG, and WebP images with custom quality and max dimensions.
- **Excel to PDF:** Convert `.xlsx`, `.xls`, and `.csv` spreadsheets into paginated PDF tables.
- **Word to PDF:** Convert `.docx` documents into PDFs in the browser.
- **PDF to Excel:** Extract tabular text from PDFs into `.xlsx` workbooks.
- **PDF to Word:** Extract text and headings from PDFs into editable `.docx` files.

### Server-Side Media Downloader (Requires Internet & Backend)
- **Video & MP3 Downloader:** Fetch metadata and download MP4 videos (`360p`–`1080p`) or MP3 audio (`128k`–`320k`) from YouTube, Facebook, and Instagram Reels via `yt-dlp` + `ffmpeg`.

---

## Monorepo Structure

```text
.
├── apps/
│   ├── web/         # Vite + React + TypeScript + Tailwind CSS + PWA (Vercel)
│   └── server/      # Node.js + Express + yt-dlp + ffmpeg Docker API (Render)
├── package.json
├── pnpm-workspace.yaml
├── render.yaml
└── vercel.json
```

---

## Local Development

**Prerequisites:**
- Node.js `>= 22` (LTS)
- `pnpm` `>= 10`
- *(Optional, only for `apps/server`)* `yt-dlp` and `ffmpeg` on your `PATH`, or Docker.

```bash
# 1. Install dependencies
pnpm install

# 2. Run the offline-first frontend
pnpm dev:web

# 3. (Optional) Run the media downloader backend
pnpm dev:server
```

Copy `apps/web/.env.example` to `apps/web/.env` if you want to customize `VITE_API_URL` locally (defaults to `http://localhost:3001`).

### Production Build

```bash
pnpm build
```

---

## Deployment

### 1. Backend on Render (`apps/server`)
1. Push this repository to GitHub.
2. On Render, create a **Blueprint** (using `render.yaml`) or a **Docker Web Service** pointing to `apps/server/Dockerfile`.
3. Set the **`ALLOWED_ORIGINS`** environment variable in the Render Dashboard to your frontend URL(s) (comma-separated, e.g. `https://your-domain.com,https://your-app.vercel.app`).
4. Copy your deployed Render service URL.

### 2. Frontend on Vercel (`apps/web`)
1. Import the repository in Vercel (`vercel.json` is preconfigured).
2. Add the environment variable **`VITE_API_URL`** set to your Render backend URL.
3. Deploy and attach your custom domain.
