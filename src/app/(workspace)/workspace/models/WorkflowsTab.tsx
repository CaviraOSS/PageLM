'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SettingsError, SettingsLoading, jsonPost, settingsButton, settingsHeading, settingsInput, settingsNote,
  settingsPanel, settingsPrimary, settingsRequest, settingsRow, settingsStack
} from '../../_components/ProviderSettings';
import { useWorkspace } from '../../_components/WorkspaceProvider';

type NodeType = 'ingest_source' | 'extract_concepts' | 'generate_smartnotes' | 'create_flashcards' | 'schedule_planner' | 'model' | 'template' | 'tool';
type FlowNode = { id: string; type: NodeType; label: string; x: number; y: number; config: Record<string, unknown> };
type FlowEdge = { id: string; from: string; to: string };
type Workflow = { id: string; name: string; description: string; nodes: FlowNode[]; edges: FlowEdge[]; updated_at: number };
type Template = { id: string; name: string; description: string; nodes: FlowNode[]; edges: FlowEdge[] };
type NodeState = { node_id: string; type: string; label: string; status: 'ok' | 'failed' | 'skipped'; duration_ms: number; output: Record<string, unknown> | null; error: string | null };
type WorkflowRun = { id: string; workflow_id: string; status: string; input: Record<string, unknown>; node_states: NodeState[]; output: Record<string, unknown> | null; error: string | null; started_at: number; finished_at: number | null };

const NODE_TYPES: NodeType[] = ['ingest_source', 'extract_concepts', 'generate_smartnotes', 'create_flashcards', 'schedule_planner', 'model', 'template', 'tool'];
const NODE_WIDTH = 196;
const CANVAS_WIDTH = 1460;
const CANVAS_HEIGHT = 640;
const defaultConfig: Record<NodeType, Record<string, unknown>> = {
  ingest_source: { title: '' },
  extract_concepts: { mode: 'auto' },
  generate_smartnotes: { mode: 'auto' },
  create_flashcards: { mode: 'auto', count: 6 },
  schedule_planner: { due_days: 1, est_mins: 45, priority: 3 },
  model: { prompt: 'Summarize the upstream material into exam-focused notes.', task: 'study' },
  template: { template: '{{input.topic}}' },
  tool: { tool_id: '' }
};

const badge = '[&:where(*,#tw-sheet-style)]:[display:inline-flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:3px_7px] [&:where(*,#tw-sheet-style)]:[border-radius:999px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#2d2d33] [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#b7b7c0]';
const fieldLabel = '[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2] [&:where(*,#tw-sheet-style)]:[min-width:0]';
const preStyle = `${settingsNote} [&:where(*,#tw-sheet-style)]:[max-height:230px] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[padding:10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[background:#08080a] [&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[white-space:pre-wrap]`;
const statusColor = (status: string) => status === 'completed' || status === 'ok' ? '#8fe3b0' : status === 'failed' ? '#ff9b9b' : status === 'cancelled' ? '#ffd28a' : '#a9c2ff';

let nodeSerial = 0;
const nextNodeId = (type: NodeType) => `${type.replace(/_/g, '-')}-${++nodeSerial}`;

const wouldCycle = (edges: FlowEdge[], from: string, to: string) => {
  if (from === to) return true;
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) adjacency.set(edge.from, [...(adjacency.get(edge.from) || []), edge.to]);
  const stack = [to];
  const seen = new Set<string>();
  while (stack.length) {
    const current = stack.pop()!;
    if (current === from) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    stack.push(...(adjacency.get(current) || []));
  }
  return false;
};

export function WorkflowsTab() {
  const { toast } = useWorkspace();
  const [workflows, setWorkflows] = useState<Array<Workflow & { node_count?: number; edge_count?: number }>>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [edges, setEdges] = useState<FlowEdge[]>([]);
  const [selectedNode, setSelectedNode] = useState('');
  const [configText, setConfigText] = useState('{}');
  const [edgeTarget, setEdgeTarget] = useState('');
  const [runInput, setRunInput] = useState('{\n  "topic": "Photosynthesis",\n  "text": "Photosynthesis converts light energy into chemical energy stored in glucose. Chlorophyll absorbs light in the chloroplast, driving the light-dependent reactions and the Calvin cycle.",\n  "mode": "auto"\n}');
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const drag = useRef<{ id: string; offsetX: number; offsetY: number; left: number; top: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const selectWorkflow = useCallback((workflow: Workflow) => {
    setSelectedId(workflow.id);
    setName(workflow.name);
    setDescription(workflow.description || '');
    setNodes(workflow.nodes.map(node => ({ ...node, config: { ...node.config } })));
    setEdges(workflow.edges.map(edge => ({ ...edge })));
    setSelectedNode(workflow.nodes[0]?.id || '');
    setEdgeTarget('');
    setRun(null);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await settingsRequest<{ workflows: Array<Workflow & { node_count?: number; edge_count?: number }>; templates: Template[] }>('/api/v1/workflows', 'Could not load workflows.');
      setWorkflows(result.workflows || []);
      setTemplates(result.templates || []);
      if (result.workflows?.length) {
        const current = result.workflows.find(item => item.id === selectedId) || result.workflows[0];
        selectWorkflow(current);
      } else {
        setSelectedId('');
        setNodes([]);
        setEdges([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load workflows.');
    } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectWorkflow]);

  useEffect(() => { void load(); }, [load]);

  const current = workflows.find(workflow => workflow.id === selectedId) || null;
  const selected = nodes.find(node => node.id === selectedNode) || null;
  const selectedType = selected?.type;

  useEffect(() => {
    const node = nodes.find(item => item.id === selectedNode);
    try {
      setConfigText(JSON.stringify(node?.config ?? {}, null, 2));
    } catch {
      setConfigText('{}');
    }
    // Only refresh the editor when switching nodes, workflows, or node types.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode, selectedId, selectedType]);

  function setNodeConfigText(value: string) {
    setConfigText(value);
    if (!selectedNode) return;
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        setNodes(currentNodes => currentNodes.map(node => node.id === selectedNode ? { ...node, config: parsed as Record<string, unknown> } : node));
      }
    } catch { /* keep editing until valid JSON */ }
  }

  function addNode(type: NodeType) {
    if (nodes.length >= 30) { setError('Workflow supports at most 30 nodes.'); return; }
    const id = nextNodeId(type);
    const index = nodes.length;
    const node: FlowNode = { id, type, label: type.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase()), x: 40 + (index % 4) * 230, y: 50 + Math.floor(index / 4) * 130, config: { ...defaultConfig[type] } };
    setNodes(currentNodes => [...currentNodes, node]);
    setSelectedNode(id);
    setEdgeTarget('');
  }

  function removeNode(id: string) {
    setNodes(currentNodes => currentNodes.filter(node => node.id !== id));
    setEdges(currentEdges => currentEdges.filter(edge => edge.from !== id && edge.to !== id));
    if (selectedNode === id) setSelectedNode('');
    setEdgeTarget('');
  }

  function addEdge() {
    if (!selectedNode || !edgeTarget || selectedNode === edgeTarget) return;
    if (edges.some(edge => edge.from === selectedNode && edge.to === edgeTarget)) return;
    if (wouldCycle(edges, selectedNode, edgeTarget)) { setError('That connection would create a cycle; workflows must be a DAG.'); return; }
    setEdges(currentEdges => [...currentEdges, { id: `${selectedNode}-${edgeTarget}`, from: selectedNode, to: edgeTarget }]);
    setEdgeTarget('');
    setError('');
  }

  async function createFromTemplate(template: Template) {
    if (busy) return;
    setBusy(`template-${template.id}`);
    setError('');
    try {
      const workflow = await settingsRequest<Workflow>('/api/v1/workflows', 'Could not create workflow.', jsonPost({ template_id: template.id }));
      setWorkflows(currentWorkflows => [workflow, ...currentWorkflows]);
      selectWorkflow(workflow);
      toast('Workflow created from template.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create workflow.');
    } finally { setBusy(''); }
  }

  async function createBlank() {
    if (busy) return;
    setBusy('blank');
    setError('');
    try {
      const workflow = await settingsRequest<Workflow>('/api/v1/workflows', 'Could not create workflow.', jsonPost({
        name: 'Untitled study workflow',
        description: '',
        nodes: [{ id: 'ingest-1', type: 'ingest_source', label: 'Ingest Source', x: 60, y: 160, config: {} }],
        edges: []
      }));
      setWorkflows(currentWorkflows => [workflow, ...currentWorkflows]);
      selectWorkflow(workflow);
      toast('Blank workflow created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create workflow.');
    } finally { setBusy(''); }
  }

  function parsedConfig() {
    try {
      const parsed = JSON.parse(configText || '{}') as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return parsed as Record<string, unknown>;
    } catch { return null; }
  }

  async function saveWorkflow(): Promise<boolean> {
    if (!current || busy) return false;
    const config = parsedConfig();
    if (config === null) { setError('Node config must be valid JSON object.'); return false; }
    setBusy('save');
    setError('');
    try {
      const payloadNodes = nodes.map(node => node.id === selectedNode ? { ...node, config } : node);
      const workflow = await settingsRequest<Workflow>(`/api/v1/workflows/${current.id}`, 'Could not save workflow.', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, description, nodes: payloadNodes, edges }) });
      setWorkflows(currentWorkflows => currentWorkflows.map(item => item.id === workflow.id ? { ...item, ...workflow } : item));
      setNodes(workflow.nodes.map(node => ({ ...node, config: { ...node.config } })));
      setEdges(workflow.edges.map(edge => ({ ...edge })));
      toast('Workflow saved.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save workflow.');
      return false;
    } finally { setBusy(''); }
  }

  async function runWorkflow() {
    if (!current || busy) return;
    const config = parsedConfig();
    if (config === null) { setError('Node config must be valid JSON object.'); return; }
    let input: Record<string, unknown>;
    try {
      const parsed = JSON.parse(runInput || '{}') as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid');
      input = parsed as Record<string, unknown>;
    } catch {
      setError('Run input must be a JSON object.');
      return;
    }
    setBusy('run');
    setError('');
    try {
      const payloadNodes = nodes.map(node => node.id === selectedNode ? { ...node, config } : node);
      await settingsRequest<Workflow>(`/api/v1/workflows/${current.id}`, 'Could not save workflow before running.', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, description, nodes: payloadNodes, edges }) });
      setNodes(payloadNodes);
      const result = await settingsRequest<WorkflowRun>(`/api/v1/workflows/${current.id}/run`, 'Workflow run failed.', jsonPost({ input }));
      setRun(result);
      if (result.status === 'completed') toast('Workflow completed.');
      else if (result.status === 'failed') toast('Workflow failed. Check the step output.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow run failed.');
    } finally { setBusy(''); }
  }

  async function deleteWorkflow() {
    if (!current || busy) return;
    setBusy('delete');
    setError('');
    try {
      await settingsRequest(`/api/v1/workflows/${current.id}`, 'Could not delete workflow.', { method: 'DELETE' });
      setWorkflows(currentWorkflows => currentWorkflows.filter(item => item.id !== current.id));
      toast('Workflow deleted.');
      setSelectedId('');
      setNodes([]);
      setEdges([]);
      setRun(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete workflow.');
    } finally { setBusy(''); }
  }

  function onNodePointerDown(event: React.PointerEvent<HTMLDivElement>, node: FlowNode) {
    if ((event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = rect.left - (canvasRef.current?.scrollLeft || 0);
    const top = rect.top - (canvasRef.current?.scrollTop || 0);
    drag.current = { id: node.id, offsetX: event.clientX - left - node.x, offsetY: event.clientY - top - node.y, left, top };
    setSelectedNode(node.id);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onNodePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state) return;
    const x = Math.max(0, Math.min(CANVAS_WIDTH - NODE_WIDTH - 10, Math.round(event.clientX - state.left - state.offsetX)));
    const y = Math.max(0, Math.min(CANVAS_HEIGHT - 90, Math.round(event.clientY - state.top - state.offsetY)));
    setNodes(currentNodes => currentNodes.map(node => node.id === state.id ? { ...node, x, y } : node));
  }

  function onNodePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    drag.current = null;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* ignore */ }
  }

  const nodeById = new Map(nodes.map(node => [node.id, node]));

  if (loading && !workflows.length) return <div className={settingsPanel}><SettingsLoading>Loading workflows…</SettingsLoading></div>;

  return <div className={settingsStack}>
    {error && <SettingsError error={error} retry={() => { void load(); }} />}

    <section className={settingsPanel} aria-label="Workflow templates and selection">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>Visual study workflows</h2>
        {current && <span className={badge}>{nodes.length} nodes · {edges.length} edges</span>}
        <button type="button" className={settingsButton} onClick={() => void createBlank()} disabled={!!busy}>New blank workflow</button>
        {current && <button type="button" className={settingsPrimary} onClick={() => void saveWorkflow()} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save workflow'}</button>}
        {current && <button type="button" className={settingsButton} onClick={() => void deleteWorkflow()} disabled={!!busy}>Delete workflow</button>}
      </div>
      <p className={settingsNote}>Drag nodes to arrange the pipeline, connect steps as a DAG, edit each node's config, and run the deterministic step runner. Built-in pipeline: Ingest Source → Extract Concepts → Generate SmartNotes → Create Flashcards → Schedule Planner.</p>
      <div className={settingsRow}>
        {workflows.length > 0 && <select aria-label="Select workflow" className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[max-width:300px]`} value={selectedId} onChange={event => { const workflow = workflows.find(item => item.id === event.target.value); if (workflow) selectWorkflow(workflow); }}>
          {workflows.map(workflow => <option key={workflow.id} value={workflow.id}>{workflow.name}</option>)}
        </select>}
        {templates.map(template => <button key={template.id} type="button" className={settingsButton} onClick={() => void createFromTemplate(template)} disabled={!!busy}>Use template: {template.name}</button>)}
      </div>
      {current && <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
        <label className={fieldLabel}>Workflow name<input className={settingsInput} value={name} onChange={event => setName(event.target.value)} /></label>
        <label className={fieldLabel}>Description<input className={settingsInput} value={description} onChange={event => setDescription(event.target.value)} /></label>
      </div>}
    </section>

    {current && <>
      <section className={settingsPanel} aria-label="Workflow canvas">
        <div className={settingsRow}>
          <h3 className={settingsHeading}>Pipeline canvas</h3>
          {NODE_TYPES.map(type => <button key={type} type="button" className={settingsButton} onClick={() => addNode(type)} disabled={nodes.length >= 30}>+ {type.replace(/_/g, ' ')}</button>)}
        </div>
        <div ref={canvasRef} className="[&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[max-height:660px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#24242a] [&:where(*,#tw-sheet-style)]:[border-radius:12px] [&:where(*,#tw-sheet-style)]:[background:#08080a] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain]">
          <div className="[&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[width:1460px] [&:where(*,#tw-sheet-style)]:[height:640px] [&:where(*,#tw-sheet-style)]:[background-image:linear-gradient(#141418_1px,transparent_1px),linear-gradient(90deg,#141418_1px,transparent_1px)] [&:where(*,#tw-sheet-style)]:[background-size:24px_24px]">
            <svg aria-hidden="true" className="[&:where(*,#tw-sheet-style)]:[position:absolute] [&:where(*,#tw-sheet-style)]:[inset:0] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[height:100%] [&:where(*,#tw-sheet-style)]:[pointer-events:none]">
              <defs>
                <marker id="wf-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#66708a" />
                </marker>
              </defs>
              {edges.map(edge => {
                const from = nodeById.get(edge.from);
                const to = nodeById.get(edge.to);
                if (!from || !to) return null;
                const sx = from.x + NODE_WIDTH;
                const sy = from.y + 42;
                const tx = to.x;
                const ty = to.y + 42;
                const midX = Math.max(sx + 20, (sx + tx) / 2);
                return <path key={edge.id} d={`M ${sx} ${sy} C ${midX} ${sy}, ${midX} ${ty}, ${tx} ${ty}`} fill="none" stroke="#66708a" strokeWidth="1.6" markerEnd="url(#wf-arrow)" />;
              })}
            </svg>
            {nodes.map(node => <div
              key={node.id}
              className={`[&:where(*,#tw-sheet-style)]:[position:absolute] [&:where(*,#tw-sheet-style)]:[width:196px] [&:where(*,#tw-sheet-style)]:[box-sizing:border-box] [&:where(*,#tw-sheet-style)]:[border-radius:10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_${selectedNode === node.id ? '#64749d' : '#2c2c33'}] [&:where(*,#tw-sheet-style)]:[background:#101014] [&:where(*,#tw-sheet-style)]:[box-shadow:0_8px_24px_rgba(0,0,0,.35)] [&:where(*,#tw-sheet-style)]:[user-select:none]`}
              style={{ left: node.x, top: node.y }}
            >
              <div
                onPointerDown={event => onNodePointerDown(event, node)}
                onPointerMove={onNodePointerMove}
                onPointerUp={onNodePointerUp}
                onPointerCancel={onNodePointerUp}
                className="[&:where(*,#tw-sheet-style)]:[cursor:grab] [&:where(*,#tw-sheet-style)]:[touch-action:none] [&:where(*,#tw-sheet-style)]:[padding:9px_10px]"
                title="Drag to move"
              >
                <div className="[&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[font-weight:600] [&:where(*,#tw-sheet-style)]:[color:#eee] [&:where(*,#tw-sheet-style)]:[overflow-wrap:anywhere]">{node.label}</div>
                <div className="[&:where(*,#tw-sheet-style)]:[margin-top:4px] [&:where(*,#tw-sheet-style)]:[font-size:10px] [&:where(*,#tw-sheet-style)]:[letter-spacing:.04em] [&:where(*,#tw-sheet-style)]:[color:#8a8a94] [&:where(*,#tw-sheet-style)]:[text-transform:uppercase]">{node.type}</div>
              </div>
            </div>)}
          </div>
        </div>
        {edges.length > 0 && <div className={settingsRow}>
          <span className={settingsNote}>Connections:</span>
          {edges.map(edge => <span key={edge.id} className={badge}>
            {edge.from} → {edge.to} <button type="button" className="[&:where(*,#tw-sheet-style)]:[margin-left:5px] [&:where(*,#tw-sheet-style)]:[border:0] [&:where(*,#tw-sheet-style)]:[background:transparent] [&:where(*,#tw-sheet-style)]:[color:#ffb4b4] [&:where(*,#tw-sheet-style)]:[cursor:pointer]" aria-label={`Remove connection ${edge.from} to ${edge.to}`} onClick={() => setEdges(currentEdges => currentEdges.filter(item => item.id !== edge.id))}>×</button>
          </span>)}
        </div>}
      </section>

      <section className={settingsPanel} aria-label="Node inspector">
        {selected ? <>
          <div className={settingsRow}>
            <h3 className={settingsHeading}>Node inspector: {selected.id}</h3>
            <span className={badge}>{selected.type}</span>
          </div>
          <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
            <label className={fieldLabel}>Label<input className={settingsInput} value={selected.label} onChange={event => setNodes(currentNodes => currentNodes.map(node => node.id === selected.id ? { ...node, label: event.target.value } : node))} /></label>
            <label className={fieldLabel}>Type<select className={settingsInput} value={selected.type} onChange={event => { const type = event.target.value as NodeType; setNodes(currentNodes => currentNodes.map(node => node.id === selected.id ? { ...node, type, config: { ...defaultConfig[type] } } : node)); }}>
              {NODE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
            </select></label>
          </div>
          <label className={fieldLabel}>Node config (JSON)<textarea className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[min-height:108px] [&:where(*,#tw-sheet-style)]:[resize:vertical] [&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12px]`} value={configText} onChange={event => setNodeConfigText(event.target.value)} /></label>
          <div className={settingsRow}>
            <select aria-label="Connect selected node to" className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[max-width:240px]`} value={edgeTarget} onChange={event => setEdgeTarget(event.target.value)}>
              <option value="">Connect to…</option>
              {nodes.filter(node => node.id !== selected.id).map(node => <option key={node.id} value={node.id}>{node.label} ({node.id})</option>)}
            </select>
            <button type="button" className={settingsButton} onClick={addEdge} disabled={!edgeTarget}>Add connection</button>
            <button type="button" className={settingsButton} onClick={() => removeNode(selected.id)}>Delete node</button>
          </div>
        </> : <p className={settingsNote}>Select a node on the canvas to edit its label, type, config, and connections.</p>}
      </section>

      <section className={settingsPanel} aria-label="Run workflow">
        <div className={settingsRow}>
          <h3 className={settingsHeading}>Run pipeline</h3>
          <button type="button" className={settingsPrimary} onClick={() => void runWorkflow()} disabled={!!busy}>{busy === 'run' ? 'Running workflow…' : 'Save & run workflow'}</button>
        </div>
        <p className={settingsNote}>Input JSON supports topic, text, title, or sourceId. Set mode to &quot;deterministic&quot; to skip model calls and use the offline extraction/note/card generators.</p>
        <label className={fieldLabel}>Run input (JSON)<textarea className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[min-height:120px] [&:where(*,#tw-sheet-style)]:[resize:vertical] [&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12px]`} value={runInput} onChange={event => setRunInput(event.target.value)} /></label>
        {run && <div className={settingsStack}>
          <div className={settingsRow}>
            <span className={badge} style={{ color: statusColor(run.status) }}>{run.status}</span>
            <span className={badge}>{run.node_states.length} steps</span>
            {run.finished_at && <span className={badge}>{Math.max(0, run.finished_at - run.started_at)} ms</span>}
            {run.error && <span className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffb4b4]`} role="alert">{run.error}</span>}
          </div>
          <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
            {run.node_states.map((state, index) => <article key={`${state.node_id}-${index}`} className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:6px] [&:where(*,#tw-sheet-style)]:[padding:10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:10px] [&:where(*,#tw-sheet-style)]:[background:#0c0c0f]">
              <div className={settingsRow}>
                <strong className="[&:where(*,#tw-sheet-style)]:[font-size:13px]">{state.label}</strong>
                <span className={badge} style={{ color: statusColor(state.status) }}>{state.status}</span>
                <span className={badge}>{state.duration_ms} ms</span>
              </div>
              {state.error && <p className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffb4b4]`} role="alert">{state.error}</p>}
              {state.output && <pre className={preStyle}>{JSON.stringify(state.output, null, 2).slice(0, 2200)}</pre>}
            </article>)}
          </div>
          {run.output && <div className={settingsStack}>
            <h4 className={settingsNote}>Final output</h4>
            <pre className={preStyle}>{JSON.stringify(run.output, null, 2).slice(0, 4000)}</pre>
          </div>}
        </div>}
      </section>
    </>}
  </div>;
}
