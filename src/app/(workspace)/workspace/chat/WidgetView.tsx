'use client';

import { useMemo, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import {
  is_editable_widget,
  parse_widget_artifact,
  widget_artifact_schema,
  WIDGET_LIMITS,
  type EditableWidgetData,
  type WidgetArtifactData,
  type WidgetOutput,
  type WidgetParameter,
} from './p2-client-helpers';
import { chat_artifact_title } from '../../../../modules/workspace/chat-artifacts';
import './chat-widgets.css';
import { FormulaWidget } from '../../../../components/pagelm/chat-widgets/FormulaWidget';
import { QuizWidget } from '../../../../components/pagelm/chat-widgets/QuizWidget';
import { ExplainerWidget } from '../../../../components/pagelm/chat-widgets/ExplainerWidget';
import { ComparisonWidget } from '../../../../components/pagelm/chat-widgets/ComparisonWidget';
import { ProgressWidget } from '../../../../components/pagelm/chat-widgets/ProgressWidget';

const ThreeWidget = dynamic(
  () => import('../../../../components/pagelm/chat-widgets/ThreeWidget'),
  {
    ssr: false,
    loading: () => (
      <div className="cw-root pagelm-ui">
        <p className="cw-loading" role="status">Loading 3D study scene…</p>
      </div>
    ),
  },
);

export function WidgetView({ title, data }: { title: string; data: WidgetArtifactData }) {
  if (is_editable_widget(data)) {
    return <FormulaWidget title={title} data={data} />;
  }
  if (data.widgetType === 'quiz') return <QuizWidget title={title} data={data} />;
  if (data.widgetType === 'explainer') return <ExplainerWidget title={title} data={data} />;
  if (data.widgetType === 'comparison') return <ComparisonWidget title={title} data={data} />;
  if (data.widgetType === 'progress') return <ProgressWidget title={title} data={data} />;
  if (
    data.widgetType === 'three-molecule'
    || data.widgetType === 'three-math-surface'
    || data.widgetType === 'three-physics-lab'
    || data.widgetType === 'three-astronomy'
    || data.widgetType === 'three-cross-section'
  ) {
    return <ThreeWidget title={title} data={data} />;
  }
  return null;
}

export function WidgetEditor({
  data,
  initialTitle,
  stale,
  saving,
  onCancel,
  onSave,
}: {
  data: EditableWidgetData;
  initialTitle: string;
  stale: boolean;
  saving: boolean;
  onCancel: () => void;
  onSave: (title: string, nextData: WidgetArtifactData) => Promise<void>;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [subtitle, setSubtitle] = useState(data.subtitle);
  const [params, setParams] = useState<WidgetParameter[]>(() => structuredClone(data.parameters));
  const [outputs, setOutputs] = useState<WidgetOutput[]>(() => structuredClone(data.outputs));
  const [validationError, setValidationError] = useState('');

  function updateSliderField(index: number, field: 'label' | 'unit' | 'min' | 'max' | 'step' | 'defaultValue', raw: string) {
    setParams((prev) =>
      prev.map((p, i) => {
        if (i !== index || p.kind !== 'slider') return p;
        if (field === 'label' || field === 'unit') {
          return { ...p, [field]: raw };
        }
        const num = Number(raw);
        return { ...p, [field]: Number.isFinite(num) ? num : 0 };
      }),
    );
  }

  function updateOutputField(index: number, field: 'label' | 'unit' | 'formula' | 'precision', raw: string) {
    setOutputs((prev) =>
      prev.map((o, i) => {
        if (i !== index) return o;
        if (field === 'precision') {
          const p = Math.max(0, Math.min(6, Number.parseInt(raw, 10) || 0));
          return { ...o, precision: p };
        }
        return { ...o, [field]: raw };
      }),
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError('');
    const parsedTitle = chat_artifact_title.safeParse(title);
    if (!parsedTitle.success) {
      setValidationError('Enter a clean widget title (1–120 characters, no HTML).');
      return;
    }
    const candidate = {
      version: 1 as const,
      format: 'widget' as const,
      ...(data.widgetType ? { widgetType: data.widgetType } : {}),
      subtitle: subtitle.trim(),
      parameters: params,
      outputs,
      ...(data.curve ? { curve: data.curve } : {}),
      ...(data.presets ? { presets: data.presets } : {}),
    };
    const checked = widget_artifact_schema.safeParse(candidate);
    if (!checked.success) {
      setValidationError(checked.error.issues[0]?.message || 'Widget parameters or formulas are invalid.');
      return;
    }
    await onSave(parsedTitle.data, checked.data);
  }

  const parsedPreview = useMemo(() => {
    const parsed = parse_widget_artifact({
      version: 1,
      format: 'widget',
      ...(data.widgetType ? { widgetType: data.widgetType } : {}),
      subtitle: subtitle.trim() || data.subtitle,
      parameters: params,
      outputs,
      ...(data.curve ? { curve: data.curve } : {}),
    });
    return parsed && is_editable_widget(parsed) ? parsed : null;
  }, [subtitle, data.subtitle, data.curve, data.widgetType, params, outputs]);

  return (
    <form className="chat-data-editor chat-widget-editor" onSubmit={(e) => void handleSubmit(e)}>
      <div className="chat-widget-editor-grid">
        <label>
          <span>Widget title</span>
          <input
            type="text"
            maxLength={120}
            value={title}
            disabled={saving || stale}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          <span>Subtitle</span>
          <input
            type="text"
            maxLength={240}
            value={subtitle}
            disabled={saving || stale}
            onChange={(e) => setSubtitle(e.target.value)}
          />
        </label>
      </div>

      <fieldset className="chat-widget-fieldset" disabled={saving || stale}>
        <legend>Parameters ({params.length}/{WIDGET_LIMITS.MAX_PARAMS})</legend>
        {params.map((p, idx) =>
          p.kind === 'slider' ? (
            <div key={p.id} className="chat-widget-edit-row">
              <code className="chat-widget-ident">{p.id}</code>
              <input
                type="text"
                aria-label={`Parameter ${p.id} label`}
                value={p.label}
                placeholder="Label"
                onChange={(e) => updateSliderField(idx, 'label', e.target.value)}
              />
              <input
                type="text"
                aria-label={`Parameter ${p.id} unit`}
                value={p.unit ?? ''}
                placeholder="Unit"
                onChange={(e) => updateSliderField(idx, 'unit', e.target.value)}
              />
              <input
                type="number"
                step="any"
                aria-label={`Parameter ${p.id} min`}
                value={p.min}
                onChange={(e) => updateSliderField(idx, 'min', e.target.value)}
              />
              <input
                type="number"
                step="any"
                aria-label={`Parameter ${p.id} max`}
                value={p.max}
                onChange={(e) => updateSliderField(idx, 'max', e.target.value)}
              />
              <input
                type="number"
                step="any"
                aria-label={`Parameter ${p.id} default`}
                value={p.defaultValue}
                onChange={(e) => updateSliderField(idx, 'defaultValue', e.target.value)}
              />
            </div>
          ) : (
            <div key={p.id} className="chat-widget-edit-row">
              <code className="chat-widget-ident">{p.id}</code>
              <span>{p.label} ({p.kind})</span>
            </div>
          ),
        )}
      </fieldset>

      <fieldset className="chat-widget-fieldset" disabled={saving || stale}>
        <legend>Formula Outputs ({outputs.length}/{WIDGET_LIMITS.MAX_OUTPUTS})</legend>
        {outputs.map((out, idx) => (
          <div key={out.id} className="chat-widget-edit-output">
            <code className="chat-widget-ident">{out.id}</code>
            <input
              type="text"
              aria-label={`Output ${out.id} label`}
              value={out.label}
              placeholder="Label"
              onChange={(e) => updateOutputField(idx, 'label', e.target.value)}
            />
            <input
              type="text"
              aria-label={`Output ${out.id} formula`}
              value={out.formula}
              placeholder="Deterministic formula"
              onChange={(e) => updateOutputField(idx, 'formula', e.target.value)}
            />
            <input
              type="text"
              aria-label={`Output ${out.id} unit`}
              value={out.unit ?? ''}
              placeholder="Unit"
              onChange={(e) => updateOutputField(idx, 'unit', e.target.value)}
            />
          </div>
        ))}
      </fieldset>

      {parsedPreview && (
        <div className="chat-widget-preview-box">
          <div className="chat-data-kind">Live preview</div>
          <WidgetView title={title || initialTitle} data={parsedPreview} />
        </div>
      )}

      {validationError && <p className="chat-data-error" role="alert">{validationError}</p>}

      <div className="chat-data-actions">
        <button type="submit" className="chat-btn-primary" disabled={saving || stale}>
          {saving ? 'Saving…' : 'Save widget'}
        </button>
        <button type="button" className="chat-link" onClick={onCancel} disabled={saving}>
          {stale ? 'Reload saved version' : 'Cancel'}
        </button>
      </div>
    </form>
  );
}
