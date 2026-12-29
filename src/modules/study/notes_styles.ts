// Catalog of selectable SmartNotes PDF component styles.
// Every style is a concrete visual system (layout, typography, panels, tables,
// callouts, charts, cover and ornament) derived from the theme palette, not a
// colour swap. The catalog is the single source of truth shared by the API,
// input validation, renderer and tests.

export type notes_style_title = 'bar' | 'underline' | 'box' | 'pill' | 'tabs' | 'center' | 'side' | 'rule' | 'highlight' | 'numbered' | 'bracket' | 'plain';
export type notes_style_panel = 'flat' | 'outline' | 'shadow' | 'double' | 'leftbar' | 'topbar' | 'corner' | 'inset' | 'stripe' | 'ticket' | 'dashed' | 'solid' | 'soft';
export type notes_style_section = 'overline' | 'band' | 'numbered' | 'rule' | 'boxed' | 'tab' | 'center' | 'split' | 'margin' | 'underline';
export type notes_style_list = 'dot' | 'dash' | 'square' | 'arrow' | 'check' | 'number' | 'diamond' | 'ring' | 'plus' | 'bar' | 'star' | 'leaf';
export type notes_style_table = 'solid' | 'outline' | 'zebra' | 'grid' | 'rules' | 'band' | 'headerbar' | 'minimal' | 'striped' | 'tabs' | 'ledger' | 'boxed';
export type notes_style_callout = 'bar' | 'box' | 'topbar' | 'banner' | 'outline' | 'tag' | 'side' | 'quote' | 'ticket' | 'stripe' | 'frame' | 'underline';
export type notes_style_card = 'grid' | 'stack' | 'mosaic' | 'list' | 'offset' | 'split' | 'columns' | 'timeline';
export type notes_style_chart = 'bars' | 'capsules' | 'blocks' | 'segments' | 'track' | 'ticks' | 'dots' | 'striped' | 'frame' | 'grid' | 'minimal' | 'bold';
export type notes_style_density = 'tight' | 'compact' | 'normal' | 'relaxed' | 'airy';
export type notes_style_scale = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type notes_style_display = 'normal' | 'upper' | 'tracked' | 'wide' | 'boxed' | 'inverse' | 'accent' | 'light';
export type notes_style_edge = 'sharp' | 'cut' | 'notch' | 'bracket' | 'tick' | 'double' | 'frame' | 'none';
export type notes_style_surface = 'paper' | 'white' | 'tinted' | 'cream' | 'cool' | 'contrast' | 'vivid' | 'muted' | 'duotone' | 'line' | 'glass' | 'warm' | 'night';
export type notes_style_cover = 'classic' | 'split' | 'band' | 'poster' | 'minimal' | 'frame' | 'grid' | 'sidebar' | 'stack' | 'arch' | 'ledger' | 'badge' | 'folio' | 'field' | 'index';
export type notes_style_decor = 'none' | 'dots' | 'grid' | 'stripes' | 'corners' | 'rail' | 'diagonal' | 'ticks' | 'frame' | 'waves' | 'stars' | 'leaves';
export type notes_style_divider = 'line' | 'double' | 'dashed' | 'dotted' | 'thick' | 'short' | 'center' | 'none' | 'slashes' | 'zigzag' | 'wave' | 'blocks';

export type notes_style_spec = {
  id: string;
  title: notes_style_title;
  panel: notes_style_panel;
  section: notes_style_section;
  list: notes_style_list;
  table: notes_style_table;
  callout: notes_style_callout;
  card: notes_style_card;
  chart: notes_style_chart;
  density: notes_style_density;
  scale: notes_style_scale;
  display: notes_style_display;
  edge: notes_style_edge;
  surface: notes_style_surface;
  cover: notes_style_cover;
  decor: notes_style_decor;
  divider: notes_style_divider;
};

export type notes_style = {
  id: string;
  name: string;
  category: string;
  description: string;
};

type style_seed = Omit<notes_style_spec, 'id'>;
type variant_def = { slug: string; name: string; description: string; patch?: Partial<style_seed> };
type category_def = { id: string; category: string; base: style_seed; variants: variant_def[] };

const seed = (overrides: Partial<style_seed> = {}): style_seed => ({
  title: 'bar',
  panel: 'outline',
  section: 'overline',
  list: 'dot',
  table: 'solid',
  callout: 'bar',
  card: 'grid',
  chart: 'bars',
  density: 'normal',
  scale: 'md',
  display: 'normal',
  edge: 'sharp',
  surface: 'paper',
  cover: 'classic',
  decor: 'none',
  divider: 'line',
  ...overrides
});

const categories: category_def[] = [
  {
    id: 'light', category: 'Light',
    base: seed({ title: 'plain', panel: 'soft', section: 'numbered', list: 'dot', table: 'zebra', callout: 'topbar', card: 'grid', chart: 'capsules', density: 'relaxed', scale: 'lg', surface: 'cool', cover: 'folio', edge: 'none', divider: 'line' }),
    variants: [
      { slug: 'daylight', name: 'Daylight', description: 'Bright pages with geometric cover art, clear section numbers and blue accents.' },
      { slug: 'field-guide', name: 'Field Guide', description: 'Warm paper, contour-line art, and serif headings inspired by field manuals.', patch: { title: 'underline', section: 'margin', list: 'check', table: 'rules', callout: 'side', card: 'timeline', chart: 'track', scale: 'md', surface: 'cream', cover: 'field', divider: 'short' } }
    ]
  },
  {
    id: 'dark', category: 'Dark',
    base: seed({ title: 'plain', panel: 'soft', section: 'split', list: 'ring', table: 'grid', callout: 'box', card: 'offset', chart: 'frame', density: 'normal', scale: 'lg', surface: 'night', cover: 'folio', edge: 'none', divider: 'short' }),
    variants: [
      { slug: 'midnight', name: 'Midnight', description: 'Deep blue pages with luminous cover art and soft accents for easier reading.' },
      { slug: 'carbon', name: 'Carbon', description: 'Charcoal reference pages with technical grid art and crisply framed headings.', patch: { title: 'side', panel: 'leftbar', section: 'margin', list: 'dash', table: 'headerbar', callout: 'side', card: 'list', chart: 'segments', density: 'compact', scale: 'md', cover: 'index', divider: 'line' } }
    ]
  },
  {
    id: 'editorial', category: 'Editorial',
    base: seed({ title: 'bar', panel: 'outline', section: 'overline', list: 'dash', table: 'solid', callout: 'bar', card: 'grid', chart: 'bars', cover: 'classic' }),
    variants: [
      { slug: 'classic', name: 'Classic', description: 'Left-bar titles, clean panels and a timeless magazine cover.' },
      { slug: 'broadsheet', name: 'Broadsheet', description: 'Double rules, flat paper panels and a ledger-style front page.', patch: { title: 'rule', panel: 'flat', section: 'rule', table: 'rules', callout: 'underline', card: 'columns', display: 'upper', divider: 'double', cover: 'ledger', decor: 'ticks' } },
      { slug: 'magazine', name: 'Magazine', description: 'Centred display titles, soft shadows and a poster cover.', patch: { title: 'center', panel: 'shadow', section: 'center', table: 'band', callout: 'quote', card: 'mosaic', chart: 'frame', scale: 'lg', cover: 'poster', decor: 'dots' } },
      { slug: 'columns', name: 'Columns', description: 'Compact split headings, outlined tables and a grid cover.', patch: { title: 'underline', panel: 'outline', section: 'split', list: 'square', table: 'outline', callout: 'side', card: 'split', chart: 'grid', density: 'compact', cover: 'grid', divider: 'short' } },
      { slug: 'folio', name: 'Folio', description: 'Boxed headings, double frames and corner-bracket ornaments.', patch: { title: 'box', panel: 'double', section: 'boxed', list: 'number', table: 'ledger', callout: 'frame', card: 'list', chart: 'minimal', edge: 'bracket', cover: 'frame', decor: 'corners' } },
      { slug: 'pullquote', name: 'Pullquote', description: 'Side titles, inset panels and tracked small caps with a sidebar cover.', patch: { title: 'side', panel: 'inset', section: 'margin', list: 'bar', table: 'minimal', callout: 'quote', card: 'offset', chart: 'ticks', display: 'tracked', cover: 'sidebar', divider: 'slashes' } },
      { slug: 'compact', name: 'Compact', description: 'Tight plain titles, dotted rules and a minimal cover for dense reading.', patch: { title: 'plain', panel: 'flat', section: 'underline', list: 'dash', table: 'zebra', callout: 'topbar', card: 'columns', chart: 'track', density: 'tight', scale: 'sm', cover: 'minimal', divider: 'dotted' } },
      { slug: 'archive', name: 'Archive', description: 'Highlighted titles, striped panels and a warm arched cover with leaf motifs.', patch: { title: 'highlight', panel: 'stripe', section: 'tab', list: 'arrow', table: 'boxed', callout: 'tag', card: 'stack', chart: 'segments', surface: 'cream', cover: 'arch', decor: 'leaves', divider: 'wave' } }
    ]
  },
  {
    id: 'academic', category: 'Academic',
    base: seed({ title: 'underline', panel: 'outline', section: 'numbered', list: 'number', table: 'outline', callout: 'box', card: 'stack', chart: 'grid', density: 'relaxed', cover: 'ledger' }),
    variants: [
      { slug: 'classic', name: 'Classic', description: 'Numbered sections, understated outlines and generous leading.' },
      { slug: 'journal', name: 'Journal', description: 'Double-ruled panels, upper-case headings and a framed ledger cover.', patch: { title: 'rule', panel: 'double', section: 'rule', list: 'dot', table: 'rules', callout: 'bar', card: 'columns', chart: 'frame', scale: 'sm', display: 'upper', cover: 'frame', divider: 'double', decor: 'ticks' } },
      { slug: 'thesis', name: 'Thesis', description: 'Centred titles, airy spacing and short dividers on cream paper.', patch: { title: 'center', panel: 'flat', section: 'center', list: 'dash', table: 'minimal', callout: 'underline', card: 'list', chart: 'minimal', density: 'airy', cover: 'classic', divider: 'short', surface: 'cream' } },
      { slug: 'lecture', name: 'Lecture', description: 'Band headings, banner callouts and a split cover for slide handouts.', patch: { title: 'bar', panel: 'leftbar', section: 'band', list: 'square', table: 'solid', callout: 'banner', card: 'grid', chart: 'bars', density: 'normal', cover: 'split', divider: 'thick', decor: 'rail' } },
      { slug: 'handout', name: 'Handout', description: 'Compact shadow cards, checkmark lists and dashed dividers.', patch: { title: 'box', panel: 'shadow', section: 'boxed', list: 'check', table: 'zebra', callout: 'tag', card: 'offset', chart: 'dots', density: 'compact', scale: 'sm', cover: 'minimal', divider: 'dashed' } },
      { slug: 'seminar', name: 'Seminar', description: 'Tabbed titles, top-bar panels and capsule charts on a sidebar cover.', patch: { title: 'tabs', panel: 'topbar', section: 'tab', list: 'ring', table: 'band', callout: 'side', card: 'split', chart: 'capsules', cover: 'sidebar', decor: 'corners' } },
      { slug: 'monograph', name: 'Monograph', description: 'Plain titles, inset frames, dotted rules and an arch cover on warm stock.', patch: { title: 'plain', panel: 'inset', section: 'margin', list: 'bar', table: 'ledger', callout: 'frame', card: 'stack', chart: 'ticks', scale: 'lg', surface: 'warm', cover: 'arch', divider: 'dotted' } },
      { slug: 'fieldnotes', name: 'Field notes', description: 'Bracketed titles, dashed panels and a zigzag timeline with leaf motifs.', patch: { title: 'bracket', panel: 'dashed', section: 'underline', list: 'arrow', table: 'striped', callout: 'ticket', card: 'timeline', chart: 'striped', density: 'tight', surface: 'tinted', cover: 'band', decor: 'leaves', divider: 'zigzag' } }
    ]
  },
  {
    id: 'swiss', category: 'Swiss',
    base: seed({ title: 'plain', panel: 'flat', section: 'underline', list: 'square', table: 'minimal', callout: 'underline', card: 'grid', chart: 'minimal', density: 'normal', surface: 'white', cover: 'minimal', divider: 'thick' }),
    variants: [
      { slug: 'classic', name: 'Classic', description: 'Plain titles, minimal tables and strong thick rules on white.' },
      { slug: 'grid', name: 'Grid', description: 'Gridded tables, outlined panels and a visible layout grid on the cover.', patch: { title: 'rule', panel: 'outline', section: 'rule', table: 'grid', callout: 'outline', card: 'columns', chart: 'grid', cover: 'grid', decor: 'grid', divider: 'line' } },
      { slug: 'bold', name: 'Bold', description: 'Upper-case highlight titles, solid panels and blocky dividers.', patch: { title: 'highlight', panel: 'solid', section: 'band', display: 'upper', list: 'bar', table: 'solid', callout: 'banner', card: 'mosaic', chart: 'bold', scale: 'lg', cover: 'poster', divider: 'blocks' } },
      { slug: 'mono', name: 'Mono', description: 'Tracked monochrome headings, tick charts and a muted ledger cover.', patch: { title: 'plain', panel: 'flat', section: 'numbered', display: 'tracked', list: 'dash', table: 'rules', callout: 'topbar', card: 'list', chart: 'ticks', surface: 'muted', cover: 'ledger', divider: 'short' } },
      { slug: 'air', name: 'Air', description: 'Airy underlines, stacked cards and a minimal cover with dot accents.', patch: { title: 'underline', panel: 'flat', section: 'overline', list: 'dot', table: 'minimal', callout: 'bar', card: 'stack', chart: 'track', density: 'airy', scale: 'sm', cover: 'minimal', decor: 'dots', divider: 'line' } },
      { slug: 'offset', name: 'Offset', description: 'Inset panels, offset cards and a split cover with a side rail.', patch: { title: 'side', panel: 'inset', section: 'split', list: 'arrow', table: 'boxed', callout: 'side', card: 'offset', chart: 'frame', density: 'compact', cover: 'split', decor: 'rail', divider: 'dashed' } },
      { slug: 'gridiron', name: 'Gridiron', description: 'Tabbed titles, ledger tables and corner brackets on a framed cover.', patch: { title: 'tabs', panel: 'double', section: 'boxed', list: 'plus', table: 'ledger', callout: 'frame', card: 'split', chart: 'segments', edge: 'bracket', cover: 'frame', decor: 'corners', divider: 'double' } },
      { slug: 'poster', name: 'Poster', description: 'Large upper-case boxed titles, shadow cards and striped cover bands.', patch: { title: 'box', panel: 'shadow', section: 'center', list: 'star', table: 'tabs', callout: 'tag', card: 'mosaic', chart: 'capsules', scale: 'xl', display: 'upper', cover: 'band', decor: 'stripes', divider: 'slashes' } }
    ]
  },
  {
    id: 'notebook', category: 'Notebook',
    base: seed({ title: 'highlight', panel: 'outline', section: 'margin', list: 'check', table: 'rules', callout: 'tag', card: 'list', chart: 'track', cover: 'classic', decor: 'dots', divider: 'dotted' }),
    variants: [
      { slug: 'lined', name: 'Lined', description: 'Highlighted titles, checklist markers and dotted notebook rules.' },
      { slug: 'cornell', name: 'Cornell', description: 'Margin notes, split headings and a two-column cover with side rail.', patch: { title: 'side', panel: 'leftbar', section: 'split', list: 'square', table: 'ledger', callout: 'side', card: 'grid', chart: 'grid', density: 'relaxed', cover: 'split', decor: 'rail', divider: 'line' } },
      { slug: 'graph', name: 'Graph', description: 'Boxed titles, gridded tables and a graph-paper cover in cool tones.', patch: { title: 'box', panel: 'outline', section: 'boxed', list: 'check', table: 'grid', callout: 'outline', card: 'mosaic', chart: 'ticks', surface: 'cool', cover: 'grid', decor: 'grid', divider: 'double' } },
      { slug: 'dotgrid', name: 'Dot grid', description: 'Flat dot bullets, compact columns and a minimal dotted cover.', patch: { title: 'plain', panel: 'flat', section: 'overline', list: 'dot', table: 'zebra', callout: 'bar', card: 'columns', chart: 'dots', scale: 'sm', cover: 'minimal', decor: 'dots', divider: 'dotted' } },
      { slug: 'sketch', name: 'Sketch', description: 'Bracketed titles, dashed sketch panels and a wavy arch cover.', patch: { title: 'bracket', panel: 'dashed', section: 'tab', list: 'arrow', table: 'striped', callout: 'quote', card: 'offset', chart: 'striped', surface: 'warm', cover: 'arch', decor: 'waves', divider: 'wave' } },
      { slug: 'planner', name: 'Planner', description: 'Tabbed titles, numbered lists and a banded timeline planner.', patch: { title: 'tabs', panel: 'topbar', section: 'band', list: 'number', table: 'tabs', callout: 'banner', card: 'timeline', chart: 'segments', density: 'compact', cover: 'ledger', decor: 'ticks', divider: 'short' } },
      { slug: 'index', name: 'Index', description: 'Numbered titles, ring bullets and corner-marked double panels.', patch: { title: 'numbered', panel: 'double', section: 'numbered', list: 'ring', table: 'outline', callout: 'frame', card: 'split', chart: 'blocks', cover: 'sidebar', decor: 'corners', divider: 'slashes' } },
      { slug: 'flashcard', name: 'Flashcard', description: 'Pill titles, shadow stacks and a badge cover with star accents.', patch: { title: 'pill', panel: 'shadow', section: 'center', list: 'star', table: 'boxed', callout: 'ticket', card: 'stack', chart: 'capsules', scale: 'lg', display: 'accent', cover: 'badge', decor: 'stars', divider: 'zigzag' } }
    ]
  },
  {
    id: 'blueprint', category: 'Blueprint',
    base: seed({ title: 'bracket', panel: 'outline', section: 'tab', list: 'arrow', table: 'grid', callout: 'frame', card: 'grid', chart: 'grid', density: 'compact', scale: 'sm', display: 'tracked', edge: 'bracket', surface: 'cool', cover: 'grid', decor: 'grid', divider: 'dashed' }),
    variants: [
      { slug: 'classic', name: 'Classic', description: 'Tracked bracketed titles, grid tables and a gridded drafting cover.' },
      { slug: 'drafting', name: 'Drafting', description: 'Double-framed panels, ledger tables and tick-marked borders.', patch: { title: 'rule', panel: 'double', section: 'numbered', list: 'dash', table: 'ledger', callout: 'box', card: 'columns', chart: 'ticks', edge: 'tick', cover: 'frame', decor: 'ticks', divider: 'double' } },
      { slug: 'schematic', name: 'Schematic', description: 'Boxed titles, left-bar panels and split layouts with corner marks.', patch: { title: 'box', panel: 'leftbar', section: 'split', list: 'square', table: 'outline', callout: 'topbar', card: 'split', chart: 'segments', scale: 'md', display: 'upper', cover: 'split', decor: 'corners', divider: 'line' } },
      { slug: 'wireframe', name: 'Wireframe', description: 'Plain dashed panels, plus markers and a sparse minimal cover.', patch: { title: 'plain', panel: 'dashed', section: 'overline', list: 'plus', table: 'rules', callout: 'ticket', card: 'stack', chart: 'dots', surface: 'white', cover: 'minimal', decor: 'rail', divider: 'dotted' } },
      { slug: 'blue-line', name: 'Blue-line', description: 'Tabs, striped panels and a banded cover on tinted blue paper.', patch: { title: 'tabs', panel: 'stripe', section: 'band', list: 'bar', table: 'striped', callout: 'stripe', card: 'offset', chart: 'capsules', density: 'normal', scale: 'md', display: 'normal', surface: 'tinted', cover: 'band', decor: 'diagonal', divider: 'thick' } },
      { slug: 'section-cut', name: 'Section cut', description: 'Numbered titles, corner panels and notch edges around an arch cover.', patch: { title: 'numbered', panel: 'corner', section: 'boxed', list: 'number', table: 'boxed', callout: 'tag', card: 'mosaic', chart: 'frame', edge: 'notch', cover: 'arch', decor: 'stars', divider: 'blocks' } },
      { slug: 'elevation', name: 'Elevation', description: 'Centred titles, shadow panels and bold charts on glass surfaces.', patch: { title: 'center', panel: 'shadow', section: 'center', list: 'diamond', table: 'tabs', callout: 'side', card: 'list', chart: 'bold', density: 'relaxed', scale: 'lg', surface: 'glass', cover: 'stack', decor: 'waves', divider: 'short' } },
      { slug: 'patent', name: 'Patent', description: 'Underlined titles, inset frames and a cream ledger cover with leaf details.', patch: { title: 'underline', panel: 'inset', section: 'margin', list: 'ring', table: 'minimal', callout: 'underline', card: 'timeline', chart: 'minimal', density: 'tight', surface: 'cream', cover: 'ledger', decor: 'leaves', divider: 'slashes' } }
    ]
  },
  {
    id: 'terminal', category: 'Terminal',
    base: seed({ title: 'bar', panel: 'flat', section: 'overline', list: 'arrow', table: 'grid', callout: 'topbar', card: 'stack', chart: 'blocks', density: 'tight', scale: 'sm', display: 'tracked', edge: 'sharp', surface: 'contrast', cover: 'ledger', decor: 'ticks', divider: 'dashed' }),
    variants: [
      { slug: 'classic', name: 'Classic', description: 'Tight tracked headings, block charts and a high-contrast ledger cover.' },
      { slug: 'green', name: 'Green', description: 'Upper-case bracketed titles, outlined panels and dotted rules.', patch: { title: 'bracket', panel: 'outline', section: 'numbered', list: 'plus', table: 'rules', callout: 'bar', card: 'list', chart: 'ticks', display: 'upper', cover: 'split', decor: 'grid', divider: 'dotted' } },
      { slug: 'amber', name: 'Amber', description: 'Warm highlight titles, double panels and a striped banded cover.', patch: { title: 'highlight', panel: 'double', section: 'tab', list: 'dash', table: 'striped', callout: 'banner', card: 'columns', chart: 'segments', density: 'normal', scale: 'md', surface: 'warm', cover: 'band', decor: 'stripes', divider: 'thick' } },
      { slug: 'split', name: 'Split', description: 'Side titles, left-bar panels and a sidebar cover with a rail.', patch: { title: 'side', panel: 'leftbar', section: 'split', list: 'square', table: 'ledger', callout: 'side', card: 'mosaic', chart: 'capsules', cover: 'sidebar', decor: 'rail', divider: 'line' } },
      { slug: 'command', name: 'Command', description: 'Tabbed titles, top-bar panels and a blocky timeline layout.', patch: { title: 'tabs', panel: 'topbar', section: 'band', list: 'number', table: 'tabs', callout: 'tag', card: 'timeline', chart: 'blocks', density: 'compact', scale: 'sm', cover: 'stack', decor: 'corners', divider: 'blocks' } },
      { slug: 'debug', name: 'Debug', description: 'Dashed panels, ticket callouts and zigzag dividers on muted stock.', patch: { title: 'box', panel: 'dashed', section: 'boxed', list: 'ring', table: 'boxed', callout: 'ticket', card: 'offset', chart: 'dots', surface: 'muted', cover: 'frame', decor: 'diagonal', divider: 'zigzag' } },
      { slug: 'log', name: 'Log', description: 'Extra-small plain titles, flat panels and dotted track charts.', patch: { title: 'plain', panel: 'flat', section: 'underline', list: 'bar', table: 'minimal', callout: 'underline', card: 'stack', chart: 'track', density: 'tight', scale: 'xs', cover: 'minimal', decor: 'none', divider: 'dotted' } },
      { slug: 'prompt', name: 'Prompt', description: 'Inverse pill titles, shadow panels and a vivid badge cover.', patch: { title: 'pill', panel: 'shadow', section: 'center', list: 'star', table: 'headerbar', callout: 'quote', card: 'grid', chart: 'bold', density: 'relaxed', scale: 'lg', display: 'inverse', surface: 'vivid', cover: 'badge', decor: 'stars', divider: 'wave' } }
    ]
  },
  {
    id: 'brutalist', category: 'Brutalist',
    base: seed({ title: 'box', panel: 'solid', section: 'band', list: 'square', table: 'headerbar', callout: 'banner', card: 'grid', chart: 'bold', density: 'compact', scale: 'lg', display: 'upper', surface: 'contrast', cover: 'poster', decor: 'stripes', divider: 'thick' }),
    variants: [
      { slug: 'classic', name: 'Classic', description: 'Loud boxed upper-case titles, solid panels and a poster cover.' },
      { slug: 'block', name: 'Block', description: 'Shadowed highlight titles, grid tables and a stacked cover.', patch: { title: 'highlight', panel: 'shadow', section: 'boxed', list: 'bar', table: 'grid', callout: 'box', card: 'mosaic', chart: 'blocks', display: 'upper', cover: 'stack', decor: 'diagonal', divider: 'blocks' } },
      { slug: 'hazard', name: 'Hazard', description: 'Tabs, striped panels and vivid diagonal bands with zigzag rules.', patch: { title: 'tabs', panel: 'stripe', section: 'tab', list: 'arrow', table: 'striped', callout: 'stripe', card: 'offset', chart: 'striped', density: 'tight', surface: 'vivid', cover: 'band', decor: 'stripes', divider: 'zigzag' } },
      { slug: 'mono', name: 'Mono', description: 'Plain titles, thin outlines and a stripped-back minimal cover.', patch: { title: 'plain', panel: 'outline', section: 'underline', list: 'dash', table: 'outline', callout: 'outline', card: 'list', chart: 'minimal', scale: 'md', display: 'normal', surface: 'white', cover: 'minimal', decor: 'none', divider: 'line' } },
      { slug: 'sticker', name: 'Sticker', description: 'Inverse pill titles, corner panels and a star-studded badge cover.', patch: { title: 'pill', panel: 'corner', section: 'center', list: 'star', table: 'tabs', callout: 'tag', card: 'split', chart: 'capsules', scale: 'xl', display: 'inverse', cover: 'badge', decor: 'stars', divider: 'wave' } },
      { slug: 'poster', name: 'Poster', description: 'Centred double frames, boxed tables and oversized cover type.', patch: { title: 'center', panel: 'double', section: 'center', list: 'plus', table: 'boxed', callout: 'frame', card: 'columns', chart: 'frame', density: 'relaxed', cover: 'poster', decor: 'corners', divider: 'double' } },
      { slug: 'zine', name: 'Zine', description: 'Dashed panels, quote callouts and a wavy arch cover in small type.', patch: { title: 'bracket', panel: 'dashed', section: 'margin', list: 'arrow', table: 'rules', callout: 'quote', card: 'timeline', chart: 'dots', density: 'tight', scale: 'sm', surface: 'paper', cover: 'arch', decor: 'waves', divider: 'slashes' } },
      { slug: 'riot', name: 'Riot', description: 'Side titles, ticket panels and a split cover on tinted paper.', patch: { title: 'side', panel: 'ticket', section: 'split', list: 'diamond', table: 'ledger', callout: 'side', card: 'stack', chart: 'segments', surface: 'tinted', cover: 'split', decor: 'ticks', divider: 'dotted' } }
    ]
  },
  {
    id: 'zine', category: 'Zine',
    base: seed({ title: 'bracket', panel: 'dashed', section: 'margin', list: 'arrow', table: 'striped', callout: 'quote', card: 'mosaic', chart: 'striped', density: 'compact', scale: 'sm', display: 'tracked', edge: 'cut', surface: 'cream', cover: 'arch', decor: 'waves', divider: 'slashes' }),
    variants: [
      { slug: 'xerox', name: 'Xerox', description: 'Tracked brackets, dashed panels and a cut-corner arched cover.' },
      { slug: 'collage', name: 'Collage', description: 'Shadow tabs, ticket callouts and a starry stacked cover.', patch: { title: 'tabs', panel: 'shadow', section: 'split', list: 'star', table: 'tabs', callout: 'ticket', card: 'offset', chart: 'segments', scale: 'md', display: 'upper', cover: 'stack', decor: 'stars', divider: 'zigzag' } },
      { slug: 'riot', name: 'Riot', description: 'Solid panels, banner callouts and an inverse poster cover.', patch: { title: 'box', panel: 'solid', section: 'band', list: 'square', table: 'headerbar', callout: 'banner', card: 'grid', chart: 'blocks', density: 'tight', scale: 'lg', display: 'inverse', surface: 'contrast', cover: 'poster', decor: 'stripes', divider: 'blocks' } },
      { slug: 'punk', name: 'Punk', description: 'Highlighted titles, striped panels and vivid diagonal split covers.', patch: { title: 'highlight', panel: 'stripe', section: 'tab', list: 'plus', table: 'grid', callout: 'stripe', card: 'columns', chart: 'bold', density: 'normal', surface: 'vivid', cover: 'split', decor: 'diagonal', divider: 'thick' } },
      { slug: 'comic', name: 'Comic', description: 'Accent pill titles, corner panels and a dotted badge cover.', patch: { title: 'pill', panel: 'corner', section: 'center', list: 'diamond', table: 'boxed', callout: 'tag', card: 'split', chart: 'frame', scale: 'lg', display: 'accent', cover: 'badge', decor: 'dots', divider: 'wave' } },
      { slug: 'stencil', name: 'Stencil', description: 'Tiny ruled titles, inset panels and tick marks on paper.', patch: { title: 'rule', panel: 'inset', section: 'numbered', list: 'bar', table: 'rules', callout: 'frame', card: 'list', chart: 'ticks', density: 'tight', scale: 'xs', surface: 'paper', cover: 'minimal', decor: 'ticks', divider: 'dashed' } },
      { slug: 'photocopy', name: 'Photocopy', description: 'Flat plain panels, outlined tables and a gridded ledger cover.', patch: { title: 'plain', panel: 'flat', section: 'underline', list: 'dash', table: 'outline', callout: 'outline', card: 'stack', chart: 'minimal', display: 'normal', surface: 'muted', cover: 'ledger', decor: 'grid', divider: 'dotted' } },
      { slug: 'cutout', name: 'Cutout', description: 'Numbered ticket panels, side callouts and a framed warm cover.', patch: { title: 'numbered', panel: 'ticket', section: 'boxed', list: 'arrow', table: 'ledger', callout: 'side', card: 'timeline', chart: 'dots', density: 'relaxed', scale: 'md', surface: 'warm', cover: 'frame', decor: 'corners', divider: 'double' } }
    ]
  },
  {
    id: 'magazine', category: 'Magazine',
    base: seed({ title: 'center', panel: 'shadow', section: 'center', list: 'dot', table: 'band', callout: 'quote', card: 'mosaic', chart: 'frame', density: 'normal', scale: 'lg', surface: 'glass', cover: 'poster', decor: 'dots', divider: 'short' }),
    variants: [
      { slug: 'glossy', name: 'Glossy', description: 'Centred titles, shadowed cards and a large poster cover on glass.' },
      { slug: 'cover', name: 'Cover', description: 'Oversized upper-case boxed titles, banner callouts and star accents.', patch: { title: 'box', panel: 'outline', section: 'band', list: 'dash', table: 'solid', callout: 'banner', card: 'grid', chart: 'bold', density: 'compact', scale: 'xl', display: 'upper', surface: 'vivid', cover: 'classic', decor: 'stars', divider: 'line' } },
      { slug: 'spread', name: 'Spread', description: 'Side titles, flat split columns and a split cover with a rail.', patch: { title: 'side', panel: 'flat', section: 'split', list: 'square', table: 'minimal', callout: 'side', card: 'split', chart: 'grid', density: 'relaxed', surface: 'paper', cover: 'split', decor: 'rail', divider: 'double' } },
      { slug: 'sidebar', name: 'Sidebar', description: 'Accent bar titles, margin sections and a sidebar cover with ticks.', patch: { title: 'bar', panel: 'leftbar', section: 'margin', list: 'number', table: 'headerbar', callout: 'tag', card: 'list', chart: 'ticks', density: 'compact', scale: 'md', display: 'accent', surface: 'white', cover: 'sidebar', decor: 'ticks', divider: 'short' } },
      { slug: 'luxe', name: 'Luxe', description: 'Tracked ruled titles, double frames and a cream arch cover.', patch: { title: 'rule', panel: 'double', section: 'boxed', list: 'ring', table: 'ledger', callout: 'frame', card: 'offset', chart: 'minimal', scale: 'lg', display: 'tracked', surface: 'cream', cover: 'arch', decor: 'leaves', divider: 'center' } },
      { slug: 'pop', name: 'Pop', description: 'Highlighted titles, solid panels and a vivid badge cover.', patch: { title: 'highlight', panel: 'solid', section: 'tab', list: 'star', table: 'tabs', callout: 'stripe', card: 'columns', chart: 'capsules', scale: 'lg', display: 'upper', surface: 'vivid', cover: 'badge', decor: 'stars', divider: 'blocks' } },
      { slug: 'lookbook', name: 'Lookbook', description: 'Airy tabbed titles, inset panels and a framed cover with corner marks.', patch: { title: 'tabs', panel: 'inset', section: 'overline', list: 'plus', table: 'zebra', callout: 'underline', card: 'stack', chart: 'striped', density: 'airy', scale: 'xl', display: 'light', surface: 'muted', cover: 'frame', decor: 'corners', divider: 'slashes' } },
      { slug: 'editorial', name: 'Editorial', description: 'Underlined shadow cards, rule sections and a banded cover.', patch: { title: 'underline', panel: 'shadow', section: 'rule', list: 'diamond', table: 'outline', callout: 'quote', card: 'mosaic', chart: 'dots', density: 'normal', scale: 'md', display: 'normal', surface: 'paper', cover: 'band', decor: 'waves', divider: 'dashed' } }
    ]
  },
  {
    id: 'botanical', category: 'Botanical',
    base: seed({ title: 'underline', panel: 'outline', section: 'tab', list: 'leaf', table: 'zebra', callout: 'tag', card: 'grid', chart: 'track', density: 'relaxed', surface: 'cream', cover: 'arch', decor: 'leaves', divider: 'wave' }),
    variants: [
      { slug: 'herbarium', name: 'Herbarium', description: 'Leaf bullets, underlined titles and an arched cream cover with foliage.' },
      { slug: 'garden', name: 'Garden', description: 'Left-bar panels, clean outlines and a classic cover with leaf details.', patch: { title: 'bar', panel: 'leftbar', section: 'overline', list: 'leaf', table: 'outline', callout: 'bar', card: 'mosaic', chart: 'grid', density: 'normal', surface: 'paper', cover: 'classic', decor: 'leaves', divider: 'line' } },
      { slug: 'meadow', name: 'Meadow', description: 'Airy centred titles, offset cards and a poster cover with starry dots.', patch: { title: 'center', panel: 'flat', section: 'center', list: 'dot', table: 'minimal', callout: 'quote', card: 'offset', chart: 'dots', density: 'airy', scale: 'sm', surface: 'tinted', cover: 'poster', decor: 'stars', divider: 'dotted' } },
      { slug: 'pressed', name: 'Pressed', description: 'Tracked boxed titles, double frames and a warm framed cover.', patch: { title: 'box', panel: 'double', section: 'boxed', list: 'ring', table: 'ledger', callout: 'frame', card: 'stack', chart: 'ticks', scale: 'sm', display: 'tracked', surface: 'warm', cover: 'frame', decor: 'corners', divider: 'double' } },
      { slug: 'terrarium', name: 'Terrarium', description: 'Accent pill titles, shadow panels and a cool badge cover with waves.', patch: { title: 'pill', panel: 'shadow', section: 'band', list: 'diamond', table: 'striped', callout: 'stripe', card: 'columns', chart: 'capsules', density: 'compact', scale: 'md', display: 'accent', surface: 'cool', cover: 'badge', decor: 'waves', divider: 'short' } },
      { slug: 'orchard', name: 'Orchard', description: 'Side titles, top-bar panels and a sidebar cover on warm paper.', patch: { title: 'side', panel: 'topbar', section: 'split', list: 'arrow', table: 'headerbar', callout: 'side', card: 'list', chart: 'segments', density: 'relaxed', scale: 'lg', surface: 'warm', cover: 'sidebar', decor: 'leaves', divider: 'thick' } },
      { slug: 'seed', name: 'Seed', description: 'Tiny numbered ticket panels, tabbed tables and a dotted ledger cover.', patch: { title: 'numbered', panel: 'ticket', section: 'numbered', list: 'plus', table: 'tabs', callout: 'ticket', card: 'timeline', chart: 'blocks', density: 'compact', scale: 'xs', surface: 'muted', cover: 'ledger', decor: 'dots', divider: 'dashed' } },
      { slug: 'forest', name: 'Forest', description: 'Upper-case ruled titles, striped panels and a stacked contrast cover.', patch: { title: 'rule', panel: 'stripe', section: 'rule', list: 'check', table: 'grid', callout: 'box', card: 'grid', chart: 'frame', scale: 'lg', display: 'upper', surface: 'contrast', cover: 'stack', decor: 'leaves', divider: 'zigzag' } }
    ]
  },
  {
    id: 'art-deco', category: 'Art Deco',
    base: seed({ title: 'rule', panel: 'double', section: 'center', list: 'diamond', table: 'ledger', callout: 'frame', card: 'columns', chart: 'frame', density: 'relaxed', display: 'tracked', edge: 'bracket', surface: 'warm', cover: 'frame', decor: 'corners', divider: 'double' }),
    variants: [
      { slug: 'gatsby', name: 'Gatsby', description: 'Tracked double-ruled titles, framed panels and corner ornaments.' },
      { slug: 'geo', name: 'Geo', description: 'Upper-case boxed titles, inset panels and bold geometric blocks.', patch: { title: 'box', panel: 'inset', section: 'band', list: 'square', table: 'grid', callout: 'topbar', card: 'mosaic', chart: 'blocks', density: 'normal', scale: 'lg', display: 'upper', surface: 'contrast', cover: 'poster', decor: 'stars', divider: 'blocks' } },
      { slug: 'gold', name: 'Gold', description: 'Accent pill titles, shadow panels and a vivid arch cover.', patch: { title: 'pill', panel: 'shadow', section: 'tab', list: 'star', table: 'band', callout: 'banner', card: 'split', chart: 'bold', scale: 'lg', display: 'accent', surface: 'vivid', cover: 'arch', decor: 'leaves', divider: 'center' } },
      { slug: 'sunburst', name: 'Sunburst', description: 'Wide centred titles, airy outline panels and a starry badge cover.', patch: { title: 'center', panel: 'outline', section: 'center', list: 'ring', table: 'tabs', callout: 'quote', card: 'grid', chart: 'capsules', density: 'airy', scale: 'xl', display: 'wide', surface: 'cream', cover: 'badge', decor: 'stars', divider: 'wave' } },
      { slug: 'marquee', name: 'Marquee', description: 'Tabbed corner panels, arrow markers and diagonal band cover.', patch: { title: 'tabs', panel: 'corner', section: 'split', list: 'arrow', table: 'headerbar', callout: 'tag', card: 'offset', chart: 'dots', density: 'compact', scale: 'md', display: 'normal', surface: 'tinted', cover: 'band', decor: 'diagonal', divider: 'slashes' } },
      { slug: 'salon', name: 'Salon', description: 'Underlined left-bar cards, margin sections and a sidebar cover.', patch: { title: 'underline', panel: 'leftbar', section: 'margin', list: 'number', table: 'outline', callout: 'side', card: 'list', chart: 'ticks', density: 'relaxed', surface: 'warm', cover: 'sidebar', decor: 'rail', divider: 'short' } },
      { slug: 'regal', name: 'Regal', description: 'Tracked highlight titles, striped panels and a cornered ledger cover.', patch: { title: 'highlight', panel: 'stripe', section: 'boxed', list: 'check', table: 'boxed', callout: 'stripe', card: 'stack', chart: 'segments', scale: 'sm', display: 'tracked', surface: 'muted', cover: 'ledger', decor: 'corners', divider: 'thick' } },
      { slug: 'jazz', name: 'Jazz', description: 'Light plain titles, flat panels and dotted rules on a minimal cover.', patch: { title: 'plain', panel: 'flat', section: 'underline', list: 'dot', table: 'minimal', callout: 'underline', card: 'timeline', chart: 'minimal', density: 'tight', scale: 'sm', display: 'light', surface: 'paper', cover: 'minimal', decor: 'waves', divider: 'dotted' } }
    ]
  },
  {
    id: 'lab', category: 'Lab',
    base: seed({ title: 'bracket', panel: 'inset', section: 'numbered', list: 'number', table: 'grid', callout: 'frame', card: 'stack', chart: 'ticks', density: 'compact', scale: 'sm', display: 'tracked', edge: 'tick', surface: 'cool', cover: 'ledger', decor: 'ticks', divider: 'dashed' }),
    variants: [
      { slug: 'notebook', name: 'Notebook', description: 'Tracked bracketed titles, tick edges and a cool ledger cover.' },
      { slug: 'report', name: 'Report', description: 'Upper-case ruled titles, double frames and corner marks on white.', patch: { title: 'rule', panel: 'double', section: 'rule', list: 'dash', table: 'ledger', callout: 'box', card: 'grid', chart: 'grid', density: 'normal', scale: 'md', display: 'upper', surface: 'white', cover: 'frame', decor: 'corners', divider: 'double' } },
      { slug: 'specimen', name: 'Specimen', description: 'Boxed left-bar panels, split sections and a gridded split cover.', patch: { title: 'box', panel: 'leftbar', section: 'split', list: 'square', table: 'outline', callout: 'tag', card: 'mosaic', chart: 'dots', scale: 'md', display: 'normal', surface: 'tinted', cover: 'split', decor: 'grid', divider: 'line' } },
      { slug: 'data', name: 'Data', description: 'Extra-small tracked tabs, striped tables and block charts.', patch: { title: 'tabs', panel: 'flat', section: 'tab', list: 'arrow', table: 'striped', callout: 'topbar', card: 'columns', chart: 'blocks', density: 'tight', scale: 'xs', display: 'tracked', surface: 'contrast', cover: 'grid', decor: 'ticks', divider: 'dotted' } },
      { slug: 'clinical', name: 'Clinical', description: 'Side titles, outlined offset cards and a sidebar cover with a rail.', patch: { title: 'side', panel: 'outline', section: 'boxed', list: 'check', table: 'band', callout: 'bar', card: 'offset', chart: 'segments', density: 'relaxed', scale: 'sm', surface: 'white', cover: 'sidebar', decor: 'rail', divider: 'thick' } },
      { slug: 'field', name: 'Field', description: 'Bracketed dashed panels, leaf markers and an arch cover on cream.', patch: { title: 'bracket', panel: 'dashed', section: 'margin', list: 'leaf', table: 'rules', callout: 'ticket', card: 'timeline', chart: 'striped', density: 'normal', scale: 'sm', surface: 'cream', cover: 'arch', decor: 'leaves', divider: 'zigzag' } },
      { slug: 'microscope', name: 'Microscope', description: 'Accent pill titles, shadow panels and a dotted glass badge cover.', patch: { title: 'pill', panel: 'shadow', section: 'center', list: 'diamond', table: 'tabs', callout: 'quote', card: 'split', chart: 'frame', density: 'compact', scale: 'md', display: 'accent', surface: 'glass', cover: 'badge', decor: 'dots', divider: 'wave' } },
      { slug: 'formula', name: 'Formula', description: 'Inverse numbered titles, banner callouts and a vivid poster cover.', patch: { title: 'numbered', panel: 'corner', section: 'band', list: 'ring', table: 'boxed', callout: 'banner', card: 'stack', chart: 'bold', density: 'relaxed', scale: 'lg', display: 'inverse', surface: 'vivid', cover: 'poster', decor: 'stars', divider: 'blocks' } }
    ]
  },
  {
    id: 'modern', category: 'Modern',
    base: seed({ title: 'bar', panel: 'shadow', section: 'overline', list: 'dot', table: 'zebra', callout: 'box', card: 'grid', chart: 'capsules', surface: 'glass', cover: 'split', decor: 'dots' }),
    variants: [
      { slug: 'saas', name: 'SaaS', description: 'Soft shadow cards, capsule charts and a split glass cover.' },
      { slug: 'dashboard', name: 'Dashboard', description: 'Compact tracked tabs, gridded tables and a grid cover.', patch: { title: 'tabs', panel: 'outline', section: 'tab', list: 'square', table: 'grid', callout: 'topbar', card: 'mosaic', chart: 'blocks', density: 'compact', scale: 'sm', display: 'tracked', surface: 'cool', cover: 'grid', decor: 'grid', divider: 'dashed' } },
      { slug: 'bento', name: 'Bento', description: 'Pill titles, corner panels and offset cards on tinted paper.', patch: { title: 'pill', panel: 'corner', section: 'band', list: 'ring', table: 'tabs', callout: 'tag', card: 'offset', chart: 'segments', density: 'relaxed', scale: 'md', surface: 'tinted', cover: 'stack', decor: 'corners', divider: 'short' } },
      { slug: 'pill', name: 'Pill', description: 'Airy accent pill titles, columns and a minimal wavy cover.', patch: { title: 'pill', panel: 'shadow', section: 'center', list: 'plus', table: 'minimal', callout: 'banner', card: 'columns', chart: 'capsules', density: 'airy', scale: 'sm', display: 'accent', surface: 'white', cover: 'minimal', decor: 'waves', divider: 'center' } },
      { slug: 'neo', name: 'Neo', description: 'Upper-case boxed titles, solid panels and notch edges on a poster cover.', patch: { title: 'box', panel: 'solid', section: 'boxed', list: 'arrow', table: 'headerbar', callout: 'stripe', card: 'split', chart: 'bold', scale: 'lg', display: 'upper', edge: 'notch', surface: 'contrast', cover: 'poster', decor: 'stripes', divider: 'blocks' } },
      { slug: 'soft', name: 'Soft', description: 'Light underlined titles, airy flat panels and an arch cover on muted stock.', patch: { title: 'underline', panel: 'flat', section: 'underline', list: 'leaf', table: 'outline', callout: 'outline', card: 'stack', chart: 'track', density: 'airy', scale: 'lg', display: 'light', surface: 'muted', cover: 'arch', decor: 'leaves', divider: 'dotted' } },
      { slug: 'split', name: 'Split', description: 'Side titles, left-bar timeline cards and a sidebar cover with a rail.', patch: { title: 'side', panel: 'leftbar', section: 'split', list: 'number', table: 'ledger', callout: 'side', card: 'timeline', chart: 'ticks', density: 'normal', scale: 'md', display: 'normal', surface: 'paper', cover: 'sidebar', decor: 'rail', divider: 'line' } },
      { slug: 'deck', name: 'Deck', description: 'Centred numbered double frames, boxed tables and a cream framed cover.', patch: { title: 'center', panel: 'double', section: 'numbered', list: 'check', table: 'boxed', callout: 'frame', card: 'grid', chart: 'frame', density: 'compact', scale: 'md', display: 'upper', surface: 'cream', cover: 'frame', decor: 'ticks', divider: 'double' } }
    ]
  },
  {
    id: 'playful', category: 'Playful',
    base: seed({ title: 'highlight', panel: 'corner', section: 'tab', list: 'star', table: 'tabs', callout: 'tag', card: 'mosaic', chart: 'dots', density: 'relaxed', surface: 'tinted', edge: 'notch', cover: 'badge', decor: 'stars', divider: 'zigzag' }),
    variants: [
      { slug: 'crayon', name: 'Crayon', description: 'Highlighted titles, corner panels and starry badge covers.' },
      { slug: 'comic', name: 'Comic', description: 'Bold upper-case boxed titles, shadow cards and a poster cover.', patch: { title: 'box', panel: 'shadow', section: 'band', list: 'arrow', table: 'boxed', callout: 'banner', card: 'grid', chart: 'bold', density: 'compact', scale: 'lg', display: 'upper', surface: 'vivid', cover: 'poster', decor: 'stripes', divider: 'blocks' } },
      { slug: 'sticker', name: 'Sticker', description: 'Accent pill titles, solid panels and a starry badge cover.', patch: { title: 'pill', panel: 'solid', section: 'center', list: 'diamond', table: 'tabs', callout: 'ticket', card: 'offset', chart: 'segments', density: 'normal', scale: 'md', display: 'accent', surface: 'vivid', cover: 'badge', decor: 'dots', divider: 'wave' } },
      { slug: 'confetti', name: 'Confetti', description: 'Airy tracked centred titles, columns and a glass arch cover.', patch: { title: 'center', panel: 'outline', section: 'center', list: 'plus', table: 'band', callout: 'stripe', card: 'columns', chart: 'blocks', density: 'airy', scale: 'lg', display: 'tracked', surface: 'glass', cover: 'arch', decor: 'stars', divider: 'slashes' } },
      { slug: 'doodle', name: 'Doodle', description: 'Bracketed dashed panels, quote callouts and a wavy framed cover.', patch: { title: 'bracket', panel: 'dashed', section: 'margin', list: 'ring', table: 'striped', callout: 'quote', card: 'timeline', chart: 'ticks', density: 'relaxed', scale: 'sm', display: 'normal', surface: 'cream', cover: 'frame', decor: 'waves', divider: 'zigzag' } },
      { slug: 'candy', name: 'Candy', description: 'Light pill titles, corner panels and a leaf-decorated split cover.', patch: { title: 'pill', panel: 'corner', section: 'tab', list: 'leaf', table: 'zebra', callout: 'tag', card: 'split', chart: 'capsules', density: 'normal', scale: 'lg', display: 'light', surface: 'tinted', cover: 'split', decor: 'leaves', divider: 'dotted' } },
      { slug: 'block', name: 'Block', description: 'Inverse highlight titles, solid panels and gridded tables.', patch: { title: 'highlight', panel: 'solid', section: 'boxed', list: 'square', table: 'grid', callout: 'box', card: 'grid', chart: 'frame', density: 'tight', scale: 'md', display: 'inverse', surface: 'contrast', cover: 'stack', decor: 'grid', divider: 'double' } },
      { slug: 'storybook', name: 'Storybook', description: 'Tracked ruled titles, double frames and a classic warm cover.', patch: { title: 'rule', panel: 'double', section: 'numbered', list: 'number', table: 'ledger', callout: 'frame', card: 'stack', chart: 'minimal', density: 'relaxed', scale: 'md', display: 'tracked', surface: 'warm', cover: 'classic', decor: 'leaves', divider: 'short' } }
    ]
  }
];

export const notes_style_categories: string[] = categories.map(item => item.category);

const build = () => {
  const specs: notes_style_spec[] = [];
  const catalog: notes_style[] = [];
  for (const category of categories) {
    for (const variant of category.variants) {
      const id = `${category.id}-${variant.slug}`;
      const spec: notes_style_spec = { id, ...category.base, ...variant.patch };
      specs.push(spec);
      catalog.push({ id, name: `${category.category} ${variant.name}`, category: category.category, description: variant.description });
    }
  }
  return { specs, catalog };
};

const built = build();

export const notes_styles: notes_style[] = built.catalog;
export const default_notes_style = 'light-daylight';

const spec_by_id = new Map(built.specs.map(spec => [spec.id, spec]));
export const notes_style_ids = new Set(notes_styles.map(item => item.id));

export const is_notes_style = (value: unknown): value is string => typeof value === 'string' && notes_style_ids.has(value);

// Omitted / empty / "auto" selects the default; unknown ids return null so
// request validation can reject them before any rendering work starts.
export const resolve_notes_style = (value: unknown): string | null => {
  if (value === undefined || value === null) return default_notes_style;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'auto') return default_notes_style;
  return notes_style_ids.has(trimmed) ? trimmed : null;
};

export const notes_style_spec = (id: unknown): notes_style_spec => {
  const resolved = resolve_notes_style(id) ?? default_notes_style;
  return spec_by_id.get(resolved) ?? spec_by_id.get(default_notes_style)!;
};

export const notes_style_meta = (id: unknown): notes_style => {
  const resolved = resolve_notes_style(id) ?? default_notes_style;
  return notes_styles.find(item => item.id === resolved) ?? notes_styles[0];
};

export const notes_styles_payload = () => ({
  ok: true as const,
  defaultStyle: default_notes_style,
  styles: notes_styles.map(({ id, name, category, description }) => ({ id, name, category, description }))
});

// Layout signature used by tests to guarantee every preset changes more than
// its colour surface. Surface is intentionally excluded.
export const notes_style_layout_signature = (spec: notes_style_spec | string) => {
  const value = typeof spec === 'string' ? notes_style_spec(spec) : spec;
  return [value.title, value.panel, value.section, value.list, value.table, value.callout, value.card, value.chart, value.density, value.scale, value.display, value.edge, value.cover, value.decor, value.divider].join('|');
};

export const style_metrics = (spec: notes_style_spec) => {
  const scale = { xs: 0.86, sm: 0.93, md: 1, lg: 1.07, xl: 1.14 }[spec.scale];
  const density = { tight: 0.76, compact: 0.88, normal: 1, relaxed: 1.12, airy: 1.24 }[spec.density];
  return { scale, density };
};

type surface_palette = {
  bg: string; ink: string; muted: string; accent: string; accent_soft: string; accent2: string;
  card: string; border: string; line: string; table_alt: string;
};

export const note_tones = (dark: boolean) => dark ? {
  tip: { bg: '#112b2a', fg: '#83ebd6' },
  caution: { bg: '#302517', fg: '#ffce91' }
} : {
  tip: { bg: '#ccfbf1', fg: '#115e59' },
  caution: { bg: '#fef3c7', fg: '#92400e' }
};

const hex_to_rgb = (hex: string): [number, number, number] => {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map(char => char + char).join('') : value.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgb_to_hex = (rgb_value: [number, number, number]) => `#${rgb_value.map(channel => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: string, b: string, amount: number) => {
  const [ar, ag, ab] = hex_to_rgb(a), [br, bg, bb] = hex_to_rgb(b);
  return rgb_to_hex([ar + (br - ar) * amount, ag + (bg - ag) * amount, ab + (bb - ab) * amount]);
};

// Surface treatments derive their paper, card, border and tint from the chosen
// theme palette so the theme's accent identity stays intact.
export const style_palette = <T extends surface_palette>(base: T, spec: notes_style_spec): T => {
  const out = { ...base };
  switch (spec.surface) {
    case 'paper': break;
    case 'white':
      out.bg = '#ffffff';
      out.card = '#ffffff';
      out.border = mix(base.border, '#ffffff', 0.35);
      out.line = mix(base.line, '#ffffff', 0.35);
      out.table_alt = mix(base.accent_soft, '#ffffff', 0.75);
      break;
    case 'tinted':
      out.bg = mix(base.accent_soft, '#ffffff', 0.45);
      out.card = mix(base.accent_soft, '#ffffff', 0.82);
      out.border = mix(base.accent, '#ffffff', 0.75);
      out.line = mix(base.accent, '#ffffff', 0.82);
      out.table_alt = mix(base.accent_soft, '#ffffff', 0.6);
      break;
    case 'cream':
      out.bg = '#fbf7ef';
      out.card = '#fffdf8';
      out.border = mix(base.border, '#d6c7a8', 0.45);
      out.line = mix(base.line, '#d6c7a8', 0.4);
      out.table_alt = mix(base.accent_soft, '#f7efdf', 0.55);
      break;
    case 'cool':
      out.bg = '#f6faff';
      out.card = '#ffffff';
      out.border = mix(base.border, '#cfe0f5', 0.5);
      out.line = mix(base.line, '#cfe0f5', 0.5);
      out.table_alt = mix(base.accent_soft, '#eef6ff', 0.6);
      break;
    case 'contrast':
      out.bg = '#ffffff';
      out.card = '#ffffff';
      out.accent_soft = mix(base.accent, '#ffffff', 0.86);
      out.border = mix(base.accent, '#ffffff', 0.45);
      out.line = mix(base.accent, '#ffffff', 0.55);
      out.table_alt = mix(base.accent, '#ffffff', 0.92);
      break;
    case 'vivid':
      out.bg = mix(base.accent_soft, '#ffffff', 0.25);
      out.card = mix(base.accent_soft, '#ffffff', 0.55);
      out.accent_soft = base.accent_soft;
      out.border = base.accent;
      out.line = mix(base.accent, '#ffffff', 0.6);
      out.table_alt = mix(base.accent2, '#ffffff', 0.88);
      break;
    case 'muted':
      out.bg = '#fafafa';
      out.card = '#ffffff';
      out.accent_soft = mix(base.accent_soft, base.muted, 0.12);
      out.border = mix(base.border, base.muted, 0.18);
      out.line = mix(base.line, base.muted, 0.15);
      out.table_alt = mix(base.table_alt, '#f1f2f4', 0.5);
      break;
    case 'duotone':
      out.bg = '#ffffff';
      out.card = mix(base.accent_soft, '#ffffff', 0.7);
      out.border = mix(base.accent, '#ffffff', 0.65);
      out.line = mix(base.accent, '#ffffff', 0.75);
      out.table_alt = mix(base.accent_soft, '#ffffff', 0.5);
      out.accent2 = mix(base.accent, base.ink, 0.3);
      break;
    case 'line':
      out.bg = '#ffffff';
      out.card = '#ffffff';
      out.accent_soft = mix(base.accent_soft, '#ffffff', 0.7);
      out.border = base.line;
      out.line = base.line;
      out.table_alt = '#ffffff';
      break;
    case 'glass':
      out.bg = mix(base.accent_soft, '#ffffff', 0.7);
      out.card = mix(base.accent_soft, '#ffffff', 0.4);
      out.accent_soft = mix(base.accent_soft, '#ffffff', 0.2);
      out.border = mix(base.accent, '#ffffff', 0.7);
      out.line = mix(base.accent, '#ffffff', 0.8);
      out.table_alt = mix(base.accent_soft, '#ffffff', 0.55);
      break;
    case 'warm':
      out.bg = '#fdf8f2';
      out.card = '#fffdf9';
      out.accent_soft = mix(base.accent_soft, '#fbe9d4', 0.35);
      out.border = mix(base.border, '#e6cfb6', 0.45);
      out.line = mix(base.line, '#e6cfb6', 0.4);
      out.table_alt = mix(base.table_alt, '#fbf1e6', 0.5);
      break;
    case 'night':
      out.bg = '#0c1018';
      out.ink = '#edf2fb';
      out.muted = '#adbacc';
      out.accent = mix(base.accent2, '#e0eaff', 0.55);
      out.accent2 = mix(base.accent2, '#f3f7ff', 0.73);
      out.accent_soft = mix(out.bg, out.accent, 0.16);
      out.card = mix(out.bg, out.accent, 0.055);
      out.border = mix(out.bg, out.accent, 0.26);
      out.line = mix(out.bg, out.accent, 0.22);
      out.table_alt = mix(out.bg, out.accent, 0.095);
      break;
  }
  return out;
};
