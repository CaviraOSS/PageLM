# SmartNotes HTML components

The library has **1,024 component recipes** (64 learning domains × 16 content structures), plus the 35 original components. A recipe is a print layout with a content contract, not a palette. A worked proof asks for a claim, premises, and reasoned steps; a lab checklist asks for an objective, controls, and checks with pass criteria.

## Calling a component

Put the name in a SmartNotes `component` block. The exact `</name>` shorthand is supported:

```json
{
  "type": "component",
  "name": "</worked-proof>",
  "props": {
    "title": "The sum of two even integers is even",
    "claim": "Adding two even integers gives an even integer.",
    "premises": "Let x = 2m and y = 2n, with m and n integers.",
    "steps": [
      { "action": "Substitute", "reasoning": "x + y = 2m + 2n." },
      { "action": "Factor out 2", "reasoning": "x + y = 2(m + n), and m + n is an integer." }
    ],
    "result": "The sum is an integer multiple of 2."
  }
}
```

`worked-proof` and `<worked-proof/>` are also valid name values. An `html` block can contain one paired recipe tag with a JSON object inside, for example `<checklist-lab>{"title":"Before recording","checks":[{"task":"Tare the scale","criterion":"The display reads zero."}]}</checklist-lab>`. A bare closing tag goes in a `component` block so it has `props` to render.

The [recipe registry](../src/modules/study/notes_recipes.ts) lists the structure fields; the [domain definitions](../src/modules/study/notes_recipe_domains.ts) list each domain's additional fields. The generation prompt includes the naming grammar, all valid forms and domains, and their fields. It doesn't enumerate 1,024 names.

| Form | When to use it |
| --- | --- |
| `brief` | Summarize the main idea, highlights, and why it matters |
| `worked` | Walk through a solution with reasoning at each step |
| `compare` | Contrast two cases and name the important distinction |
| `timeline` | Connect dated events and identify a turning point |
| `matrix` | Compare more than two items across a fixed set of dimensions |
| `glossary` | Teach terms with definitions and examples |
| `annotated` | Pair an excerpt with notes tied to particular phrases |
| `rubric` | Explain what meets or exceeds each criterion |
| `quiz` | Ask questions first; provide answers and explanations below |
| `checklist` | List actions with a verification criterion for each |
| `chart` | Plot numeric values with their units and explain the finding |
| `map` | Show how a central idea connects to labeled branches |
| `journal` | Pair prompts with observations and follow-up questions |
| `error-bank` | Show what errors look like and how to correct them |
| `decision` | Compare options, trade-offs, and remaining uncertainty |
| `evidence` | Distinguish what a source shows from what it cannot establish |

## Guide length and detail

For **Overview** and **Explained**, **Length** measures the teaching body, not the page count. Cover text, contents, references, image captions, glossary and recall answers do not count.

| Length | Teaching words | Developed sections |
| --- | ---: | ---: |
| Compact | 350–600 | 3–4 |
| Standard | 800–1,250 | 5–7 |
| Extended | 1,600–2,400 | 7–10 |

**Overview** focuses on key ideas and a relevant connection. **Explained** adds a worked example. **In-depth** plans the guide first, then writes and checks each chapter in a separate model request. It adapts the subject coverage within the chosen size: Compact has 10–11 chapters, Standard 11–13, and Extended 13–15. Each chapter develops its own material and includes a printable concept map, flow diagram, timeline, or comparison. These use structured data rendered as HTML or SVG for browser PDFs and as native elements in the PDF fallback. Figures and captions are supplemental and don't count toward the chapter's teaching-word minimum. The guide also includes worked examples, connections, and cautions.

In-depth guides can embed up to three chapter pictures. They use relevant credited reference images when web research finds them, or labeled AI-generated illustrations with **Generate cover and chapter art** enabled and an image model available. Turning off generated art doesn't remove chapter diagrams or credited reference images.

In-depth takes longer. The workspace reports outline and chapter progress. Before saving an In-depth guide, SmartNotes checks that the rendered PDF has at least 20 pages. A failed chapter or a short render is reported as an error, not saved as a partial guide.

The browser remembers topic and source choices separately. Topics default to **Standard / Explained**. Pasted notes and attachments default to **Match source**, which preserves short sources without adding a length target. Choosing a fixed length keeps the source authoritative and allows clearly distinguished background when it helps explain a connection.

Clients of `POST /smartnotes` can send `"guide": {"length":"extended","detail":"in-depth"}`. Accepted lengths are `compact`, `standard`, `extended`; detail values are `overview`, `explained`, `in-depth`. Both fields are required when `guide` is sent. A draft outside the selected bounds or missing the required teaching structures is not published. SmartNotes may retry generation; if no model meets the settings, it reports an error rather than saving a shorter, longer, or less detailed guide.

When `guide` is omitted, the original API behavior remains: topic-only guides require 450 teaching words and four sections of 50 words or more, and short sourced guides have no minimum.

## PDF rendering

Under **PDF appearance**, choose White, Mild dark, or Dark paper independently of the layout. Choose a Liquid Glass, Nothing, or Material design to override the cover and component styling, or leave **Match layout** selected. Use a built-in palette, a swatch, or the color picker. A custom accent overrides the palette; choosing a palette clears the custom color. The settings are saved in this browser and don't change the workspace theme.

Clients of `POST /smartnotes` can send an optional `appearance` object alongside `style` and `theme`:

```json
{
  "topic": "Reading a tidal estuary",
  "style": "light-daylight",
  "appearance": {
    "surface": "mild-dark",
    "design": "liquid-glass",
    "accent": "#8058cf"
  }
}
```

All three fields are optional: `surface` accepts `white`, `mild-dark`, or `dark`; `design` accepts `liquid-glass`, `nothing`, or `material`; and `accent` accepts a six-digit hex color. SmartNotes adjusts accents used for text to maintain contrast.

The four featured Light and Dark presets and exports with a custom design use local Chrome or Chromium to print the structured HTML. Legacy presets keep their native layout when you change only the paper or accent. When Chrome isn't available, the native renderer preserves the content and selected colors, but simplifies the design. Model-supplied HTML is not executed by the PDF browser. Known tags become server-owned components with escaped data, and arbitrary HTML blocks contribute only visible text.

Set `PAGELM_CHROME_PATH` to a trusted Chrome or Chromium executable if it isn't in a standard location. Regenerate the featured preview images with `npm run build:backend && node scripts/build-style-previews.mjs light-daylight light-field-guide dark-midnight dark-carbon` (requires Chrome/Chromium and Poppler).
