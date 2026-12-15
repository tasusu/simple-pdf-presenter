# Simple PDF Presenter

Present PDF slides in your browser, follow links to appendix slides, and draw on each page. Simple PDF Presenter uses [PDF.js](https://mozilla.github.io/pdf.js/) to render PDFs and [Drauu](https://github.com/made-in-common/drauu) for annotations. It works with Beamer presentations and other PDFs.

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

Reload the page with **F5** to return to the same slide. The URL fragment contains the filename, file ID, and page number. The browser stores up to five recent PDFs in IndexedDB for the same origin, including the port. Sharing the URL does not transfer the PDF to another device. Clearing site data removes saved PDFs.

## Run locally

Tested with Node.js 24.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173/`. Restart the development server to include recent changes in the offline build.

For production, run `npm run build` and serve the contents of `dist/` at the root of an HTTPS site. Run `npm run preview` to preview the build locally, usually at `http://localhost:4173/`.

## Install and use offline

1. Open the HTTPS site or localhost in Chrome or Edge with the Web Install API (`navigator.install()`) enabled.
2. Wait for **Ready for offline use.** The browser saves the app and PDF.js resources, including character maps for Japanese PDFs.
3. Click **Install** in the header and confirm the browser prompt.
4. Launch **Simple PDF Presenter** from your device’s app list. You can now stop the local server and open PDFs offline.

The Install button appears after offline setup finishes. It stays hidden in the standalone window and in browsers without the API. If you clear site data, reconnect and open the site again to restore offline access.

To update an existing local installation, start the updated server on the original host and port. Open the app and allow the new files to download. If the old version persists, close all app windows and tabs, then reopen the app.

## Regression tests

Use Python 3, Playwright, and Chromium. The tests use Chromium on your PATH if available, or the browser installed by Playwright. The link history test also requires TeX Live with Beamer and `pdflatex`.

```sh
python -m pip install playwright
python -m playwright install chromium
npm run build
python tests/link_history.py
python tests/offline.py
```

The link history test compiles `tests/appendix.tex` in a temporary directory and checks navigation in the production build. The offline test stops the development and preview servers in turn, restarts Chromium with the same temporary profile, and verifies that PDFs still open.
