import type { research_result } from '../web/research.ts';
import {
  interactive_component_ids, interactive_component_by_id, interactive_config_component_ids, kit_config_ready, kit_config_text
} from './components.ts';

export type resolved_image = {
  imageId: string; src: string; alt: string; caption: string;
  credit?: string; license?: string; licenseUrl?: string; sourceUrl?: string;
};
export type research_asset_source = {
  id?: string; title: string; url: string; domain: string; snippet?: string; excerpt?: string;
};
export type research_assets = { images: Map<string, resolved_image>; sources: research_asset_source[] };

export const empty_assets = (): research_assets => ({ images: new Map(), sources: [] });

const forbidden_html_tag = /<\s*\/?\s*(?:iframe|object|embed|base|form|link|meta)\b/i;
const external_attr = /(?:src|href|action|poster|xlink:href)\s*=\s*["']?\s*(?:https?:)?\/\//i;
const css_external = /@import|url\s*\(\s*["']?\s*(?:https?:)?\/\//i;
const script_src = /<\s*script\b[^>]*\bsrc\s*=/i;
const unsafe_url = /(?:href|src|action|poster|formaction)\s*=\s*["']?\s*(?:javascript:|data:text\/html|srcdoc\b)/i;
export const interactive_html_safe = (html: string) => html.length <= 49152 && !forbidden_html_tag.test(html) && !script_src.test(html) && !external_attr.test(html) && !css_external.test(html) && !unsafe_url.test(html);

const pl_config_script = /<script\b([^>]*?(?:\bclass\s*=\s*["'][^"']*\bpl-config\b[^"']*["']|\bdata-pl-config\b)[^>]*)>([\s\S]*?)<\/script>/gi;
const kit_ids_in = (html: string) => [...html.matchAll(/\bdata-pl\s*=\s*["']([a-z0-9-]+)["']/gi)]
  .map(match => match[1]).filter(id => interactive_config_component_ids.has(id));

// The page runtime mounts any config-driven component from a JSON script inside
// its [data-pl] container. Pull those configs out so the server can validate them.
export const interactive_kit_configs = (html: string): { id: string; config: unknown; text: string }[] | null => {
  const ids = kit_ids_in(html);
  if (!ids.length) return [];
  const scripts = [...html.matchAll(pl_config_script)];
  if (scripts.length < ids.length) return null;
  const parsed: unknown[] = [];
  for (const match of scripts) {
    try { parsed.push(JSON.parse(match[2].trim())); } catch { return null; }
  }
  return ids.map((id, index) => ({ id, config: parsed[index], text: kit_config_text(parsed[index]) }));
};

// Weak models often emit static cards or decorative buttons. Keep only widgets
// with real controls, scripted state and live feedback, or substantial PageLM
// kit widgets whose runtime provides the interaction.
export const interactive_html_quality = (html: string) => {
  if (/\blorem ipsum\b|\bsetInterval\s*\(|\b(?:alert|confirm|prompt)\s*\(/i.test(html)) return false;
  const kit_ids = kit_ids_in(html);
  if (kit_ids.length) {
    if (html.length < 220) return false;
    const configs = interactive_kit_configs(html);
    if (!configs || configs.length < kit_ids.length) return false;
    const config_text = configs.map(item => item.text).join(' ');
    if (/\b(?:lorem ipsum|placeholder|dummy text|sample text|todo|your (?:answer|text) here|foo bar)\b/i.test(config_text)) return false;
    return configs.every(item => kit_config_ready(item.id, item.config));
  }
  if (html.length < 600) return false;
  const visible = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (visible.length < 80) return false;
  if (/\b(?:lorem ipsum|placeholder|dummy text|sample text|todo|your (?:answer|text) here|foo bar)\b/i.test(visible)) return false;
  const declarative = /\bdata-pl\s*=\s*["'](?:tabs|stepper|choice|reveal|hotspots)["']/i.test(html);
  if (declarative) {
    const steps = (html.match(/\bdata-step\b/gi) || []).length;
    const options = (html.match(/\bdata-option\b/gi) || []).length;
    const tabs = (html.match(/\bdata-tab\s*=/gi) || []).length;
    const panels = (html.match(/\bdata-panel\s*=/gi) || []).length;
    const hotspots = (html.match(/\bdata-hotspot\b/gi) || []).length;
    const ready = steps >= 2 || options >= 2 || (tabs >= 2 && panels >= 2) || hotspots >= 2
      || (/\bdata-pl\s*=\s*["']reveal["']/i.test(html) && /\bdata-answer\b/i.test(html));
    if (ready) return true;
  }
  const scripts = html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/gi) || [];
  if (!scripts.length) return false;
  const script_body = scripts.join(' ').replace(/<\/?script\b[^>]*>/gi, '').trim();
  const kit_api = /\bPL\.(?:plot|bars|three|ticker|bind)\s*\(/i.test(html);
  if (kit_api) {
    if (script_body.length < 40 || !/\bPL\./i.test(script_body)) return false;
  } else if (script_body.length < 120) return false;
  const controls = html.match(/<(?:input|select|textarea)\b[^>]*>|<button\b[^>]*>[\s\S]*?<\/button>/gi) || [];
  const meaningful = controls.filter(control => {
    if (/^<input/i.test(control) && /\btype\s*=\s*["']?hidden/i.test(control)) return false;
    if (/^<button/i.test(control) && /^<button[^>]*>\s*(?:reset|clear|restart|undo)\b/i.test(control)) return false;
    return true;
  });
  if (controls.length < 2 || meaningful.length < 2) return false;
  const handles_events = /addEventListener\s*\(|\bon(?:click|input|change|submit|keydown|keyup|pointerdown|pointermove|mousedown|mousemove|mouseup)\s*=|PL\.(?:bind|three|ticker)\s*\(/i.test(html);
  if (!handles_events) return false;
  const live_feedback = /<output\b|aria-live\s*=|\btextContent\s*=|\binnerHTML\s*=|\binnerText\s*=|\.value\s*=(?!=)|PL\.(?:plot|bars|three|bind)\s*\(/i.test(html);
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
  const kit_configs = interactive_kit_configs(html);
  const kit_text = Array.isArray(kit_configs) ? kit_configs.map(item => item.text).join(' ') : '';
  const own = html_terms(`${title} ${body} ${kit_text}`);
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
    sources: research.sources.slice(0, 8).map(source => {
      let domain = source.domain?.trim() || '';
      if (!domain) { try { domain = new URL(source.url).hostname; } catch {} }
      return {
        id: source.id.slice(0, 20), title: source.title.slice(0, 300), url: source.url.slice(0, 1000),
        domain: domain.slice(0, 200),
        ...(source.snippet ? { snippet: source.snippet.slice(0, 600) } : {}),
        ...(source.excerpt ? { excerpt: source.excerpt.slice(0, 1200) } : {})
      };
    })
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
export const lesson_recall_html = (input: { title: string; intro: string; terms: string[]; prompts: { question: string; answer: string }[]; points?: string[]; topic?: string }) => {
  const title = (input.title.trim() || input.topic?.trim() || 'Lesson').slice(0, 120);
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
  const items = prompts.slice(0, 10).map(item => ({ question: item.question.slice(0, 500), answer: item.answer.slice(0, 1200) }));
  if (items.length < 2) {
    const support = [input.intro, ...points].filter(Boolean).join(' ').slice(0, 1200) || `Review how the ideas in ${title} fit together.`;
    items.push({ question: `Summarize the key idea of ${title} in your own words.`, answer: support });
  }
  const topic = (input.topic || '').trim().slice(0, 300);
  const config = {
    title,
    prompt: `Review ${topic || title} by answering each question from memory, revealing the answer, and rating how well you recalled it.`,
    items
  };
  return `<section class="stack" data-pl="retrieval-practice" aria-label="${html_escape(title)} retrieval practice"><script type="application/json" class="pl-config">${script_json(config)}</script></section>`;
};
