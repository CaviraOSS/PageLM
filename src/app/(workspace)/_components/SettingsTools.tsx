'use client';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { custom_instruction_state, instruction_template } from '../../../modules/llm/instructions';
import type { usage_summary_data as UsageSummary } from '../../../modules/llm/usage';
import {
  jsonPost, settingsHeading, settingsNote, settingsPanel,
  settingsRequest, settingsRow, settingsStack, SettingsError, SettingsLoading, useSettingsResource,
} from './ProviderSettings';
import { useWorkspace } from './WorkspaceProvider';
import { Button } from './ui-kit/components/wensity/button';
import { Input } from './ui-kit/components/wensity/input';
import { Switch } from './ui-kit/components/wensity/switch';
import { Textarea } from './ui-kit/components/wensity/text-area';

type SettingsSection = 'instructions' | 'usage' | 'cost';
type Instructions = { settings: custom_instruction_state; templates: instruction_template[] };
type InstructionDraft = Pick<custom_instruction_state, 'enabled' | 'text'>;
type Rates = UsageSummary['pricing']['default'];
type PricingTarget = { default: true } | { provider: string; model: string };
type PricingUpdate = PricingTarget & (Rates | { reset: true });

const instructionUrl = '/api/v1/instructions';
const maxInstructions = 8000;
let unsavedInstructions: InstructionDraft | undefined;

const tokens = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { currency: 'USD', style: 'currency', maximumFractionDigits: 6 });
const date = (value: number) => new Date(value).toLocaleString();
const grid = '[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,112px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:8px]';
const fieldStyle = '[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:4px] [&:where(*,#tw-sheet-style)]:[min-width:0] [&:where(*,#tw-sheet-style)]:[font-size:13px]';

function InstructionsSettings() {
  const { toast } = useWorkspace();
  const resource = useSettingsResource<Instructions>(instructionUrl, 'Could not load custom instructions.');
  const [draft, setDraft] = useState(unsavedInstructions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const current = draft ?? resource.data?.settings;

  function edit(value: InstructionDraft) {
    unsavedInstructions = value;
    setDraft(value);
    setError('');
  }

  async function save(value: InstructionDraft) {
    if (pending.current) return;
    if (value.enabled && !value.text.trim()) {
      setError('Write an instruction or choose a template before enabling custom instructions.');
      editor.current?.focus();
      return;
    }
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const data = await settingsRequest<Instructions>(instructionUrl, 'Could not save custom instructions.', jsonPost({ enabled: value.enabled, text: value.text }));
      unsavedInstructions = undefined;
      setDraft(undefined);
      resource.replace(data);
      toast(!value.text.trim() ? 'Custom instructions cleared.' : 'Custom instructions saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save custom instructions.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <div className={settingsStack}>
    <p className={settingsNote}>Add instructions that apply to future chats and generated study material.</p>
    {resource.loading && <SettingsLoading>Loading custom instructions…</SettingsLoading>}
    <SettingsError error={resource.error} retry={resource.refresh} />
    {resource.data && current && <>
      {!!resource.data.templates.length && <section className={settingsPanel} aria-label="Instruction templates">
        <h3 className={settingsHeading}>Templates</h3>
        <div className={grid}>{resource.data.templates.map(template => <Button className="[&:where(*,#tw-sheet-style)]:[flex-direction:column] [&:where(*,#tw-sheet-style)]:[align-items:flex-start]! [&:where(*,#tw-sheet-style)]:[justify-content:flex-start]! [&:where(*,#tw-sheet-style)]:[height:auto] [&:where(*,#tw-sheet-style)]:[padding-block:10px] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[white-space:normal]" variant={template.text.trim() === current.text.trim() ? 'default' : 'outline'} size="sm" key={template.id} type="button" disabled={busy} aria-pressed={template.text.trim() === current.text.trim()} onClick={() => {
          edit({ enabled: true, text: template.text });
          editor.current?.focus({ preventScroll: true });
        }}>
          <strong>{template.title}</strong><span className={settingsNote}>{template.description}</span>
        </Button>)}</div>
      </section>}
      <form className={settingsPanel} onSubmit={event => { event.preventDefault(); void save(current); }}>
        <div className={settingsRow}>
          <h3 className={settingsHeading}>Custom instructions</h3>
          <Switch label="Enabled" switchSize="sm" checked={current.enabled} disabled={busy} onCheckedChange={enabled => edit({ enabled, text: current.text })} />
        </div>
        <Textarea ref={editor} variant="filled" resize="vertical" rows={7} maxLength={maxInstructions} disabled={busy} value={current.text} aria-label="Custom instructions" placeholder="Example: Start each explanation with an everyday example." onChange={event => edit({ enabled: current.enabled, text: event.target.value })} />
        <p className={settingsNote}>{tokens.format(current.text.length)} / {tokens.format(maxInstructions)} characters</p>
        <SettingsError error={error} />
        <div className={settingsRow}>
          <Button type="submit" variant="default" size="sm" disabled={busy}>{busy ? 'Saving…' : 'Save instructions'}</Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void save({ enabled: false, text: '' })}>Clear instructions</Button>
        </div>
        {resource.data.settings.updated > 0 && <p className={settingsNote}>Last saved {date(resource.data.settings.updated)}</p>}
      </form>
    </>}
  </div>;
}

function UsageTable({ title, headings, children }: { title: string; headings: string[]; children: ReactNode }) {
  const cell = '[&:where(*,#tw-sheet-style)]:[padding:8px] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[border-bottom:1px_solid_#29292d]';
  return <section className={settingsPanel} aria-label={title}>
    <h3 className={settingsHeading}>{title}</h3>
    <div role="region" aria-label={title} tabIndex={0} className="[&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[max-width:100%]">
      <table className={`[&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[border-collapse:collapse] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)_td]:[padding:8px] [&:where(*,#tw-sheet-style)_td]:[border-bottom:1px_solid_#222226]`}>
        <thead><tr>{headings.map(item => <th key={item} className={cell} scope="col">{item}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  </section>;
}

function UsageLedger({ data }: { data: UsageSummary }) {
  const { totals, models, recent } = data;
  return <>
    <dl className={grid}>
      {([
        ['Requests', totals.requests], ['Input tokens', totals.input_tokens], ['Output tokens', totals.output_tokens],
        ['Total tokens', totals.total_tokens], ['Estimated requests', totals.estimated_requests],
      ] as const).map(([label, value]) => <div key={label} className={settingsPanel}><dt className={settingsNote}>{label}</dt><dd className={settingsHeading}>{tokens.format(value)}</dd></div>)}
    </dl>
    {models.length ? <UsageTable title="Usage by model" headings={['Provider', 'Model', 'Requests', 'Input', 'Output', 'Total', 'Estimated']}>
      {models.map(item => <tr key={`${item.provider}/${item.model}`}>
        <td>{item.provider}</td><td>{item.model}</td><td>{tokens.format(item.requests)}</td><td>{tokens.format(item.input_tokens)}</td><td>{tokens.format(item.output_tokens)}</td><td>{tokens.format(item.total_tokens)}</td><td>{tokens.format(item.estimated_requests)}</td>
      </tr>)}
    </UsageTable> : <p className={settingsNote}>No model usage has been recorded yet.</p>}
    {!!recent.length && <UsageTable title="Recent requests" headings={['When', 'Provider', 'Model', 'Source', 'Tokens', 'Count']}>
      {recent.map(item => <tr key={item.id}>
        <td>{date(item.at)}</td><td>{item.provider}</td><td>{item.model}</td><td>{item.source}</td><td>{tokens.format(item.total_tokens)}</td><td>{item.estimated ? 'Estimated' : 'Reported'}</td>
      </tr>)}
    </UsageTable>}
  </>;
}

function PriceForm({ title, description, rates, target, custom, busy, update }: {
  title: string; description?: string; rates: Rates; target: PricingTarget; custom: boolean;
  busy: boolean; update: (payload: PricingUpdate) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    update({ ...target, input_per_million: Number(data.get('input_per_million')), output_per_million: Number(data.get('output_per_million')) });
  }
  return <form className={`${settingsStack} [&:where(*,#tw-sheet-style)]:[padding-block:10px] [&:where(*,#tw-sheet-style)]:[border-top:1px_solid_#28282d]`} onSubmit={submit}>
    <div><strong>{title}</strong>{description && <p className={settingsNote}>{description}</p>}</div>
    <div className={grid}>
      <div className={fieldStyle}><Input label="Input (USD)" inputSize="sm" type="number" name="input_per_million" required min={0} max={10000} step="any" key={`input-${rates.input_per_million}`} defaultValue={rates.input_per_million} disabled={busy} /></div>
      <div className={fieldStyle}><Input label="Output (USD)" inputSize="sm" type="number" name="output_per_million" required min={0} max={10000} step="any" key={`output-${rates.output_per_million}`} defaultValue={rates.output_per_million} disabled={busy} /></div>
    </div>
    <div className={settingsRow}>
      <Button type="submit" variant="outline" size="sm" disabled={busy}>Save rate</Button>
      {custom && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => update({ ...target, reset: true })}>Reset rate</Button>}
    </div>
  </form>;
}

function UsageSettings({ cost }: { cost: boolean }) {
  const { toast } = useWorkspace();
  const resource = useSettingsResource<UsageSummary>('/api/v1/usage', 'Could not load token usage.');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const data = resource.data;
  const busy = saving || resource.loading;

  async function update(payload: PricingUpdate) {
    if (pending.current || busy) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await settingsRequest<UsageSummary>('/api/v1/usage/pricing', 'Could not update pricing.', jsonPost(payload));
      resource.replace(result);
      toast('reset' in payload ? 'Pricing rate reset.' : 'Pricing rate saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update pricing.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <div className={settingsStack}>
    <p className={settingsNote}>{cost ? 'Estimated spend in USD, based on recorded token counts and rates per million tokens. Your provider’s billing dashboard shows the actual cost.' : 'Token counts from completed requests on this PageLM server. If a provider does not report usage, PageLM estimates the count.'}</p>
    {resource.loading && <SettingsLoading>{cost ? 'Loading estimated cost…' : 'Loading token usage…'}</SettingsLoading>}
    <SettingsError error={resource.error} retry={resource.refresh} />
    <SettingsError error={error} />
    {data && <>
      <div className={settingsRow}>
        <span className={settingsNote}>Updated {date(data.generated_at)}</span>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={resource.refresh}>Refresh</Button>
      </div>
      {cost ? <>
        <section className={settingsPanel} aria-label="Estimated total">
          <h3 className={settingsHeading}>Estimated total</h3>
          <strong>{money.format(data.totals.estimated_cost_usd)}</strong>
          <span className={settingsNote}>{tokens.format(data.totals.requests)} requests · {tokens.format(data.totals.total_tokens)} tokens</span>
        </section>
        <section className={settingsPanel} aria-label="Model pricing">
          <h3 className={settingsHeading}>Model rates per million tokens</h3>
          {data.models.length ? data.models.map(row => <PriceForm key={JSON.stringify([row.provider, row.model, row.custom_rate])} title={`${row.provider} · ${row.model}`}
            description={`${money.format(row.cost_usd)} estimated${row.custom_rate ? ' · Custom rate' : ''}`} rates={row}
            target={{ provider: row.provider, model: row.model }} custom={row.custom_rate} busy={busy} update={update} />)
            : <p className={settingsNote}>Models will appear here after their first recorded request.</p>}
        </section>
        <section className={settingsPanel} aria-label="Default pricing">
          <h3 className={settingsHeading}>Default rate per million tokens</h3>
          <p className={settingsNote}>Used when a model has no reference rate or custom override.</p>
          <PriceForm key={String(data.pricing.default_custom)} title={data.pricing.default_custom ? 'Custom default' : 'Reference default'}
            rates={data.pricing.default} target={{ default: true }} custom={data.pricing.default_custom} busy={busy} update={update} />
        </section>
      </> : <UsageLedger data={data} />}
    </>}
  </div>;
}

export function SettingsTools({ section }: { section: SettingsSection }) {
  return section === 'instructions' ? <InstructionsSettings /> : <UsageSettings cost={section === 'cost'} />;
}

export default SettingsTools;
