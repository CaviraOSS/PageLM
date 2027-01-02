'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import {
  BookOpen,
  Brain,
  FileText,
  Flame,
  Home,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import './playground.css';

import {
  Button,
  MagneticButton,
  MetallicButton,
  StatefulButton,
  type ButtonState,
} from '../../(workspace)/_components/ui-kit/components/motion/button';
import { Input } from '../../(workspace)/_components/ui-kit/components/motion/input';
import { Switch } from '../../(workspace)/_components/ui-kit/components/motion/switch';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../../(workspace)/_components/ui-kit/components/motion/dropdown-menu';
import { Tooltip } from '../../(workspace)/_components/ui-kit/components/motion/tooltip';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '../../(workspace)/_components/ui-kit/components/motion/tabs';
import { ExpandableTabs } from '../../(workspace)/_components/ui-kit/components/motion/expandable-tabs';
import { RadioGroup, RadioGroupItem } from '../../(workspace)/_components/ui-kit/components/motion/radio';
import {
  ColorSelector,
  ColorSelectorItem,
  ColorSelectorLabel,
  ColorSelectorList,
} from '../../(workspace)/_components/ui-kit/components/motion/color-selector';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../(workspace)/_components/ui-kit/components/motion/card';
import { MorphingModal } from '../../(workspace)/_components/ui-kit/components/motion/morphing-modal';
import { Drawer } from '../../(workspace)/_components/ui-kit/components/motion/drawer';
import { CommandPalette, type CommandItem } from '../../(workspace)/_components/ui-kit/components/motion/command-palette';
import {
  AnimatedToastStack,
  useAnimatedToastStack,
} from '../../(workspace)/_components/ui-kit/components/motion/animated-toast-stack';
import { Dock, DockItem } from '../../(workspace)/_components/ui-kit/components/motion/dock';
import { Loader, type LoaderVariant } from '../../(workspace)/_components/ui-kit/components/motion/loader';
import { NumberTicker } from '../../(workspace)/_components/ui-kit/components/motion/number-ticker';
import { TextReveal } from '../../(workspace)/_components/ui-kit/components/motion/text-reveal';
import { TextShimmer } from '../../(workspace)/_components/ui-kit/components/motion/text-shimmer';
import { BouncyAccordion } from '../../(workspace)/_components/ui-kit/components/motion/bouncy-accordion';
import { SwipeDeck } from '../../(workspace)/_components/ui-kit/components/motion/swipe-deck';
import { ParticleMorph } from '../../(workspace)/_components/ui-kit/components/motion/particle-morph';
import { WaveReveal } from '../../(workspace)/_components/ui-kit/components/motion/wave-reveal';
import { SlideConfirm } from '../../(workspace)/_components/ui-kit/components/bencho/slide-confirm';
import { Checklist } from '../../(workspace)/_components/ui-kit/components/bencho/checklist';
import { ActionNode } from '../../(workspace)/_components/ui-kit/components/bencho/action-node';
import { PromptInput } from '../../(workspace)/workspace/chat/_beui/components/agents/prompt-input';
import { VoiceOrb } from '../../(workspace)/workspace/chat/_beui/components/agents/voice-orb';
import { TiltCard } from '../../(workspace)/workspace/_studio/tilt-card';
import { PillTabs, SegmentTabs } from '../../(workspace)/workspace/_studio/pill-tabs';
import { DonutChart } from '../../(workspace)/workspace/_studio/donut-chart';
import { HeatCalendar } from '../../(workspace)/workspace/_studio/heat-calendar';
import { GenStatus } from '../../(workspace)/workspace/_studio/gen-status';
import { AnimatedNumber, ThinkingShimmer } from '../../(workspace)/workspace/_studio/motion-bits';
import DitherLayer from '../../(workspace)/_components/DitherLayer';
import { backgroundModes } from '../../(workspace)/_components/background-mode';

const UI_KIT = 'src/app/(workspace)/_components/ui-kit/components';
const CHAT = 'src/app/(workspace)/workspace/chat/_beui/components/agents';
const STUDIO = 'src/app/(workspace)/workspace/_studio';

type Library = 'beUI' | 'Bencho' | 'PageLM' | 'shadcn/ui';

const nav: readonly [string, string][] = [
  ['buttons', 'Buttons'],
  ['inputs', 'Inputs'],
  ['switches', 'Switches'],
  ['menus', 'Menus'],
  ['selectors', 'Selectors'],
  ['overlays', 'Overlays'],
  ['navigation', 'Navigation'],
  ['loading', 'Loading'],
  ['data', 'Data'],
  ['text', 'Text'],
  ['chat', 'Chat'],
  ['audio', 'Audio'],
  ['cards', 'Cards'],
  ['backdrops', 'Backdrops'],
];

const palette = [
  ['blue', [87, 131, 255]],
  ['silver', [185, 187, 199]],
  ['amber', [235, 157, 72]],
  ['violet', [158, 113, 240]],
  ['emerald', [52, 199, 123]],
  ['rose', [232, 93, 130]],
] as const;

type FlashCard = { id: string; label: string; question: string; answer: string };

const flashCards: FlashCard[] = [
  { id: 'f1', label: 'Where do the light reactions happen?', question: 'Where do the light reactions happen?', answer: 'Thylakoid membranes — light splits water here.' },
  { id: 'f2', label: 'What does the Calvin cycle fix?', question: 'What does the Calvin cycle fix?', answer: 'Carbon dioxide, using ATP and NADPH.' },
  { id: 'f3', label: 'Which molecule stores usable energy?', question: 'Which molecule stores usable energy?', answer: 'ATP — the cell’s energy currency.' },
];

const loaderVariants: readonly LoaderVariant[] = [
  'spinner',
  'dots',
  'bars',
  'dot-matrix',
  'dither',
  'ascii',
  'morph',
  'comet',
  'scramble',
  'metaballs',
  'newton',
  'helix',
  'percent',
];

const commands: CommandItem[] = [
  { id: 'new', label: 'New study session', group: 'Workspace', icon: Plus, hint: '⌘N', onSelect: () => {} },
  { id: 'notes', label: 'Open SmartNotes', group: 'Workspace', icon: FileText, onSelect: () => {} },
  { id: 'cards', label: 'Review flashcards', group: 'Study', icon: Layers, onSelect: () => {} },
  { id: 'quiz', label: 'Practice quiz', group: 'Study', icon: Brain, onSelect: () => {} },
  { id: 'settings', label: 'Appearance settings', group: 'Settings', icon: Settings, onSelect: () => {} },
];

function Specimen({
  name,
  library,
  demo,
  source,
  file,
  note,
  tags,
  wide,
  anchor,
  children,
}: {
  name: string;
  library: Library;
  demo?: string;
  source?: string;
  file: string;
  note: string;
  tags?: string[];
  wide?: boolean;
  anchor?: string;
  children: ReactNode;
}) {
  return (
    <article className={wide ? 'pg-specimen is-wide' : 'pg-specimen'} id={anchor}>
      <div className="pg-preview">{children}</div>
      <footer className="pg-meta">
        <div className="pg-meta-top">
          <span className="pg-name">{name}</span>
          {tags?.map((tag) => (
            <span className="pg-tag" key={tag}>{tag}</span>
          ))}
          <span className="pg-lib" data-lib={library}>{library}</span>
        </div>
        <p className="pg-note">{note}</p>
        <div className="pg-links">
          {demo ? <a href={demo} target="_blank" rel="noreferrer">Original demo ↗</a> : null}
          {source ? <a href={source} target="_blank" rel="noreferrer">Upstream source ↗</a> : null}
        </div>
        <span className="pg-file">{file}</span>
      </footer>
    </article>
  );
}

function Section({ id, title, count, blurb, children }: {
  id: string;
  title: string;
  count: number;
  blurb: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="pg-sec" aria-label={title}>
      <div className="pg-sec-head">
        <h2 className="pg-sec-title">{title}</h2>
        <span className="pg-sec-count">{count} specimens</span>
        <p className="pg-sec-blurb">{blurb}</p>
      </div>
      <div className="pg-grid">{children}</div>
    </section>
  );
}

/* ── Buttons ─────────────────────────────────────────────────────────────── */

function StatefulDemo() {
  const [state, setState] = useState<ButtonState>('idle');
  const run = () => {
    if (state === 'loading') return;
    setState('loading');
    window.setTimeout(() => setState('success'), 900);
  };
  return (
    <>
      <StatefulButton
        variant="primary"
        size="md"
        state={state}
        onClick={state === 'success' ? () => setState('idle') : run}
        loadingText="Saving…"
        successText="Saved"
        errorText="Try again"
      >
        Save changes
      </StatefulButton>
      <Button variant="ghost" size="sm" onClick={() => setState('error')}>Show error</Button>
    </>
  );
}

function ButtonsSection() {
  return (
    <Section
      id="buttons"
      title="Buttons"
      count={4}
      blurb="beUI's press-spring bases: ripple-free variant buttons, pointer magnetism, liquid chrome and the cascade state swap."
    >
      <Specimen
        name="Button"
        library="beUI"
        demo="https://beui.dev/components/motion/button"
        source="https://beui.dev/r/button-base.json"
        file={`${UI_KIT}/motion/button/base.tsx`}
        note="Scale-spring press (0.97), optional ripple, four variants and four sizes; hover shifts the fill."
        tags={['onboarding']}
      >
        <div className="pg-row">
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
        </div>
      </Specimen>
      <Specimen
        name="Magnetic Button"
        library="beUI"
        demo="https://beui.dev/components/motion/button"
        source="https://beui.dev/r/button-magnetic.json"
        file={`${UI_KIT}/motion/button/magnetic.tsx`}
        note="Pointer pull on a spring (0.25 strength) around the beUI button base; used for the setup Next and Retry actions."
        tags={['onboarding']}
      >
        <MagneticButton variant="primary" size="lg" strength={0.3}>Hover near me</MagneticButton>
      </Specimen>
      <Specimen
        name="Metallic Button"
        library="beUI"
        demo="https://beui.dev/components/motion/button"
        source="https://beui.dev/r/button-metallic.json"
        file={`${UI_KIT}/motion/button/metallic.tsx`}
        note="Chrome rim with a slow reflection drift and one hover sweep (0.9 s); `paused` keeps the rim and stops the travel."
      >
        <MetallicButton size="md">Liquid metal</MetallicButton>
      </Specimen>
      <Specimen
        name="Stateful Button"
        library="beUI"
        demo="https://beui.dev/components/motion/button"
        source="https://beui.dev/r/button-stateful.json"
        file={`${UI_KIT}/motion/button/stateful.tsx`}
        note="Text blurs and cascades out per character on state change; check draws in on success, error shakes in."
        tags={['onboarding']}
      >
        <StatefulDemo />
      </Specimen>
    </Section>
  );
}

/* ── Inputs ──────────────────────────────────────────────────────────────── */

function InputsSection() {
  const [email, setEmail] = useState('');
  const invalid = email.length > 0 && !email.includes('@');
  return (
    <Section
      id="inputs"
      title="Inputs"
      count={1}
      blurb="The beUI field with focus glow, error shake and reserved validation line."
    >
      <Specimen
        name="Input"
        library="beUI"
        demo="https://beui.dev/components/motion/input"
        source="https://beui.dev/r/input.json"
        file={`${UI_KIT}/motion/input.tsx`}
        note="Label + bordered field; focus raises a spring glow, an error shakes the field (±6 px, 0.45 s) and shows its message; success swaps the trailing icon for a check."
        wide
        tags={['onboarding']}
      >
        <div className="pg-demo">
          <div className="pg-row">
            <Input label="Search your library" placeholder="Photosynthesis…" defaultValue="" leftIcon={<Search size={15} />} />
            <Input
              label="Account email"
              placeholder="you@example.com"
              value={email}
              onChange={setEmail}
              error={invalid ? 'Enter an address with an @ sign.' : undefined}
              reserveErrorLine
            />
            <Input label="Notebook name" defaultValue="Biology · Unit 3" success />
          </div>
          <p className="pg-hint">Type in the email field to trigger the error shake; clear it to settle.</p>
        </div>
      </Specimen>
    </Section>
  );
}

/* ── Switches ────────────────────────────────────────────────────────────── */

function SwitchesSection() {
  const [on, setOn] = useState(true);
  const [second, setSecond] = useState(false);
  return (
    <Section
      id="switches"
      title="Switches"
      count={1}
      blurb="Spring-driven thumb with the heavy-mass travel and squish while pressed."
    >
      <Specimen
        name="Switch"
        library="beUI"
        demo="https://beui.dev/components/motion/switch"
        source="https://beui.dev/r/switch.json"
        file={`${UI_KIT}/motion/switch.tsx`}
        note="Thumb glides on a mass-4 spring (stiffness 800, damping 80); press squish stretches toward the destination, disabled state shakes when pressed."
        wide
        tags={['onboarding']}
      >
        <div className="pg-switch-grid">
          <Switch checked={on} onCheckedChange={setOn} label="Interface motion" />
          <Switch checked={second} onCheckedChange={setSecond} label="Auto-save study notes" />
          <Switch checked={false} onCheckedChange={() => {}} label="Synced (disabled)" disabled />
        </div>
      </Specimen>
    </Section>
  );
}

/* ── Menus ───────────────────────────────────────────────────────────────── */

function DropdownDemo() {
  const [web, setWeb] = useState(true);
  const [deep, setDeep] = useState(false);
  const [length, setLength] = useState('Balanced');
  const [level, setLevel] = useState('Undergraduate');
  const [picked, setPicked] = useState('—');
  return (
    <div className="pg-demo">
      <div className="pg-row">
        <DropdownMenu>
          <DropdownMenuTrigger>
            <Button variant="secondary" size="md">Answer options</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Sources</DropdownMenuLabel>
            <DropdownMenuCheckboxItem checked={web} onCheckedChange={setWeb}>Search the web</DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={deep} onCheckedChange={setDeep}>Deep reasoning</DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Length</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={length} onValueChange={setLength}>
              <DropdownMenuRadioItem value="Concise">Concise</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="Balanced">Balanced</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="Detailed">Detailed</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Level</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={level} onValueChange={setLevel}>
                  <DropdownMenuRadioItem value="High School" closeOnSelect>High School</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="Undergraduate" closeOnSelect>Undergraduate</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="Advanced" closeOnSelect>Advanced</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setPicked('Export notes')}>
              Export notes <DropdownMenuShortcut>⌘E</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Tooltip content="Search your library" side="bottom">
          <Button variant="ghost" size="icon" aria-label="Search"><Search size={16} /></Button>
        </Tooltip>
        <Tooltip content="Delete session" side="top">
          <Button variant="ghost" size="icon" aria-label="Delete"><X size={16} /></Button>
        </Tooltip>
      </div>
      <p className="pg-readout">Web {web ? 'on' : 'off'} · Deep {deep ? 'on' : 'off'} · {length} · {level} · picked: {picked}</p>
    </div>
  );
}

function MenusSection() {
  return (
    <Section
      id="menus"
      title="Dropdowns, menus & tooltips"
      count={2}
      blurb="The menu grows out of its trigger with a spring panel, row highlight glides between items, submenus open with grace corridors; tooltips follow the pointer and flip sides."
    >
      <Specimen
        name="Dropdown Menu"
        library="beUI"
        demo="https://beui.dev/components/motion/dropdown-menu"
        source="https://beui.dev/r/dropdown-menu.json"
        file={`${UI_KIT}/motion/dropdown-menu.tsx`}
        note="Panel enters from the trigger with SPRING_PANEL, the highlight pill glides via a shared layout id, checkmarks scale in, submenus wait 100 ms and honor a 300 ms grace corridor."
        wide
      >
        <DropdownDemo />
      </Specimen>
      <Specimen
        name="Tooltip"
        library="beUI"
        demo="https://beui.dev/components/motion/tooltip"
        source="https://beui.dev/r/tooltip.json"
        file={`${UI_KIT}/motion/tooltip.tsx`}
        note="Hover 120 ms, keyboard focus instant, arrow anchored and flipped off viewport edges; opening a neighbour closes the previous one instantly."
      >
        <div className="pg-row">
          <Tooltip content="Home" side="top">
            <Button variant="outline" size="icon" aria-label="Home"><Home size={16} /></Button>
          </Tooltip>
          <Tooltip content="Notebooks" side="top">
            <Button variant="outline" size="icon" aria-label="Notebooks"><BookOpen size={16} /></Button>
          </Tooltip>
          <Tooltip content="Saved" side="top">
            <Button variant="outline" size="icon" aria-label="Saved"><Star size={16} /></Button>
          </Tooltip>
        </div>
      </Specimen>
    </Section>
  );
}

/* ── Selectors ───────────────────────────────────────────────────────────── */

function TabsDemo() {
  const [tab, setTab] = useState('preview');
  const [segment, setSegment] = useState('list');
  return (
    <div className="pg-tabs-demo">
      <Tabs value={tab} onValueChange={(value) => setTab(value)} variant="pill">
        <TabsList aria-label="Preview mode">
          <TabsTrigger value="preview" icon={<Sparkles size={14} />}>Preview</TabsTrigger>
          <TabsTrigger value="local" icon={<FileText size={14} />}>Local</TabsTrigger>
          <TabsTrigger value="style" icon={<Settings size={14} />}>Style</TabsTrigger>
        </TabsList>
        <TabsContent value="preview"><div className="pg-tabs-panel">Preview panel — the pill glides on a shared layoutId.</div></TabsContent>
        <TabsContent value="local"><div className="pg-tabs-panel">Local panel — files stay on this device.</div></TabsContent>
        <TabsContent value="style"><div className="pg-tabs-panel">Style panel — accent, motion and backdrop.</div></TabsContent>
      </Tabs>
      <Tabs value={segment} onValueChange={(value) => setSegment(value)} variant="segment">
        <TabsList aria-label="View mode">
          <TabsTrigger value="list">List</TabsTrigger>
          <TabsTrigger value="board">Board</TabsTrigger>
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
        </TabsList>
        <TabsContent value="list"><div className="pg-tabs-panel">List view</div></TabsContent>
        <TabsContent value="board"><div className="pg-tabs-panel">Board view</div></TabsContent>
        <TabsContent value="calendar"><div className="pg-tabs-panel">Calendar view</div></TabsContent>
      </Tabs>
    </div>
  );
}

function ExpandableTabsDemo() {
  const [open, setOpen] = useState<string | null>('chat');
  const items = [
    {
      id: 'chat',
      label: 'Chat',
      icon: <Sparkles size={16} />,
      content: <div className="pg-tabs-panel">Ask grounded questions across your notebook sources.</div>,
    },
    {
      id: 'notes',
      label: 'SmartNotes',
      icon: <FileText size={16} />,
      content: <div className="pg-tabs-panel">Structured study notes generated from the sources you selected.</div>,
    },
    {
      id: 'cards',
      label: 'Flashcards',
      icon: <Layers size={16} />,
      content: <div className="pg-tabs-panel">Spaced-repetition cards you can swipe through.</div>,
    },
    {
      id: 'quiz',
      label: 'Practice',
      icon: <Brain size={16} />,
      content: <div className="pg-tabs-panel">Short practice checks with explanations.</div>,
    },
  ];
  return (
    <div style={{ width: '100%' }}>
      <ExpandableTabs
        items={items}
        value={open}
        onValueChange={(id) => setOpen(id)}
        className="pg-accordion"
      />
    </div>
  );
}

function RadioDemo() {
  const [answer, setAnswer] = useState('light');
  return (
    <RadioGroup value={answer} onValueChange={setAnswer} aria-label="Practice question answers" className="pg-radio">
      <RadioGroupItem value="light" label="Light-dependent reactions" description="Thylakoid membranes release oxygen" />
      <RadioGroupItem value="calvin" label="Calvin cycle" description="Stroma fixes carbon dioxide" />
      <RadioGroupItem value="glycolysis" label="Glycolysis" description="Cytoplasm splits glucose" />
    </RadioGroup>
  );
}

function ColorDemo() {
  const [color, setColor] = useState('blue');
  return (
    <ColorSelector value={color} onValueChange={setColor} name="pg-accent" className="pg-radio">
      <ColorSelectorLabel className="sr-only">Accent colour</ColorSelectorLabel>
      <ColorSelectorList>
        {palette.map(([id, rgb]) => (
          <ColorSelectorItem
            key={id}
            value={id}
            color={`rgb(${rgb.join(' ')})`}
            label={id.charAt(0).toUpperCase() + id.slice(1)}
            className="pg-swatch"
          />
        ))}
      </ColorSelectorList>
    </ColorSelector>
  );
}

function SelectorsSection() {
  return (
    <Section
      id="selectors"
      title="Selectors"
      count={4}
      blurb="Tabs with a tracked spring pill, the DynamicIsland-style expandable tab bar, a layoutId radio dot and a hop-arc colour ring."
    >
      <Specimen
        name="Tabs"
        library="beUI"
        demo="https://beui.dev/components/motion/tabs"
        source="https://beui.dev/r/tabs.json"
        file={`${UI_KIT}/motion/tabs.tsx`}
        note="Measured spring box tracks the selected trigger (stiffness 245, damping 36, mass 1.2); pill, underline and segment variants; roving keyboard tablist."
        tags={['onboarding']}
      >
        <TabsDemo />
      </Specimen>
      <Specimen
        name="Expandable Tabs"
        library="beUI"
        demo="https://beui.dev/components/motion/expandable-tabs"
        source="https://beui.dev/r/expandable-tabs.json"
        file={`${UI_KIT}/motion/expandable-tabs.tsx`}
        note="Active tab grows into its label; the shell morphs width and height with a 0.58 s / bounce 0.06 spring and blur-slides the panel."
        tags={['onboarding']}
      >
        <ExpandableTabsDemo />
      </Specimen>
      <Specimen
        name="Radio Group"
        library="beUI"
        demo="https://beui.dev/components/motion/radio"
        source="https://beui.dev/r/radio.json"
        file={`${UI_KIT}/motion/radio.tsx`}
        note="The selection dot glides between rows on a shared layoutId; roving focus and arrow-key navigation come from the group."
        tags={['onboarding']}
      >
        <RadioDemo />
      </Specimen>
      <Specimen
        name="Animated Color Selector"
        library="beUI"
        demo="https://beui.dev/components/motion/color-selector"
        source="https://beui.dev/r/color-selector.json"
        file={`${UI_KIT}/motion/color-selector.tsx`}
        note="The selection ring hops across swatches on an arc spring (path strength -0.2); press scales to 0.94."
        tags={['onboarding']}
      >
        <ColorDemo />
      </Specimen>
    </Section>
  );
}

/* ── Overlays ────────────────────────────────────────────────────────────── */

function ModalDemo() {
  const [view, setView] = useState<string | null>(null);
  return (
    <>
      <Button variant="secondary" size="md" onClick={() => setView('appearance')}>Open modal</Button>
      <MorphingModal
        viewId={view}
        onClose={() => setView(null)}
        placement="center"
        ariaLabel="Appearance dialog"
        className="pg-dialog"
      >
        {view === 'appearance' ? (
          <div data-view="appearance" className="pg-col">
            <h3>Appearance</h3>
            <p>The panel resizes and morphs between views while its content cross-fades. Choose an accent, then continue to layout.</p>
            <div className="pg-dialog-footer">
              <Button variant="ghost" size="sm" onClick={() => setView(null)}>Close</Button>
              <Button variant="primary" size="sm" onClick={() => setView('layout')}>Next: Layout</Button>
            </div>
          </div>
        ) : (
          <div data-view="layout" className="pg-col">
            <h3>Layout</h3>
            <p>Same dialog, second view — the shell morphs its measured geometry instead of remounting.</p>
            <div className="pg-dialog-footer">
              <Button variant="ghost" size="sm" onClick={() => setView('appearance')}>Back</Button>
              <Button variant="primary" size="sm" onClick={() => setView(null)}>Done</Button>
            </div>
          </div>
        )}
      </MorphingModal>
    </>
  );
}

function DrawerDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="md" onClick={() => setOpen(true)}>Open drawer</Button>
      <Drawer open={open} onOpenChange={setOpen} side="right" ariaLabel="Notebook sources" className="pg-drawer">
        <h3>Notebook sources</h3>
        <p>Slides in on the iOS drawer curve (0.45 s in, 0.3 s out), traps focus and closes on a fling past 35% of its width.</p>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Close</Button>
      </Drawer>
    </>
  );
}

function CommandDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="md" onClick={() => setOpen(true)}>
        <Search size={15} /> Open palette <span className="pg-tag">⌘K</span>
      </Button>
      <CommandPalette
        items={commands}
        open={open}
        onOpenChange={setOpen}
        shortcut="k"
        placeholder="Search sessions, sources and tools"
        emptyMessage="No matching sessions, sources or tools."
      />
    </>
  );
}

function ToastDemo() {
  const { toasts, showToast, dismissToast } = useAnimatedToastStack();
  return (
    <div className="pg-toast-stage">
      <div className="pg-row">
        <Button variant="primary" size="sm" onClick={() => showToast({ title: 'Saved to this device', status: 'success', duration: 2600 })}>Success</Button>
        <Button variant="secondary" size="sm" onClick={() => showToast({ title: 'Provider not connected', description: 'Add a key in Settings to generate.', status: 'error', duration: 3200 })}>Error</Button>
        <Button variant="ghost" size="sm" onClick={() => showToast({ title: 'Generating study notes…', status: 'loading', duration: 0 })}>Loading</Button>
      </div>
      <AnimatedToastStack toasts={toasts} onDismiss={dismissToast} position="bottom-center" placement="static" portal={false} />
    </div>
  );
}

function OverlaysSection() {
  return (
    <Section
      id="overlays"
      title="Dialogs & overlays"
      count={4}
      blurb="Focus-trapped modal that morphs between views, an edge drawer with fling dismissal, the Ctrl+K command palette and the swipeable toast stack."
    >
      <Specimen
        name="Morphing Modal"
        library="beUI"
        demo="https://beui.dev/components/motion/morphing-modal"
        source="https://beui.dev/r/morphing-modal.json"
        file={`${UI_KIT}/motion/morphing-modal.tsx`}
        note="Scrim blurs in; the panel springs open (SPRING_PANEL) and morphs measured geometry when the view changes; focus trap, Escape, scroll lock."
      >
        <ModalDemo />
      </Specimen>
      <Specimen
        name="Drawer"
        library="beUI"
        demo="https://beui.dev/components/motion/drawer"
        source="https://beui.dev/r/drawer.json"
        file={`${UI_KIT}/motion/drawer.tsx`}
        note="Edge sheet with the iOS curve, drag-to-dismiss past 35% width or a 500 px/s fling, focus trap and scroll lock."
      >
        <DrawerDemo />
      </Specimen>
      <Specimen
        name="Command Palette"
        library="beUI"
        demo="https://beui.dev/components/motion/command-palette"
        source="https://beui.dev/r/command-palette.json"
        file={`${UI_KIT}/motion/command-palette.tsx`}
        note="Ctrl/⌘+K overlay with live fuzzy filtering, a virtualised list, recent commands and the shared layout highlight."
      >
        <CommandDemo />
      </Specimen>
      <Specimen
        name="Animated Toast Stack"
        library="beUI"
        demo="https://beui.dev/components/motion/animated-toast-stack"
        source="https://beui.dev/r/animated-toast-stack.json"
        file={`${UI_KIT}/motion/animated-toast-stack.tsx`}
        note="Toasts stack with spring entry, a status icon, swipe dismissal and a per-toast timer; loading toasts spin and never time out."
      >
        <ToastDemo />
      </Specimen>
    </Section>
  );
}

/* ── Navigation ──────────────────────────────────────────────────────────── */

function DockDemo() {
  const [active, setActive] = useState('learn');
  const items = [
    ['learn', 'Home', <Home size={18} key="i" />],
    ['notebooks', 'Notebooks', <BookOpen size={18} key="i" />],
    ['library', 'Sources', <FileText size={18} key="i" />],
    ['practice', 'Practice', <Brain size={18} key="i" />],
    ['settings', 'Settings', <Settings size={18} key="i" />],
  ] as const;
  return (
    <div className="pg-dock-demo">
      <Dock size={44}>
        {items.map(([id, label, icon]) => (
          <DockItem key={id} onClick={() => setActive(id)} active={active === id} aria-label={label}>
            {icon}
          </DockItem>
        ))}
      </Dock>
    </div>
  );
}

function PillTabsDemo() {
  const [filter, setFilter] = useState('all');
  const [segment, setSegment] = useState('list');
  return (
    <div className="pg-col">
      <PillTabs
        items={[
          { id: 'all', label: 'All', count: 24 },
          { id: 'notes', label: 'SmartNotes', count: 9 },
          { id: 'cards', label: 'Cards', count: 8 },
          { id: 'quiz', label: 'Quizzes', count: 7 },
        ]}
        value={filter}
        onChange={setFilter}
        ariaLabel="Library filter"
        role="button"
      />
      <SegmentTabs
        items={[
          { id: 'list', label: 'List' },
          { id: 'calendar', label: 'Calendar' },
        ]}
        value={segment}
        onChange={setSegment}
        ariaLabel="Planner view"
      />
    </div>
  );
}

function NavigationSection() {
  return (
    <Section
      id="navigation"
      title="Navigation & toolbars"
      count={3}
      blurb="The beUI dock with its shared highlight pill, and the Studio's hover-glide pill tabs and measured segment tabs."
    >
      <Specimen
        name="Dock + Dock Item"
        library="beUI"
        demo="https://beui.dev/components/motion/dock"
        source="https://beui.dev/r/dock.json"
        file={`${UI_KIT}/motion/dock.tsx`}
        note="Pill highlight glides between items on SPRING_LAYOUT; the same primitive drives PageLM's mobile dock and island navigation."
      >
        <DockDemo />
      </Specimen>
      <Specimen
        name="Shared Layout Background → PillTabs"
        library="beUI"
        demo="https://beui.dev/components/motion/shared-layout-bg"
        source="https://beui.dev/r/shared-layout-bg.json"
        file={`${STUDIO}/pill-tabs.tsx`}
        note="Hover pill blurs in on a shared layoutId and glides to the next row; the selected pill stays pinned with a stronger fill."
      >
        <PillTabsDemo />
      </Specimen>
      <Specimen
        name="Segment tabs"
        library="beUI"
        demo="https://beui.dev/components/motion/tabs"
        source="https://beui.dev/r/tabs.json"
        file={`${STUDIO}/pill-tabs.tsx`}
        note="The tab template's segment variant with a measured spring indicator; adapted as the planner's List / Calendar switch."
      >
        <SegmentTabs
          items={[
            { id: 'list', label: 'List' },
            { id: 'calendar', label: 'Calendar' },
          ]}
          value="list"
          onChange={() => {}}
          ariaLabel="Planner view"
        />
      </Specimen>
    </Section>
  );
}

/* ── Loading ─────────────────────────────────────────────────────────────── */

function TickerDemo() {
  const [value, setValue] = useState(128);
  return (
    <div className="pg-stack">
      <div className="pg-ticker-demo">
        <NumberTicker value={value} duration={0.9} />
        <span className="pg-hint">points this week</span>
      </div>
      <div className="pg-row">
        <Button variant="secondary" size="sm" onClick={() => setValue((v) => v + 42)}>Add 42</Button>
        <Button variant="ghost" size="sm" onClick={() => setValue((v) => v - 30)}>Subtract 30</Button>
      </div>
    </div>
  );
}

function LoadingSection() {
  return (
    <Section
      id="loading"
      title="Loading & status"
      count={4}
      blurb="beUI's seventeen loaders, rolling digits, and the Studio's generation status row built from the loader and agent-progress glyph."
    >
      <Specimen
        name="Loader"
        library="beUI"
        demo="https://beui.dev/components/motion/loader"
        source="https://beui.dev/r/loader.json"
        file={`${UI_KIT}/motion/loader.tsx`}
        note="Each variant is the registry loop at its own speed (Bayer dither dissolve, ASCII frames, comet trail, metaballs, Newton cradle…); reduced motion falls back to a calm opacity pulse."
        tags={['onboarding']}
        wide
        anchor="loader"
      >
        <div className="pg-loader-grid">
          {loaderVariants.map((variant) => (
            <div className="pg-loader-cell" key={variant}>
              <Loader variant={variant} size={28} />
              <small>{variant}</small>
            </div>
          ))}
        </div>
      </Specimen>
      <Specimen
        name="Number Ticker"
        library="beUI"
        demo="https://beui.dev/components/motion/number-ticker"
        source="https://beui.dev/r/number-ticker.json"
        file={`${UI_KIT}/motion/number-ticker.tsx`}
        note="Digit columns roll to the next value on a spring with staggered delay; used for the setup percentage."
        tags={['onboarding']}
      >
        <TickerDemo />
      </Specimen>
      <Specimen
        name="GenStatus + AgentProgress"
        library="beUI"
        demo="https://beui.dev/components/motion/agent-progress"
        source="https://beui.dev/r/agent-progress.json"
        file={`${STUDIO}/gen-status.tsx`}
        note="Dither loader beside the nine-cell progress glyph, label and running timer; every study tool shows this while generating."
      >
        <div className="pg-genbox">
          <GenStatus label="Generating study notes" />
        </div>
      </Specimen>
      <Specimen
        name="ThinkingShimmer + AnimatedNumber"
        library="beUI"
        demo="https://beui.dev/components/motion/text-shimmer"
        source="https://beui.dev/r/text-shimmer.json"
        file={`${STUDIO}/motion-bits.tsx`}
        note="A moving highlight band sweeps across transparent glyphs; the counter eases to its value with EASE_OUT once in view."
      >
        <div className="pg-col" style={{ alignItems: 'center' }}>
          <ThinkingShimmer className="pg-shimmer">Thinking about your notes</ThinkingShimmer>
          <span style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.03em' }}>
            <AnimatedNumber value={1284} duration={1.1} /> <span style={{ fontSize: 12, color: '#858585', fontWeight: 500 }}>cards reviewed</span>
          </span>
        </div>
      </Specimen>
    </Section>
  );
}

/* ── Data ────────────────────────────────────────────────────────────────── */

function DataSection() {
  const heat = useMemo(
    () => Array.from({ length: 16 }, (_, week) => Array.from({ length: 7 }, (_, day) => ((week * 7 + day) * 37 % 11) / 10)),
    [],
  );
  return (
    <Section
      id="data"
      title="Charts & study data"
      count={2}
      blurb="beUI's donut and heat calendar as PageLM uses them: arcs sweep in from 12 o'clock, cells spring in on a diagonal wave."
    >
      <Specimen
        name="Donut Chart"
        library="beUI"
        demo="https://beui.dev/components/charts/donut-chart"
        source="https://beui.dev/r/charts/donut-chart.json"
        file={`${STUDIO}/donut-chart.tsx`}
        note="Round-capped arcs sweep from -90°; hover pops a segment outward and dims the rest, the centre readout rolls, legend bars grow on a spring."
        wide
      >
        <div className="pg-chart-panel" style={{ width: '100%', maxWidth: 520 }}>
          <p className="pg-chart-title">Study mix</p>
          <DonutChart
            segments={[
              { id: 'notes', name: 'SmartNotes', color: 'rgb(87 131 255)', value: 38 },
              { id: 'cards', name: 'Flashcards', color: 'rgb(235 157 72)', value: 27 },
              { id: 'quiz', name: 'Practice', color: 'rgb(52 199 123)', value: 18 },
              { id: 'reading', name: 'Reading', color: 'rgb(158 113 240)', value: 11 },
            ]}
            label="Study mix"
            totalLabel="activities"
            size={190}
          />
        </div>
      </Specimen>
      <Specimen
        name="Heat Calendar"
        library="beUI"
        demo="https://beui.dev/components/charts/heat-calendar"
        source="https://beui.dev/r/charts/heat-calendar.json"
        file={`${STUDIO}/heat-calendar.tsx`}
        note="One hue carries magnitude; cells spring in on a diagonal wave, hovering lifts neighbours, the tooltip glides between dates and the legend filters levels."
        wide
      >
        <div className="pg-chart-panel" style={{ width: '100%' }}>
          <p className="pg-chart-title">Planner consistency</p>
          <HeatCalendar
            weeks={16}
            maxCount={12}
            values={heat}
            color="rgb(235 157 72)"
            unit="tasks"
          />
        </div>
      </Specimen>
    </Section>
  );
}

/* ── Text ────────────────────────────────────────────────────────────────── */

function TextSection() {
  const [replay, setReplay] = useState(0);
  return (
    <Section
      id="text"
      title="Text motion"
      count={2}
      blurb="Word-by-word headline reveal and the moving shimmer used for generation labels."
    >
      <Specimen
        name="Text Reveal"
        library="beUI"
        demo="https://beui.dev/components/motion/text-reveal"
        source="https://beui.dev/r/text-reveal.json"
        file={`${UI_KIT}/motion/text-reveal.tsx`}
        note="Each word rises from 40% with a 12 px blur on a heavy spring (stiffness 140, damping 26, mass 1.2); used on the home headline."
        wide
      >
        <div className="pg-demo">
          <TextReveal key={replay} as="h3" className="pg-text-reveal" text="Study from your own sources." split="word" stagger={0.055} blur={12} />
          <div>
            <Button variant="secondary" size="sm" onClick={() => setReplay((n) => n + 1)}>
              <RotateCcw size={14} /> Replay
            </Button>
          </div>
        </div>
      </Specimen>
      <Specimen
        name="Text Shimmer"
        library="beUI"
        demo="https://beui.dev/components/motion/text-shimmer"
        source="https://beui.dev/r/text-shimmer.json"
        file={`${UI_KIT}/motion/text-shimmer.tsx`}
        note="A highlight band moves across the glyphs at a 2.5 s loop; reduced motion keeps a static shimmer."
        wide
      >
        <div className="pg-demo is-center">
          <TextShimmer className="pg-shimmer">Reading notebook sources…</TextShimmer>
        </div>
      </Specimen>
    </Section>
  );
}

/* ── Chat ────────────────────────────────────────────────────────────────── */

function PromptDemo() {
  const [submitted, setSubmitted] = useState('—');
  return (
    <div className="pg-demo">
      <PromptInput
        className="react-composer"
        placeholder="Ask PageLM about your sources…"
        aria-label="Message PageLM"
        minRows={2}
        maxRows={6}
        models={[
          { value: 'particle-1', label: 'Particle-1' },
          { value: 'gpt-6', label: 'GPT-6.2 Sol' },
        ]}
        actions={[
          { value: 'sources', label: 'Add sources', description: 'Pick files from your library' },
          { value: 'notebook', label: 'Notebook', description: 'Ground answers in a notebook' },
        ]}
        commands={[
          { value: 'quiz', label: 'quiz', description: 'Write a practice quiz' },
          { value: 'notes', label: 'notes', description: 'Turn this into SmartNotes' },
          { value: 'cards', label: 'cards', description: 'Create flashcards' },
        ]}
        onSubmit={(value, model) => setSubmitted(`${value} (${model ?? 'default'})`)}
      />
      <p className="pg-readout">Last submitted: {submitted}</p>
    </div>
  );
}

function ChatSection() {
  return (
    <Section
      id="chat"
      title="Chat"
      count={1}
      blurb="The actual beUI Prompt Input from the workspace composer: growing textarea, model menu, add menu and slash commands."
    >
      <Specimen
        name="Prompt Input"
        library="beUI"
        demo="https://beui.dev/components/agents/prompt-input"
        source="https://beui.dev/r/prompt-input.json"
        file={`${CHAT}/prompt-input.tsx`}
        note="Textarea grows to its max rows; send swaps to stop with a blur spring while loading; slash commands filter rows above the field; the add and model menus use the beUI dropdown."
        wide
        anchor="prompt-input"
      >
        <div className="pg-prompt-stage">
          <PromptDemo />
        </div>
      </Specimen>
    </Section>
  );
}

/* ── Audio ───────────────────────────────────────────────────────────────── */

function AudioSection() {
  const [level, setLevel] = useState(0.26);
  return (
    <Section
      id="audio"
      title="Audio"
      count={1}
      blurb="The beUI Voice Orb: a grainy liquid sphere whose surface and silhouette react to voice activity or an analyser."
    >
      <Specimen
        name="Voice Orb"
        library="beUI"
        demo="https://beui.dev/components/agents/voice-orb"
        source="https://beui.dev/r/voice-orb.json"
        file={`${CHAT}/voice-orb.tsx`}
        note="WebGL material with spring-smoothed activity 0–1 (or a caller-owned AnalyserNode); used on the home hero and in the Voice Tutor panel."
      >
        <div className="pg-orb-stage">
          <VoiceOrb
            className="pg-orb"
            activity={level}
            colors={['#b8c7ff', '#ffffff', '#0a0d18']}
            aria-label="Voice orb preview"
          />
          <div className="pg-levels">
            <Button variant={level < 0.15 ? 'primary' : 'secondary'} size="sm" onClick={() => setLevel(0.08)}>
              Quiet
            </Button>
            <Button variant={level >= 0.15 && level < 0.5 ? 'primary' : 'secondary'} size="sm" onClick={() => setLevel(0.38)}>
              Listening
            </Button>
            <Button variant={level >= 0.5 ? 'primary' : 'secondary'} size="sm" onClick={() => setLevel(0.82)}>
              Speaking
            </Button>
          </div>
          <p className="pg-readout">activity {level.toFixed(2)}</p>
        </div>
      </Specimen>
    </Section>
  );
}

/* ── Cards ───────────────────────────────────────────────────────────────── */

function CardDemo() {
  const [material, setMaterial] = useState('dither-amoled');
  const [selected, setSelected] = useState(true);
  return (
    <div className="pg-demo">
      <Card interactive selected={selected} onClick={() => setSelected((v) => !v)}>
        <CardHeader>
          <CardTitle as="h3">Interactive Card</CardTitle>
          <CardDescription>Press scales the card to 0.985 on SPRING_PRESS; selected adds the primary ring and shadow.</CardDescription>
        </CardHeader>
        <CardContent>Click to toggle the selected state.</CardContent>
      </Card>
      <RadioGroup
        value={material}
        onValueChange={setMaterial}
        orientation="horizontal"
        aria-label="Backdrop"
        className="pg-cards"
      >
        {backgroundModes.map(([mode, name, description]) => (
          <Card key={mode} interactive selected={material === mode} className="pg-card-demo">
            <span className="pg-card-swatch" aria-hidden="true">
              <DitherLayer mode={mode} color="blue" intensity={80} lite={false} />
            </span>
            <RadioGroupItem value={mode} label={name} description={description} />
          </Card>
        ))}
      </RadioGroup>
    </div>
  );
}

function SwipeDemo() {
  return (
    <div className="pg-deck">
      <SwipeDeck<FlashCard>
        items={flashCards}
        className="pg-deck"
        cardClassName="pg-deck-card"
        renderCard={(item) => (
          <>
            <span className="pg-deck-tag">Flashcard · {item.id}</span>
            <p className="pg-deck-q">{item.question}</p>
            <p className="pg-deck-a">{item.answer}</p>
          </>
        )}
      />
    </div>
  );
}

function AccordionDemo() {
  return (
    <BouncyAccordion
      className="pg-accordion"
      defaultValue="light"
      items={[
        { id: 'light', title: 'Light-dependent reactions', description: 'Thylakoid membranes split water, release oxygen and produce ATP and NADPH.' },
        { id: 'calvin', title: 'The Calvin cycle', description: 'Uses ATP and NADPH to fix carbon dioxide into glucose in the stroma.' },
        { id: 'exam', title: 'Exam checkpoint', description: 'Match each stage to where it happens in the chloroplast.' },
      ]}
    />
  );
}

function SlideDemo() {
  const [done, setDone] = useState(false);
  return (
    <div className="pg-col" style={{ alignItems: 'center' }}>
      <SlideConfirm width={300} label="Slide to confirm" doneLabel="Confirmed" onConfirm={() => setDone(true)} holdMs={1400} />
      <p className="pg-readout">{done ? 'Confirmed — resets after the hold.' : 'Drag the handle to the far end.'}</p>
    </div>
  );
}

function CardsSection() {
  return (
    <Section
      id="cards"
      title="Interactive cards & onboarding blocks"
      count={7}
      blurb="beUI Card and Swipe Deck, the Studio Tilt Card, and the Bencho MIT blocks PageLM's setup screen is built on."
    >
      <Specimen
        name="Card (interactive) + Radio Group"
        library="beUI"
        demo="https://beui.dev/components/motion/card"
        source="https://beui.dev/r/card.json"
        file={`${UI_KIT}/motion/card.tsx`}
        note="Card press spring + selected ring; the backdrop picker renders the real DitherLayer canvas inside each card, matching Setup."
        tags={['onboarding']}
      >
        <CardDemo />
      </Specimen>
      <Specimen
        name="Bouncy Accordion"
        library="beUI"
        demo="https://beui.dev/components/motion/bouncy-accordion"
        source="https://beui.dev/r/bouncy-accordion.json"
        file={`${UI_KIT}/motion/bouncy-accordion.tsx`}
        note="Rows bounce open and closed on weighted springs (0.55 s, bounce 0.38); one item open at a time, chevron rotates."
        tags={['onboarding']}
      >
        <AccordionDemo />
      </Specimen>
      <Specimen
        name="Swipe Deck"
        library="beUI"
        demo="https://beui.dev/components/motion/swipe-deck"
        source="https://beui.dev/r/swipe-deck.json"
        file={`${UI_KIT}/motion/swipe-deck.tsx`}
        note="Drag with tilt and shear, velocity-threshold fling, stacked depth cards, undo returns from the exit side; controls sit under the deck."
        tags={['onboarding']}
      >
        <SwipeDemo />
      </Specimen>
      <Specimen
        name="Tilt Card"
        library="beUI"
        demo="https://beui.dev/components/motion/tilt-card"
        source="https://beui.dev/r/tilt-card.json"
        file={`${STUDIO}/tilt-card.tsx`}
        note="Pointer-following 3D tilt on SPRING_MOUSE with a glare gradient tracking the cursor; skipped on touch and reduced motion."
      >
        <TiltCard max={10} className="pg-tilt">
          <div className="pg-tilt-inner">
            <strong>Notebook · Biology</strong>
            <span>Hover to tilt the card; the glare follows your pointer.</span>
          </div>
        </TiltCard>
      </Specimen>
      <Specimen
        name="Action Node"
        library="Bencho"
        demo="https://bencho.dev/blocks/action-node"
        source="https://bencho.dev/api/block-source?id=action-node"
        file={`${UI_KIT}/bencho/action-node.tsx`}
        note="Corner controls travel out on arcs from the top-right corner, one spring each with staggered targets; opens on hover, folds back in reverse."
        tags={['onboarding']}
      >
        <div className="pg-node-stage">
          <ActionNode
            name="This device"
            summary="Settings, sessions and notes live in your app config folder."
            count={4}
          />
        </div>
      </Specimen>
      <Specimen
        name="Checklist"
        library="Bencho"
        demo="https://bencho.dev/blocks/checklist"
        source="https://bencho.dev/api/block-source?id=checklist"
        file={`${UI_KIT}/bencho/checklist.tsx`}
        note="One spring per row drives the checkbox fill, tick draw and strike rule; page-level tasks are passed through the added `tasks` prop."
        tags={['onboarding']}
      >
        <div className="pg-checklist">
          <Checklist tasks={['Settings saved to this device', 'Sessions kept locally', 'Sources stay in your library']} />
        </div>
      </Specimen>
      <Specimen
        name="Slide to Confirm"
        library="Bencho"
        demo="https://bencho.dev/blocks/slide-confirm"
        source="https://bencho.dev/api/block-source?id=slide-confirm"
        file={`${UI_KIT}/bencho/slide-confirm.tsx`}
        note="Draggable handle with wash; past the end mark the track unfurls, the arrow morphs to a check and the confirmed state holds before resetting."
        tags={['onboarding']}
      >
        <SlideDemo />
      </Specimen>
    </Section>
  );
}

/* ── Backdrops & effects ─────────────────────────────────────────────────── */

function ParticleDemo() {
  const [shape, setShape] = useState('PageLM');
  return (
    <div className="pg-demo is-center">
      <ParticleMorph shape={shape} gap={4} className="pg-particle-box" />
      <Button variant="secondary" size="sm" onClick={() => setShape((s) => (s === 'PageLM' ? 'ATP' : 'PageLM'))}>
        Morph to {shape === 'PageLM' ? 'ATP' : 'PageLM'}
      </Button>
    </div>
  );
}

function WaveDemo() {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="pg-col">
      <div className="pg-wave-box">
        <WaveReveal
          revealed={revealed}
          type="center"
          duration={1.15}
          distortion={18}
          colors={['rgb(87 131 255)', '#7ec4ff', '#eb64a0', '#ffb07a', '#7fd9ee']}
          revealedContent={
            <div className="pg-wave-face">
              <strong>You’re set.</strong>
              <span>The wave carried the next screen in.</span>
            </div>
          }
        >
          <div className="pg-wave-face">
            <strong>Ready when you are.</strong>
            <span>Press Reveal to play the wave.</span>
          </div>
        </WaveReveal>
      </div>
      <div>
        <Button variant={revealed ? 'ghost' : 'primary'} size="sm" onClick={() => setRevealed((v) => !v)}>
          {revealed ? 'Reset' : 'Reveal'}
        </Button>
      </div>
    </div>
  );
}

function BackdropsSection() {
  return (
    <Section
      id="backdrops"
      title="Backgrounds & effects"
      count={3}
      blurb="The AMOLED Bayer dither field, the beUI particle morph canvas and the completion wave reveal."
    >
      <Specimen
        name="DitherLayer"
        library="PageLM"
        demo="https://beui.dev/components/motion/shader-background"
        source="n/a"
        file="src/app/(workspace)/_components/DitherLayer.tsx"
        note="Canvas Bayer dither field reacting to mode, accent and intensity with a ResizeObserver repaint; the only PageLM-authored visual."
        wide
        tags={['onboarding']}
      >
        <div className="pg-backdrop-grid">
          {backgroundModes.map(([mode, name]) => (
            <div className="pg-dither-box" key={mode}>
              <DitherLayer mode={mode} color="blue" intensity={80} lite={false} />
              <span>{name}</span>
            </div>
          ))}
        </div>
      </Specimen>
      <Specimen
        name="Particle Morph"
        library="beUI"
        demo="https://beui.dev/components/motion/particle-morph"
        source="https://beui.dev/r/particle-morph.json"
        file={`${UI_KIT}/motion/particle-morph.tsx`}
        note="Up to 5000 dots fly between shapes along curved paths with pointer scatter and a press burst; reduced motion cross-fades in 200 ms."
      >
        <ParticleDemo />
      </Specimen>
      <Specimen
        name="Wave Reveal"
        library="beUI"
        demo="https://beui.dev/components/motion/wave-reveal"
        source="https://beui.dev/r/wave-reveal.json"
        file={`${UI_KIT}/motion/wave-reveal.tsx`}
        note="Canvas wave with an SVG displacement map: gather, colour front, rim glow, then the next screen; reduced motion cross-fades in 0.2 s."
        tags={['onboarding']}
      >
        <WaveDemo />
      </Specimen>
    </Section>
  );
}

/* ── Page ────────────────────────────────────────────────────────────────── */

export default function Playground() {
  const [reduced, setReduced] = useState(false);

  return (
    <div className="pagelm-ui pg-shell">
      <link rel="stylesheet" href="/assets/workspace/fonts.css" />
      <link rel="stylesheet" href="/assets/workspace/style.css" />
      <link rel="stylesheet" href="/assets/workspace/amoled.css" />
      <link rel="stylesheet" href="/assets/workspace/vendor/studio-ui.css" />
      <link rel="stylesheet" href="/assets/workspace/refine.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/studio.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/notes-planner.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/smartnotes.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/practice.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/podcast.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/notes-react.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/study-tools.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/react.css" />

      <header className="pg-top">
        <div className="pg-top-inner">
          <span className="pg-brand">
            PageLM <span className="pg-devbadge">Dev only</span>
          </span>
          <nav className="pg-nav" aria-label="Component categories">
            {nav.map(([id, label]) => (
              <a key={id} href={`#${id}`}>{label}</a>
            ))}
          </nav>
          <span className="pg-motion">
            <Switch
              checked={reduced}
              onCheckedChange={setReduced}
              ariaLabel="Force reduced motion"
              label={reduced ? 'Motion paused' : 'Motion on'}
            />
          </span>
        </div>
      </header>

      <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>
        <main className="pg-page">
          <div className="pg-hero">
            <p className="pg-kicker">PageLM design system</p>
            <h1 className="pg-title">Component playground</h1>
            <p className="pg-lede">
              Live specimens of the adapted AMOLED components PageLM actually renders, each labelled with its
              original component name, source library and upstream file. Every specimen uses the shared kit directly —
              nothing here is re-drawn for the playground.
            </p>
            <p className="pg-notice">
              <Flame size={14} aria-hidden="true" /> Development route only — excluded from production builds.
            </p>
          </div>

          <ButtonsSection />
          <InputsSection />
          <SwitchesSection />
          <MenusSection />
          <SelectorsSection />
          <OverlaysSection />
          <NavigationSection />
          <LoadingSection />
          <DataSection />
          <TextSection />
          <ChatSection />
          <AudioSection />
          <CardsSection />
          <BackdropsSection />
        </main>
      </MotionConfig>
    </div>
  );
}
