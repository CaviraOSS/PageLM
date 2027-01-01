# PageLM Web Clipper

Clip webpages or selected text into PageLM Sources.

## Browser extension (Chrome / Edge / Chromium, Manifest V3)

1. Download this folder (`manifest.json`, `popup.html`, `popup.js`).
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the folder.
3. Click the PageLM Web Clipper toolbar icon, enter your PageLM address (for example `http://localhost:3000`), and press **Clip to PageLM**.
4. PageLM opens `/workspace/sources?clip=...` with a clip preview. Review the text and choose a notebook, then press **Save clip** to store it in your library.

The clip link carries the page title, URL, selection (or up to 5,000 characters of readable page text). For full-length articles use **Import from URL** in the PageLM library workspace, which runs the SSRF-safe article extractor.

## Bookmarklet

Copy the line in `bookmarklet.txt`, replace `PAGELM_ORIGIN` with your PageLM origin (for example `http://localhost:3000`), and save it as a browser bookmark URL. Clicking it opens the same clip preview in PageLM.
