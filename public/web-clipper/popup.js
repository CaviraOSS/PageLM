const baseInput = document.getElementById('baseUrl');
const status = document.getElementById('status');
const clipButton = document.getElementById('clip');
const selectionButton = document.getElementById('clipSelection');
const MAX_CLIP_CHARS = 5000;

const setStatus = (message, error = false) => {
  status.textContent = message;
  status.className = error ? 'status error' : 'status';
};

const normalizeBase = raw => {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) throw new Error('Enter your PageLM address first.');
  let url;
  try { url = new URL(trimmed); } catch { throw new Error('Enter a valid http(s) PageLM address.'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('PageLM address must use http or https.');
  return trimmed;
};

const restore = async () => {
  const stored = await chrome.storage.local.get('pagelmBaseUrl');
  baseInput.value = typeof stored.pagelmBaseUrl === 'string' ? stored.pagelmBaseUrl : '';
};

const pageExtract = () => {
  const selection = (window.getSelection?.().toString() || '').trim();
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script, style, noscript, svg, canvas, iframe, nav, footer, aside').forEach(node => node.remove());
  const text = (clone.innerText || clone.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return {
    title: (document.title || '').trim(),
    url: location.href,
    selection,
    text,
  };
};

const clip = async (preferSelection) => {
  clipButton.disabled = true;
  selectionButton.disabled = true;
  try {
    const base = normalizeBase(baseInput.value);
    await chrome.storage.local.set({ pagelmBaseUrl: base });
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || typeof tab.id !== 'number') throw new Error('No active tab to clip.');
    const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: pageExtract });
    const page = results && results[0] && results[0].result;
    if (!page) throw new Error('Could not read this page.');
    const chosen = preferSelection && page.selection ? page.selection : (page.selection || page.text || '');
    const text = chosen.slice(0, MAX_CLIP_CHARS);
    if (!text.trim()) throw new Error('This page has no readable text to clip.');
    const payload = { title: (page.title || 'Web clip').slice(0, 200), url: page.url, text };
    const target = new URL('/workspace/sources', base);
    target.searchParams.set('clip', JSON.stringify(payload));
    await chrome.tabs.create({ url: target.toString() });
    setStatus('Opened PageLM with the clip preview.');
    window.close();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Could not clip this page.', true);
  } finally {
    clipButton.disabled = false;
    selectionButton.disabled = false;
  }
};

clipButton.addEventListener('click', () => { void clip(false); });
selectionButton.addEventListener('click', () => { void clip(true); });
void restore();
