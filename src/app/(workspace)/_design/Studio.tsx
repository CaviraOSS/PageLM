'use client';

import { useMemo, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { useWorkspace } from '../_components/WorkspaceProvider';
import ToolGlyph, { type GlyphKind } from './ToolGlyph';
import './studio.css';

type Category = 'Create' | 'Study' | 'STEM' | 'Assess' | 'Plan';

type Tool = {
  route: string;
  label: string;
  description: string;
  category: Category;
  glyph: GlyphKind;
};

const tools: Tool[] = [
  { route: 'notes', label: 'SmartNotes', description: 'A designed study guide from a topic, notes or a source', category: 'Create', glyph: 'notes' },
  { route: 'slides', label: 'Slide Studio', description: 'Presentation decks with formulas, diagrams and export', category: 'Create', glyph: 'slides' },
  { route: 'infographics', label: 'Infographic Studio', description: 'Visual posters, timelines and comparison matrices', category: 'Create', glyph: 'infographic' },
  { route: 'podcast', label: 'Podcast', description: 'A two-voice lesson you can listen to on a walk', category: 'Create', glyph: 'wave' },
  { route: 'whiteboard', label: 'Whiteboard', description: 'Infinite canvas for sketching ideas and concept cards', category: 'Create', glyph: 'board' },
  { route: 'video', label: 'Video overview', description: 'A narrated storyboard built from a topic', category: 'Create', glyph: 'film' },
  { route: 'report', label: 'Report', description: 'Briefings, guides and FAQs with clear structure', category: 'Create', glyph: 'report' },

  { route: 'cards', label: 'Flashcards', description: 'Layered cards with spaced review and imports', category: 'Study', glyph: 'cards' },
  { route: 'quiz', label: 'Practice quiz', description: 'Multiple-choice checks with explanations', category: 'Study', glyph: 'quiz' },
  { route: 'mindmap', label: 'Mind map', description: 'A concept map you can pan, zoom and edit', category: 'Study', glyph: 'map' },
  { route: 'transcript', label: 'Voice transcribe', description: 'Turn a recording into study material', category: 'Study', glyph: 'mic' },
  { route: 'debate', label: 'Debate', description: 'Argue both sides to test an idea', category: 'Study', glyph: 'debate' },

  { route: 'simulations', label: 'Simulations', description: 'Interactive physics, chemistry and math labs', category: 'STEM', glyph: 'atom' },
  { route: 'math-lab', label: 'Math Lab', description: 'Symbolic algebra, calculus and linear systems', category: 'STEM', glyph: 'sigma' },
  { route: 'code-lab', label: 'Code Lab', description: 'Coding exercises with tests and complexity notes', category: 'STEM', glyph: 'code' },
  { route: 'concept-atlas', label: 'Concept Atlas', description: 'A knowledge graph across all of your sources', category: 'STEM', glyph: 'constellation' },

  { route: 'exam', label: 'ExamLab', description: 'Timed practice papers with review', category: 'Assess', glyph: 'exam' },
  { route: 'viva', label: 'Viva Studio', description: 'Oral exam rehearsal with a Socratic examiner', category: 'Assess', glyph: 'viva' },
  { route: 'assignments', label: 'Assignment Studio', description: 'Problem sets, worksheets and rubrics', category: 'Assess', glyph: 'rubric' },
  { route: 'answer-evaluator', label: 'Answer Evaluator', description: 'Grade written answers against a rubric', category: 'Assess', glyph: 'mark' },

  { route: 'planner', label: 'Homework planner', description: 'Plan study blocks around your deadlines', category: 'Plan', glyph: 'calendar' },
  { route: 'courses', label: 'Course Builder', description: 'Lay out a multi-week syllabus', category: 'Plan', glyph: 'stack' },
  { route: 'companion', label: 'Study companion', description: 'Plan a focused session with a guide', category: 'Plan', glyph: 'companion' },
  { route: 'learning', label: 'Learning profile', description: 'Your goals, streaks and strongest topics', category: 'Plan', glyph: 'chart' },
];

const categories: ('All' | Category)[] = ['All', 'Create', 'Study', 'STEM', 'Assess', 'Plan'];
const categoryNotes: Record<'All' | Category, string> = {
  All: 'Every tool in the studio',
  Create: 'Make notes, decks and audio from your material',
  Study: 'Review, practice and connect ideas',
  STEM: 'Labs, solvers and technical practice',
  Assess: 'Test yourself the way a course would',
  Plan: 'Organise the work ahead',
};

export default function Studio() {
  const { navigate } = useWorkspace();
  const [category, setCategory] = useState<'All' | Category>('All');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const base: Record<string, number> = { All: tools.length };
    for (const tool of tools) base[tool.category] = (base[tool.category] ?? 0) + 1;
    return base;
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tools.filter(tool => {
      if (category !== 'All' && tool.category !== category) return false;
      if (!needle) return true;
      return `${tool.label} ${tool.description} ${tool.category}`.toLowerCase().includes(needle);
    });
  }, [category, query]);

  return (
    <section className="lm-studio" aria-label="Studio">
      <div className="lm-studio__inner">
        <header className="lm-studio__head">
          <div>
            <p className="lm-studio__kicker">Studio</p>
            <h1 className="lm-studio__title">Make something from what you&apos;re learning.</h1>
          </div>
          <label className="lm-studio__search">
            <Search size={14} strokeWidth={1.6} aria-hidden="true" />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Find a tool…"
              aria-label="Find a Studio tool"
              spellCheck={false}
            />
            <kbd>{visible.length}</kbd>
          </label>
        </header>

        <div className="lm-studio__body">
          <nav className="lm-studio__rail" aria-label="Tool categories">
            {categories.map(item => (
              <button
                key={item}
                type="button"
                className={`lm-catrow${category === item ? ' is-active' : ''}`}
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                <span>{item}</span>
                <em>{counts[item] ?? 0}</em>
              </button>
            ))}
            <p className="lm-studio__rail-note">{categoryNotes[category]}</p>
          </nav>

          <div className="lm-studio__shelf">
            {visible.map((tool, index) => (
              <button
                key={tool.route}
                type="button"
                className="lm-toolrow"
                style={{ animationDelay: `${Math.min(index, 12) * 28}ms` }}
                onClick={() => navigate(tool.route)}
              >
                <span className="lm-toolrow__glyph"><ToolGlyph kind={tool.glyph} /></span>
                <span className="lm-toolrow__text">
                  <strong>{tool.label}</strong>
                  <span>{tool.description}</span>
                </span>
                <ArrowUpRight size={16} strokeWidth={1.6} aria-hidden="true" className="lm-toolrow__go" />
              </button>
            ))}
            {visible.length === 0 && (
              <div className="lm-studio__empty">
                <p>No tool matches “{query}”.</p>
                <button type="button" className="lm-btn" onClick={() => { setQuery(''); setCategory('All'); }}>Show every tool</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
