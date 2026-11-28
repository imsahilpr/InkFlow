# InkFlow — Handwriting Studio

InkFlow is a local-first writing workspace built with React, TypeScript, Vite, and CSS. It turns assignment text into notebook-style pages using an imported handwriting font or locally saved handwriting glyph images. InkFlow has no account, backend, cloud database, or paid API.

## Run locally

Use Node.js 20.19+ or 22.12+ with npm.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Stop the development server with **Ctrl+C**.

## Build and test

```sh
npm run build
npm test
```

`npm run build` type-checks the app and creates production assets in `dist/`. `npm test` runs the built-in font, renderer, PDF, IndexedDB, handwriting image, and backup checks. The test command requires Node.js 22.6+ for built-in TypeScript stripping. To inspect a production build locally, run `npm run preview`.

## Deploy to GitHub Pages

The repository includes `.github/workflows/deploy.yml`. After the workflow is enabled in the repository's **Settings → Pages** with **GitHub Actions** as the source, pushes to `main` run tests, build the static site, and deploy only `dist/`. The Vite base path is taken from the repository name in GitHub Actions, so project-page assets work under `https://<owner>.github.io/<repository>/`. Local development keeps the `/` base path.

InkFlow uses view-state navigation rather than URL routes. Refreshing the deployed site returns to the dashboard, which reloads saved assignments from that browser's IndexedDB. No assignment, font, glyph, backup, or localStorage data is read by the build or included in the Pages artifact. `.gitignore` excludes generated build files, local fonts, environment files, and exported InkFlow backups from normal Git commits.

## Features

### Workspace and Studio

- Create, edit, save, reopen, and remove assignments.
- Adjust paper type, margins, font size, line spacing, repeatable handwriting variation, and writing source. Choose Classic Ruled, Assignment Sheet, Plain, Graph, or Dotted; older assignments retain their original paper appearance.
- Use the `⌘/Ctrl+N` shortcut to start an assignment.
- Write directly on notebook paper with automatic pagination. Live pages, generated images, and PDFs share the same Canvas layout renderer.

### Font library

- `public/fonts/MyHandwriting.ttf` is bundled with InkFlow, registered through the same local browser font-loading path, listed as **MyHandwriting**, and selected by default for new assignments. It is served from Vite's configured base path, including GitHub Pages repository paths. It is app-shipped and is not copied into local backups or IndexedDB.
- Import genuine `.ttf` or `.otf` files up to 50 MB. InkFlow checks SFNT structure and asks the browser to parse the font before saving it.
- Read family, full name, style, and weight metadata when available. Font bytes and metadata stay in local IndexedDB.
- Preview a font with custom text, select it in Studio, use it for Canvas rendering and PDF export, or remove it from the library.
- Duplicate imports are detected by SHA-256. Font-mode rendering uses shaped text runs to preserve browser kerning, advances, spacing, and available character support.

### My Handwriting

- Import PNG/JPEG reference sheets up to 15 MB and 24 megapixels each.
- Crop individual characters and save local bitmap samples. A glyph crop is limited to 4 megapixels.
- Save multiple samples for a character. Personal mode uses these samples and falls back to the selected font for missing characters.
- This feature does not generate or install TTF files.

### PDF export

- Export every page or selected page numbers/ranges as one combined PDF. The PDF keeps the assignment paper dimensions and uses a fixed print-quality resolution.
- Save in Image Output to generate and preview all PNG or JPG pages immediately. The output gallery supports individual downloads, page selection, regeneration, removal, and ZIP download. Image exports show a simple High Quality label.
- Pages use the shared Canvas renderer, including paper type, assignment headers and signature footer, margins, handwriting, and page decorations. PDF text is rasterized and is therefore not selectable/searchable.
- Page canvases are encoded and released one at a time. A generated image gallery is limited to 400 MB, and standard ZIP archives have a 4 GB size limit.

### Local backup

- Settings can download or restore a JSON backup containing assignments, fonts, handwriting sheets, and glyph samples.
- Restore validates font data and merges records by ID in one IndexedDB transaction. Records not in the backup remain on the device.
- A backup can contain up to 100 MB of font and image bytes and produce a JSON file up to 140 MB. Keep backup files somewhere secure because they contain private writing and font data.

## Local data and browser support

- Assignments, imported fonts, reference sheets, glyph images, and appearance preference are stored locally in the browser. They are not sent to a server.
- Local data belongs to that browser profile and device. Clearing site data removes it; a downloaded backup is the recovery copy.
- InkFlow requires a modern browser with IndexedDB, Canvas 2D, the FontFace API, Blob/File APIs, and base64 helpers. Image decoding uses `createImageBitmap` when available and an image-element fallback otherwise.
- Browser font parsing and character fallback can vary by browser. Unsupported characters use the browser's normal fallback font.

## Current phase

Phases A–F are implemented. Phase F refines the notebook paper, fixes the writing boundary at the red margin line, standardizes image and PDF exports at a fixed print-quality resolution, and keeps PDF page dimensions matched to each assignment. The app remains local-only.
