import type { research_result } from '../web/research.ts';

export type resolved_image = {
  imageId: string; src: string; alt: string; caption: string;
  credit?: string; license?: string; licenseUrl?: string; sourceUrl?: string;
};
export type research_assets = { images: Map<string, resolved_image>; sources: { title: string; url: string }[] };

export const empty_assets = (): research_assets => ({ images: new Map(), sources: [] });

const forbidden_html_tag = /<\s*\/?\s*(?:iframe|object|embed|base|form|link|meta)\b/i;
const external_attr = /(?:src|href|action|poster|xlink:href)\s*=\s*["']?\s*(?:https?:)?\/\//i;
const css_external = /@import|url\s*\(\s*["']?\s*(?:https?:)?\/\//i;
const script_src = /<\s*script\b[^>]*\bsrc\s*=/i;
const unsafe_url = /(?:href|src|action|poster|formaction)\s*=\s*["']?\s*(?:javascript:|data:text\/html|srcdoc\b)/i;
export const interactive_html_safe = (html: string) => html.length <= 49152 && !forbidden_html_tag.test(html) && !script_src.test(html) && !external_attr.test(html) && !css_external.test(html) && !unsafe_url.test(html);

// Weak models often emit static cards or decorative buttons. Keep only widgets
// with real controls, scripted state and live feedback; otherwise drop the block.
export const interactive_html_quality = (html: string) => {
  if (html.length < 600) return false;
  if (/\blorem ipsum\b|\bsetInterval\s*\(|\b(?:alert|confirm|prompt)\s*\(/i.test(html)) return false;
  const visible = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (visible.length < 80) return false;
  if (/\b(?:lorem ipsum|placeholder|dummy text|sample text|todo|your (?:answer|text) here|foo bar)\b/i.test(visible)) return false;
  const scripts = html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/gi) || [];
  if (!scripts.length) return false;
  const script_body = scripts.join(' ').replace(/<\/?script\b[^>]*>/gi, '').trim();
  if (script_body.length < 120) return false;
  const controls = html.match(/<(?:input|select|textarea)\b[^>]*>|<button\b[^>]*>[\s\S]*?<\/button>/gi) || [];
  const meaningful = controls.filter(control => {
    if (/^<input/i.test(control) && /\btype\s*=\s*["']?hidden/i.test(control)) return false;
    if (/^<button/i.test(control) && /^<button[^>]*>\s*(?:reset|clear|restart|undo)\b/i.test(control)) return false;
    return true;
  });
  if (controls.length < 2 || meaningful.length < 2) return false;
  const handles_events = /addEventListener\s*\(|\bon(?:click|input|change|submit|keydown|keyup|pointerdown|pointermove|mousedown|mousemove|mouseup)\s*=/i.test(html);
  if (!handles_events) return false;
  const live_feedback = /<output\b|aria-live\s*=|\btextContent\s*=|\binnerHTML\s*=|\binnerText\s*=|\.value\s*=(?!=)/i.test(html);
  return live_feedback;
};

const html_stop_words = new Set('about above after again also among and any are because been before being between both but can could did does doing down during each explain from further have having here how into its itself just lesson more most only other our out over own same should show some such than that the their them then there these they this those through too under until very was were what when where which while who why will with would your interactive example demo widget value change step number time start stop play drag move click button reset result total current next back first second one two'.split(' '));
const html_terms = (value: string) => new Set((value.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || [])
  .filter(word => !html_stop_words.has(word))
  .map(word => word.length > 4 ? word.replace(/(?:ing|ed|es|s)$/, '') : word)
  .filter(word => word.length >= 3));
export const interactive_html_relevant = (html: string, context: string, title = '') => {
  const topic = html_terms(context);
  if (!topic.size) return true;
  if (title.trim()) {
    const heading = html_terms(title);
    let title_matches = false;
    for (const term of heading) if (topic.has(term)) { title_matches = true; break; }
    if (!title_matches) return false;
  }
  const body = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const own = html_terms(`${title} ${body}`);
  let matches = 0;
  for (const term of own) if (topic.has(term)) { matches++; if (matches >= Math.min(2, topic.size)) return true; }
  return false;
};

const generic_html_title = /^(?:interactive(?:\b.*)?|example|demo|widget|visuali[sz]ation|simulation|calculator|mini[- ]?app|activity|explore|explorer|playground|tool|visuali[sz]er|(?:concept|idea|topic|parameter|generic)\s+(?:explorer|exploration|visuali[sz]er|playground|tool|demo)|[a-z][\w -]{1,30}\s+(?:explorer|playground|visuali[sz]er|tool))$/i;

export const research_assets_from = (research: research_result | null | undefined): research_assets => {
  if (!research) return empty_assets();
  const images = new Map<string, resolved_image>();
  for (const image of research.images) {
    images.set(image.refId, {
      imageId: image.refId, src: `/api/v1/media/${image.id}.${image.mime === 'image/png' ? 'png' : 'jpg'}`,
      alt: (image.title || image.description || 'Reference image').slice(0, 300),
      caption: (image.title || image.description || 'Reference image').slice(0, 500),
      credit: image.credit.slice(0, 500), license: image.license.slice(0, 200),
      licenseUrl: image.licenseUrl.slice(0, 1000), sourceUrl: image.sourceUrl.slice(0, 1000)
    });
  }
  return {
    images,
    sources: research.sources.slice(0, 8).map(source => ({ title: source.title.slice(0, 300), url: source.url.slice(0, 1000) }))
  };
};

type loose_block = { type: string; [key: string]: unknown };

export const resolve_block = (block: loose_block, assets: research_assets, context = ''): loose_block | null => {
  if (block.type === 'image') {
    const asset = assets.images.get(String(block.imageId || ''));
    if (asset) {
      const caption = typeof block.caption === 'string' && block.caption.trim() ? block.caption.trim().slice(0, 500) : asset.caption;
      return { ...block, ...asset, type: 'image', caption };
    }
    const caption = typeof block.caption === 'string' ? block.caption.trim().slice(0, 2000) : '';
    return caption ? { type: 'paragraph', text: caption } : null;
  }
  if (block.type === 'html') {
    const html = typeof block.html === 'string' ? block.html : '';
    const title = typeof block.title === 'string' ? block.title.trim() : '';
    const caption = typeof block.caption === 'string' ? block.caption.trim() : '';
    if (!title || title.length < 4 || generic_html_title.test(title)) return null;
    if (!interactive_html_safe(html) || !interactive_html_quality(html)) return null;
    if (context && !interactive_html_relevant(`${caption} ${html}`, context, title)) return null;
    return block;
  }
  return block;
};

export const resolve_blocks = <B extends loose_block>(blocks: B[], assets: research_assets, context = ''): B[] => {
  const resolved: B[] = [];
  let html_count = 0;
  for (const block of blocks) {
    if (block.type === 'html' && html_count >= 1) continue;
    const next = resolve_block(block, assets, context);
    if (next) {
      if (next.type === 'html') html_count++;
      resolved.push(next as B);
    }
  }
  return resolved;
};

export const resolve_sections = <S extends { blocks: loose_block[] }>(sections: S[], assets: research_assets, context = ''): S[] => {
  const output: S[] = [];
  for (const section of sections) {
    const blocks = resolve_blocks(section.blocks, assets, context);
    if (blocks.length) output.push({ ...section, blocks });
  }
  return output;
};

const html_escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string));
const script_json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

// Deterministic fallback for lessons whose model omitted a usable interactive block.
// It is built only from the lesson's own questions and terms, so it stays relevant.
export const lesson_recall_html = (input: { title: string; intro: string; terms: string[]; prompts: { question: string; answer: string }[]; points?: string[] }) => {
  const title = (input.title.trim() || 'Lesson').slice(0, 120);
  const points = input.points || [];
  const prompts = input.prompts.filter(item => item.question.trim() && item.answer.trim()).slice(0, 8);
  if (!prompts.length) {
    for (const term of input.terms.slice(0, 8)) {
      const lowered = term.toLowerCase();
      const support = [input.intro, ...points].find(text => text.toLowerCase().includes(lowered)) || input.intro || `Review how ${term} connects to ${title}.`;
      prompts.push({ question: `What does ${term} mean in this lesson?`, answer: support.slice(0, 600) });
    }
  }
  for (const term of input.terms.slice(0, 6)) {
    if (prompts.some(item => item.question.toLowerCase().includes(term.toLowerCase()))) continue;
    const support = [input.intro, ...points].find(text => text.toLowerCase().includes(term.toLowerCase()));
    if (support) prompts.push({ question: `How does ${term} connect to ${title}?`, answer: support.slice(0, 600) });
  }
  if (!prompts.length) prompts.push({ question: `What is the main idea of ${title}?`, answer: (input.intro || title).slice(0, 600) });
  const cards = prompts.slice(0, 10).map(item => ({ q: item.question.slice(0, 500), a: item.answer.slice(0, 1200) }));
  return `<section class="recall-explorer" aria-label="${html_escape(title)} recall deck">
<style>
.recall-explorer{display:grid;gap:12px;font:14px/1.55 Inter,system-ui,sans-serif;color:#e8e8e8}
.recall-explorer h3{margin:0;font-size:17px;letter-spacing:-.03em;color:#f4f4f4}
.recall-explorer p{margin:0;color:#a7a7a7;font-size:13px}
.recall-explorer .re-panel{border:1px solid #ffffff1c;border-radius:10px;background:#050505;padding:15px;display:grid;gap:12px}
.recall-explorer .re-row{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;color:#9a9a9a}
.recall-explorer .re-question{font-size:16px;font-weight:600;line-height:1.45;min-height:46px;color:#f0f0f0;margin:0}
.recall-explorer .re-answer{font-size:14px;line-height:1.6;color:#cfd6e6;margin:0;padding-top:2px}
.recall-explorer .re-actions{display:flex;gap:8px;flex-wrap:wrap}
.recall-explorer button{min-height:36px;padding:7px 13px;border-radius:8px;border:1px solid #ffffff29;background:#050505;color:#ededed;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.recall-explorer button:hover{border-color:#ffffff55;background:#0d0d0d}
.recall-explorer button.primary{background:#e8e8e5;border-color:transparent;color:#0a0a0a}
.recall-explorer button.primary:hover{background:#fff}
</style>
<div><h3>${html_escape(title)} — step-through recall</h3><p>Step through the key questions from this lesson, reveal each answer, then try it again from memory.</p></div>
<div class="re-panel">
<div class="re-row"><span>Lesson recall deck</span><output id="re-progress" aria-live="polite">1 / ${cards.length}</output></div>
<p class="re-question" id="re-question">${html_escape(cards[0].q)}</p>
<p class="re-answer" id="re-answer" hidden>${html_escape(cards[0].a)}</p>
<div class="re-actions">
<button id="re-prev" type="button">Previous</button>
<button id="re-reveal" type="button" class="primary">Reveal answer</button>
<button id="re-next" type="button">Next</button>
<button id="re-reset" type="button">Reset</button>
</div>
</div>
<script>(() => {
const cards = ${script_json(cards)};
let index = 0, revealed = false;
const question = document.getElementById('re-question'), answer = document.getElementById('re-answer');
const progress = document.getElementById('re-progress'), reveal = document.getElementById('re-reveal');
const render = () => {
  const card = cards[index];
  question.textContent = card.q;
  answer.textContent = card.a;
  answer.hidden = !revealed;
  reveal.textContent = revealed ? 'Hide answer' : 'Reveal answer';
  reveal.setAttribute('aria-expanded', String(revealed));
  progress.textContent = (index + 1) + ' / ' + cards.length;
};
document.getElementById('re-prev').addEventListener('click', () => { index = (index - 1 + cards.length) % cards.length; revealed = false; render(); });
document.getElementById('re-next').addEventListener('click', () => { index = (index + 1) % cards.length; revealed = false; render(); });
reveal.addEventListener('click', () => { revealed = !revealed; render(); });
document.getElementById('re-reset').addEventListener('click', () => { index = 0; revealed = false; render(); });
render();
})();</script>
</section>`;
};
