export const water_cycle = {
  format: 'html',
  title: 'The water cycle',
  subtitle: 'Follow water through the atmosphere, land and living things',
  summary: 'Water moves between reservoirs. Sunlight helps lift it into the atmosphere as vapor, and gravity pulls it downhill as rain, runoff and groundwater. Trace two possible paths after a storm and use them to explain why the same rainfall can produce different stream flows.',
  sections: [
    {
      heading: 'A cycle with many possible paths',
      blocks: [{
        type: 'paragraph',
        text: 'The water cycle describes how water moves through the atmosphere, oceans, rivers, soil, rock, ice and living things. Each place where water can accumulate is a reservoir. A flow is a transfer between reservoirs: a rain shower transfers water from the atmosphere to land, while a river can carry some of that water to the ocean. There is no universal starting point or fixed order. A drop might return to the air from a puddle within a day, linger as snow through winter, or travel slowly through an aquifer. When tracing a particular drop, first name its present reservoir, then explain what might move it to the next one.'
      }, {
        type: 'callout', tone: 'idea', label: 'Two drivers',
        text: 'Sunlight supplies energy for much evaporation. Gravity pulls falling droplets toward the surface and helps drive the movement of water down slopes and through connected spaces underground. These drivers act together, not as separate cycles.'
      }]
    },
    {
      heading: 'How water enters and leaves the air',
      blocks: [{
        type: 'paragraph',
        text: 'During evaporation, some molecules escape from a liquid surface and become invisible water vapor. Faster motion generally makes escape more likely, but air movement and humidity also matter: wind replaces moist air near the surface with drier air, while humid air slows net evaporation. Plants add water vapor too. Roots take up liquid water, and some leaves release vapor through small openings. This process is called transpiration. A forest can therefore transfer water to the air even when it has no standing pools. Evaporation and transpiration are often grouped together as evapotranspiration.'
      }, {
        type: 'component', name: 'callout', props: {
          title: 'A cloud is not water vapor', tone: 'caution',
          text: 'As moist air cools, some vapor can condense into tiny liquid droplets or form ice crystals. The particles scatter light, which makes the cloud visible. Precipitation occurs when particles grow large enough to fall; not every cloud produces it.'
        }
      }]
    },
    {
      heading: 'What happens after precipitation',
      blocks: [{
        type: 'html',
        html: '<p>Water that reaches the ground may collect, enter the soil or flow over the surface. Infiltration is entry into the soil; it is not the same as groundwater recharge. Some infiltrated water stays near the surface and can return to the air or be taken up by roots. Some drains farther down and reaches the saturated zone, where pores and cracks are filled with water. This adds to groundwater storage. Runoff takes a different route, flowing downhill over the surface toward a channel or depression.</p>'
      }, {
        type: 'list', title: 'Read the landscape',
        items: [
          'Dry, uncompacted soil often has room to absorb water, but the rate depends on its texture and structure.',
          'When rain falls faster than the soil can absorb it, water can run off even if some soil below remains dry.',
          'A steep paved slope can deliver water quickly to a drain because there is little space for entry or storage.'
        ]
      }]
    },
    {
      heading: 'Worked comparison: one storm, two surfaces',
      blocks: [{
        type: 'example',
        question: 'Illustrative example: Equal rainfall lands on a paved lot and a level garden. Which may deliver water to a nearby creek sooner?',
        explanation: 'Begin by holding rainfall amount and timing constant, so the surface is the main difference. Pavement offers little room for water to enter the ground, so more water runs along the surface. If drains connect the lot directly to the creek, that water reaches it quickly. In the garden, some rain is intercepted by leaves, some infiltrates, and small hollows can store it temporarily. These steps can delay and reduce the early pulse into the creek. This comparison is not a guarantee: an already saturated garden may shed much more rain than a relatively dry garden. Check the actual soil conditions and drainage paths before drawing a conclusion.'
      }]
    },
    {
      heading: 'Why streams can flow between storms',
      blocks: [{
        type: 'paragraph',
        text: 'A stream can receive water long after precipitation stops. In some landscapes, groundwater moves slowly through connected pores and cracks and then seeps into the stream. This contribution helps maintain baseflow, which is the flow sustained between rainfall or snowmelt events. Storage matters because it separates the timing of a water input from its eventual release. Snowpack, wetlands and lakes also hold water temporarily. If a stream drops quickly after each storm, that observation suggests limited sustained input, but by itself it does not identify the cause. A useful comparison would track rainfall and stream level over several storms and note the conditions before each one.'
      }]
    }
  ],
  keyTerms: [
    { term: 'Reservoir', definition: 'A place where water is stored for a time, such as soil or an ocean.' },
    { term: 'Infiltration', definition: 'Water entering the soil at the ground surface.' },
    { term: 'Recharge', definition: 'Water reaching the saturated zone and replenishing groundwater storage.' },
    { term: 'Baseflow', definition: 'Streamflow sustained between events, often in part by groundwater.' }
  ],
  questions: [
    { question: 'Why can runoff begin even when soil is not yet saturated?', answer: 'Rain can arrive faster than water can enter the soil. The excess can collect or run off before the soil profile fills.' },
    { question: 'What makes a cloud visible if water vapor is invisible?', answer: 'Tiny liquid droplets or ice crystals scatter light after vapor condenses or forms ice.' },
    { question: 'Why can two storms with the same rainfall produce very different creek peaks?', answer: 'Prior soil moisture, rainfall rate and drainage paths affect how much water is stored and how quickly the remainder reaches the creek.' }
  ],
  imagePrompt: 'Text-free editorial illustration of clouds, a hillside, a river and underground water pathways.',
  diagram: { title: '', nodes: [], edges: [] }
};
