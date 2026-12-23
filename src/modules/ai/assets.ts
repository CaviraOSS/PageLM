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
  const visible = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (visible.length < 30) return false;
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
  if (controls.length < 2 || !meaningful.length) return false;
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
export const interactive_html_relevant = (html: string, context: string) => {
  const topic = html_terms(context);
  if (!topic.size) return true;
  const body = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const own = html_terms(body);
  for (const term of own) if (topic.has(term)) return true;
  return false;
};

const generic_html_title = /^(?:interactive(?:\s+(?:example|demo|widget|activity|visuali[sz]ation))?|example|demo|widget|visuali[sz]ation|simulation|calculator|mini[- ]?app|activity|explore|explorer)$/i;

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

const resolve_block = (block: loose_block, assets: research_assets, context = ''): loose_block | null => {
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
    if (context && !interactive_html_relevant(`${title} ${caption} ${html}`, context)) return null;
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
