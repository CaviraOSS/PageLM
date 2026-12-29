const headings = [
  'Water as a moving inventory', 'Energy and evaporation', 'Cooling and condensation',
  'Rain from clouds to ground', 'Soil entry and field capacity', 'Plants and vapor exchange',
  'Runoff and channel shape', 'Aquifers and summer flow', 'Snow storage and spring timing',
  'City surfaces and flood peaks', 'Rain gauges and water budgets', 'Drought and competing demand',
  'Lakes and travel time', 'The coast as a mixing zone', 'Planning across wet and dry years'
];

export const bookOutline = count => ({
  title: 'Water in Motion',
  subtitle: 'A study book about storage, transfer, and change',
  summary: 'Follow water from atmospheric exchange through landscapes and storage to seasonal decisions.',
  chapters: headings.slice(0, count).map((heading, index) => ({
    heading,
    brief: `Teach ${heading.toLowerCase()} using a measurable change in a watershed.`,
    kind: [6, 7].includes(index) ? 'connection' : 'core',
    workedExample: [2, 4, 7].includes(index),
    caution: [4, 8].includes(index)
  })),
  keyTerms: [{ term: 'Storage', definition: 'The water present in a defined reservoir at a given time.' }],
  questions: [{ question: 'Why define a boundary?', answer: 'It makes transfers into and out of a system measurable.' }],
  imagePrompt: 'Textless cross section of a watershed after a rainstorm',
  illustrations: [],
  diagram: null
});

const settings = [
  'Near deep forest pools', 'Across broad stony terraces', 'Along exposed coastal dunes', 'Above cold mountain valleys',
  'Below seasonal snow banks', 'Under steep grassy bluffs', 'Beyond braided river mouths', 'Around shallow hillside springs',
  'Within sandy alluvial deposits', 'Beside wide shaded creeks', 'Off narrow gravel bars', 'Among scattered alder roots',
  'Inside coarse outwash soils', 'Over gently sloping fields', 'Past low floodplain meadows', 'Between recently planted hedges'
];
const subjects = [
  'soil moisture and rainfall', 'river pulses and tributaries', 'surface flows and drains', 'rock layers and springs',
  'early snow and wind', 'dense foliage and humidity', 'cloud cover and temperature', 'creek levels and groundwater',
  'flood peaks and culverts', 'bog pools and moss', 'glacial melt and gravel', 'sediment bars and currents',
  'irrigation ditches and ponds', 'urban lawns and roofs', 'estuary water and shoals', 'drought indicators and gauges'
];
const changes = [
  'show markedly different responses', 'change at unequal rates', 'often behave differently together', 'can follow unexpected patterns',
  'may peak hours apart', 'shift on different schedules', 'require separate records nearby', 'have varied seasonal behavior',
  'can change very rapidly', 'become easier to track', 'show several distinct trends', 'reflect wider landscape changes',
  'demand careful separate measurements', 'sometimes change almost immediately', 'undergo multiple simultaneous shifts', 'reveal differences worth mapping'
];
const conditions = [
  'before the next freeze', 'during a steady storm', 'after spring planting begins', 'through the winter thaw',
  'when winds shift inland', 'as snow gradually retreats', 'while afternoon temperatures fall', 'around the summer solstice',
  'between two midsummer showers', 'once stream levels drop', 'if several storms converge', 'despite heavy early runoff',
  'across successive dry spells', 'following an extended drought', 'until morning fog clears', 'under unusually clear skies'
];

export const bookPassage = (words, seed) =>
  Array.from({ length: Math.ceil(words / 16) }, (_, step) => {
    const id = seed * 16 + step;
    const a = id % 16, b = Math.floor(id / 16) % 16, c = Math.floor(id / 256) % 16;
    const d = (a + 3 * b + 5 * c + Math.floor(id / 4096)) % 16;
    const sentence = `${settings[a]}, ${subjects[b]} ${changes[c]} ${conditions[d]}`;
    return `${sentence.split(' ').slice(0, Math.min(16, words - step * 16)).join(' ').replace(/[;,]$/, '')}.`;
  }).join(' ');

export const bookChapter = (spec, seed, words = 850) => {
  const blocks = [];
  if (spec.workedExample) {
    blocks.push({
      type: 'example', question: `How would the basin change in case ${seed}?`,
      explanation: bookPassage(64, seed + 200)
    });
    words -= 64;
  }
  if (spec.caution) {
    blocks.push({ type: 'callout', label: 'Check the boundary', tone: 'caution', text: bookPassage(48, seed + 400) });
    words -= 48;
  }
  const paragraphCount = 5;
  for (let index = 0; index < paragraphCount; index++) {
    const size = Math.floor(words / paragraphCount) + Number(index < words % paragraphCount);
    blocks.push({ type: 'paragraph', text: bookPassage(size, seed + 30 * index) });
  }
  const visual = {
    name: 'concept-map', title: `${spec.heading}: three linked stages`,
    caption: `Use these links to trace ${spec.heading.toLowerCase()} through the watershed.`,
    nodes: [{ id: 'a', label: spec.heading }, { id: 'b', label: 'Water storage' }, { id: 'c', label: 'Water release' }],
    edges: [{ from: 'a', to: 'b', label: 'fills' }, { from: 'b', to: 'c', label: 'feeds' }]
  };
  return { blocks, visual };
};
