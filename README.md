# Simple PDF Presenter

**Simple PDF presenter** is a lightweight presentation tool designed for PDF presentation such as beamer. It uses [PDF.js](https://mozilla.github.io/pdf.js/) to render PDFs and [Drauu](https://github.com/made-in-common/drauu) for annotations.
You can try it on demo site and can even install it as offline web app.
The code is written by OpenAI codex.

## Features
- hand drawing (pen and highlighter) on each page
- follow PDF hyperlinks
- Surface pen eraser support
- thumbnail overview for quick navigation
- installable as offline app
- Japanese font support

## Open a PDF

Drop a PDF into the dashed box or click **Choose file**. To switch presentations, click **Open PDF** or drop another file onto the window. The browser processes files locally. Password-protected PDFs are unsupported.

Press **F** to present in full screen. Move the pointer to reveal the toolbar.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| ← / → | Previous or next page |
| Alt + ← / Alt + → | Go back or forward in link history |
| F | Toggle full screen |
| G | Toggle the slide overview. Click a thumbnail to jump to a slide or press Esc to close it. |
| V | Switch to the pointer to follow PDF links |
| P | Draw with the pen |
| H | Highlight text. The highlighter defaults to yellow and uses eight times the pen width at 40% opacity. |
| E | Erase entire strokes |
| Ctrl + Z or ⌘ + Z | Undo the last annotation change on this page |

### Follow links and return from the appendix

Links work only in pointer mode. Click or tap an internal link to jump to a slide. External HTTP and HTTPS links open in a new tab. You can draw, highlight, or erase over a link without opening it.

If a link takes you from page 2 to page 20, press **Alt + ←** to return to page 2 and **Alt + →** to revisit page 20. The toolbar arrows and PDF buttons with `GoBack` and `GoForward` actions use the same history.

Page turns and thumbnail jumps do not add history entries. If you move from page 20 to page 19 with **←**, going back still returns you to page 2. Going forward then takes you to page 19. Following a new link after going back clears the forward history. Reloading the same tab preserves link history. Opening another PDF resets it.

### Annotate slides

Annotations stay on their pages as you present and appear in the slide overview. **Reloading or switching files clears annotations.** The original PDF stays unchanged.

Touch the screen with the eraser end of a Surface Pen to erase strokes temporarily. Lift it to restore the previous tool, color, width, and opacity. This requires a browser that recognizes the eraser end.

### Restore a presentation

Reload the page with **F5** to return to the same slide. The URL fragment contains the filename, file ID, and page number. The browser stores up to five recent PDFs in IndexedDB for the same origin (including the port) and deployment path. Sharing the URL does not transfer the PDF to another device. Clearing site data removes saved PDFs.

## Install and use offline

1. Open the HTTPS site or localhost in Chrome or Edge with the Web Install API (`navigator.install()`) enabled.
2. Wait for **Ready for offline use.** The browser saves the app and PDF.js resources, including character maps for Japanese PDFs.
3. Click **Install** in the header and confirm the browser prompt.
4. Launch **Simple PDF Presenter** from your device’s app list. You can now stop the local server and open PDFs offline.

The Install button appears after offline setup finishes. It stays hidden in the standalone window and in browsers without the API. If you clear site data, reconnect and open the site again to restore offline access.

To update an existing local installation, start the updated server on the original host and port. Open the app and allow the new files to download. If the old version persists, close all app windows and tabs, then reopen the app.

## Run locally

Tested with Node.js 24.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173/`. Restart the development server to include recent changes in the offline build.

For production, run `npm run build` and serve the contents of `dist/` at the root of an HTTPS site. Run `npm run preview` to preview the build locally, usually at `http://localhost:4173/`.

## Deploy under a subdirectory

The default base is `/`. To publish at `https://tasusu.github.io/simple-pdf-presenter/`, use the same base for the build and preview.

```sh
npm ci
npm run build -- --base /simple-pdf-presenter/
npm run preview -- --base /simple-pdf-presenter/
```

Visit `http://localhost:4173/simple-pdf-presenter/` or the address printed by Vite. For live development, run `npm run dev -- --base /simple-pdf-presenter/`. The development server builds its offline copy with the same base on startup.

Replace `/simple-pdf-presenter/` with any same-origin directory path, such as `/talks/demo/`. Include both slashes. Serve the **contents** of `dist/` at that path, with `index.html`, `sw.js`, and `manifest.webmanifest` directly inside it. Rebuild when the path changes. Use HTTPS or localhost for service workers and installation.

Each path has a separate app ID, service worker scope, static cache, and recent PDF database. A move to a new path creates a separate installation. Existing root installations keep their saved PDFs. Paths on the same origin share browser storage permissions and quota. Use separate origins for mutually untrusted sites.

### Publish a GitHub Pages project site
```sh
python -m pip install playwright reportlab
```

1. In **Settings → Pages**, select **GitHub Actions** as the source.
2. Save the workflow below as `.github/workflows/pages.yml` on the default branch. It uses the base path reported by Pages and falls back to `/` for a root site.
3. In **Actions → Publish Pages → Run workflow**, select the branch containing the release and the workflow. If the `github-pages` environment has branch restrictions, use an allowed branch.
python -B tests/subpath.py
4. Open the deployment URL. For this repository, the default project URL is `https://tasusu.github.io/simple-pdf-presenter/`. Check that the manifest, worker, and PDF.js files load under that path. After the first offline setup, close the app, disconnect, reopen it, and try a local PDF.

```yaml
The offline test covers both the root and the project path. It stubs the install API to check button visibility. The subpath test uses ReportLab to generate a PDF with a Japanese CID font. It serves three production builds on one origin, checks Chromium’s manifest and installability diagnostics, verifies cache isolation, then restarts Chromium without the server to check CMap loading and page restoration. These tests do not install an app in the operating system.

name: Publish Pages
on: workflow_dispatch
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  publish:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - uses: actions/configure-pages@v5
        id: pages
      - run: npm ci
      - run: npm run build -- --base "${PAGES_BASE%/}/"
        env:
          PAGES_BASE: ${{ steps.pages.outputs.base_path }}
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - uses: actions/deploy-pages@v4
        id: deployment
```

## Install and use offline

1. Open the HTTPS site or localhost in Chrome or Edge with the Web Install API (`navigator.install()`) enabled.
2. Wait for **Ready for offline use.** The browser saves the app and PDF.js resources, including character maps for Japanese PDFs.
3. Click **Install** in the header and confirm the browser prompt.
4. Launch **Simple PDF Presenter** from your device’s app list. You can now stop the local server and open PDFs offline.

The Install button appears after offline setup finishes. It stays hidden in the standalone window and in browsers without the API. If you clear site data, reconnect and open the site again to restore offline access.

To update an existing local installation, start the updated server on the original host, port, and path. Open the app and allow the new files to download. If the old version persists, close all app windows and tabs, then reopen the app.

## Regression tests

Use Python 3, Playwright, and Chromium. The tests use Chromium on your PATH if available, or the browser installed by Playwright. The link history test also requires TeX Live with Beamer and `pdflatex`.

```sh
python -m pip install playwright reportlab
python -m playwright install chromium
npm run build
python tests/link_history.py
python tests/offline.py
python -B tests/subpath.py
```

The link history test compiles `tests/appendix.tex` in a temporary directory and checks navigation in the production build. The offline test stops the development and preview servers in turn, restarts Chromium with the same temporary profile, and verifies that PDFs still open.

The offline test covers both the root and the project path. It stubs the install API to check button visibility. The subpath test uses ReportLab to generate a PDF with a Japanese CID font. It serves three production builds on one origin, checks Chromium’s manifest and installability diagnostics, verifies cache isolation, then restarts Chromium without the server to check CMap loading and page restoration. These tests do not install an app in the operating system.

## License

This project is licensed under the MIT License.