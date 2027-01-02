'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Avatar,
  Badge,
  Btn,
  Card,
  CopyId,
  Empty,
  Field,
  Note,
  api,
  error_message,
  fmt_datetime,
  usePoll,
  type CollabUser,
  type GroupOption,
} from './collab-kit';

type GraphNode = { id: string; label: string; description: string; x: number; y: number; updatedAt: number; updatedBy: string | null; updatedByName: string };
type GraphEdge = { id: string; from: string; to: string; label: string; updatedAt: number; updatedBy: string | null; updatedByName: string };
type Contributor = { userId: string | null; displayName: string; edits: number; lastAt: number };
type GraphSummary = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  description: string;
  revision: number;
  moderationState: string;
  createdAt: number;
  updatedAt: number;
  myRole: string | null;
  canEdit: boolean;
  nodeCount: number;
  edgeCount: number;
};
type GraphDetail = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  description: string;
  revision: number;
  moderationState: string;
  createdAt: number;
  updatedAt: number;
  myRole: string | null;
  canEdit: boolean;
  canManage: boolean;
  nodes: GraphNode[];
  edges: GraphEdge[];
  contributors: Contributor[];
  serverNow: number;
  merged?: boolean;
  appliedOps?: number;
};

const SVG_W = 760;
const SVG_H = 420;

const new_client_id = (prefix: string) => {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}_${random}`;
};

export default function GraphsPanel({ user }: { user: CollabUser }) {
  const [graphs, setGraphs] = useState<GraphSummary[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<GraphDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [groupId, setGroupId] = useState('');
  const [nodeLabel, setNodeLabel] = useState('');
  const [nodeDesc, setNodeDesc] = useState('');
  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [edgeLabel, setEdgeLabel] = useState('');
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  const load_list = useCallback(async () => {
    try {
      const data = await api<{ graphs: GraphSummary[] }>('graphs');
      setGraphs(data.graphs);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_detail = useCallback(async (id: string, quiet = false) => {
    try {
      const data = await api<{ graph: GraphDetail }>(`graphs/${id}`);
      setDetail(data.graph);
      if (!quiet) setNotice('');
    } catch (err) {
      if (!quiet) setError(error_message(err));
    }
  }, []);

  useEffect(() => {
    void load_list();
    void (async () => {
      try {
        const data = await api<{ groups: GroupOption[] }>('groups');
        setGroups(data.groups);
      } catch {
        setGroups([]);
      }
    })();
  }, [load_list]);

  useEffect(() => {
    if (selected) {
      void load_detail(selected);
    } else {
      setDetail(null);
    }
  }, [selected, load_detail]);

  usePoll(() => {
    if (selected && detail) void load_detail(selected, true);
  }, 3200, Boolean(selected && detail));

  const create_graph = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ graph: GraphDetail }>('graphs', {
          body: { title: title.trim(), description: description.trim(), ...(groupId ? { groupId } : {}) },
        });
        setTitle('');
        setDescription('');
        await load_list();
        setSelected(data.graph.id);
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const send_ops = async (ops: Record<string, unknown>[], success?: string) => {
    if (!detail) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const data = await api<{ graph: GraphDetail }>(`graphs/${detail.id}/sync`, {
        body: { baseRevision: detail.revision, ops },
      });
      setDetail(data.graph);
      setNotice(data.graph.merged ? `Merged with newer edits at revision ${data.graph.revision}.` : success || `Saved revision ${data.graph.revision}.`);
      await load_list();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const add_node = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!nodeLabel.trim()) return;
    const nodeId = new_client_id('n');
    void send_ops([{ op: 'upsert-node', nodeId, label: nodeLabel.trim(), ...(nodeDesc.trim() ? { description: nodeDesc.trim() } : {}) }], 'Concept node added.').then(() => {
      setNodeLabel('');
      setNodeDesc('');
    });
  };

  const remove_node = (nodeId: string) => {
    void send_ops([{ op: 'remove-node', nodeId }], 'Node and connected edges removed.');
    if (selectedNode === nodeId) setSelectedNode(null);
  };

  const add_edge = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    void send_ops([{ op: 'upsert-edge', edgeId: new_client_id('e'), from: edgeFrom, to: edgeTo, ...(edgeLabel.trim() ? { label: edgeLabel.trim() } : {}) }], 'Connection added.').then(() => {
      setEdgeLabel('');
    });
  };

  const delete_graph = async () => {
    if (!detail) return;
    setBusy(true);
    setError('');
    try {
      await api(`graphs/${detail.id}`, { method: 'DELETE' });
      setSelected(null);
      setDetail(null);
      await load_list();
      setNotice('Graph deleted.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const positions = new Map<string, { x: number; y: number }>();
  if (detail) {
    const count = Math.max(1, detail.nodes.length);
    const radiusX = count <= 4 ? 190 : 270;
    const radiusY = count <= 4 ? 130 : 160;
    detail.nodes.forEach((node, index) => {
      const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
      positions.set(node.id, { x: SVG_W / 2 + Math.cos(angle) * radiusX, y: SVG_H / 2 + Math.sin(angle) * radiusY });
    });
  }

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Collaborative concept graphs" subtitle="Multi-contributor maps of concepts and relationships. Each sync applies entity-level operations to the latest revision and attributes edits to the contributor.">
            <ul className="clb-list" style={{ maxHeight: 240 }}>
              {graphs.length === 0 && <li><Empty title="No concept graphs yet"><p>Build a shared map with your study group.</p></Empty></li>}
              {graphs.map(graph => (
                <li key={graph.id}>
                  <button type="button" className="clb-item clb-click" data-active={selected === graph.id} onClick={() => setSelected(graph.id)}>
                    <div className="clb-item-title">
                      {graph.title}
                      <Badge tone="cyan">rev {graph.revision}</Badge>
                      {graph.myRole && <Badge>{graph.myRole}</Badge>}
                      {graph.groupId && <Badge tone="accent">group</Badge>}
                    </div>
                    <div className="clb-item-meta">{graph.nodeCount} nodes · {graph.edgeCount} edges · updated {fmt_datetime(graph.updatedAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
            <hr className="clb-divider" />
            <form className="clb-col" onSubmit={create_graph}>
              <Field label="New graph title">
                <input className="clb-input" value={title} maxLength={160} placeholder="e.g. Cell structure concept map" disabled={busy} onChange={event => setTitle(event.target.value)} />
              </Field>
              <Field label="Description">
                <input className="clb-input" value={description} maxLength={1500} placeholder="Optional context" disabled={busy} onChange={event => setDescription(event.target.value)} />
              </Field>
              <Field label="Study group (optional)">
                <select className="clb-select" value={groupId} disabled={busy} onChange={event => setGroupId(event.target.value)}>
                  <option value="">Personal graph</option>
                  {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
              </Field>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || !title.trim()}>Create graph</Btn>
              </div>
            </form>
          </Card>

          {detail && (
            <Card title="Graph operations" subtitle="Operations are applied on top of the latest server revision; stale base revisions merge without overwriting newer nodes.">
              {detail.canEdit ? (
                <div className="clb-col">
                  <form className="clb-col" onSubmit={add_node}>
                    <span className="clb-label">Add concept node</span>
                    <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                      <Field label="Label">
                        <input className="clb-input" value={nodeLabel} maxLength={120} placeholder="e.g. Mitochondria" disabled={busy} onChange={event => setNodeLabel(event.target.value)} />
                      </Field>
                      <Field label="Description (optional)">
                        <input className="clb-input" value={nodeDesc} maxLength={1000} placeholder="Short note" disabled={busy} onChange={event => setNodeDesc(event.target.value)} />
                      </Field>
                      <Btn type="submit" disabled={busy || !nodeLabel.trim()}>Add node</Btn>
                    </div>
                  </form>
                  <hr className="clb-divider" />
                  <form className="clb-col" onSubmit={add_edge}>
                    <span className="clb-label">Add connection</span>
                    <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                      <Field label="From">
                        <select className="clb-select" value={edgeFrom} disabled={busy || detail.nodes.length < 1} onChange={event => setEdgeFrom(event.target.value)}>
                          <option value="">Select node…</option>
                          {detail.nodes.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}
                        </select>
                      </Field>
                      <Field label="To">
                        <select className="clb-select" value={edgeTo} disabled={busy || detail.nodes.length < 1} onChange={event => setEdgeTo(event.target.value)}>
                          <option value="">Select node…</option>
                          {detail.nodes.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}
                        </select>
                      </Field>
                      <Field label="Relationship (optional)">
                        <input className="clb-input" value={edgeLabel} maxLength={120} placeholder="produces" disabled={busy} onChange={event => setEdgeLabel(event.target.value)} />
                      </Field>
                      <Btn type="submit" disabled={busy || !edgeFrom || !edgeTo || edgeFrom === edgeTo}>Connect</Btn>
                    </div>
                  </form>
                </div>
              ) : (
                <p className="clb-muted">You have read-only access to this graph. Ask the owner or a group editor for edit permission.</p>
              )}
              <hr className="clb-divider" />
              <div className="clb-col">
                <span className="clb-label">Nodes ({detail.nodes.length})</span>
                {detail.nodes.length === 0 ? <p className="clb-muted">No nodes yet.</p> : (
                  <ul className="clb-list" style={{ maxHeight: 200 }}>
                    {detail.nodes.map(node => (
                      <li key={node.id} className="clb-item" data-active={selectedNode === node.id}>
                        <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                          <div>
                            <div className="clb-item-title">{node.label} <span className="clb-muted">by {node.updatedByName || 'Member'}</span></div>
                            {node.description && <div className="clb-item-meta">{node.description}</div>}
                          </div>
                          <div className="clb-row" style={{ gap: 5 }}>
                            <Btn size="sm" onClick={() => setSelectedNode(node.id)}>Focus</Btn>
                            {detail.canEdit && <Btn size="sm" variant="danger" disabled={busy} onClick={() => remove_node(node.id)}>Remove</Btn>}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <span className="clb-label">Edges ({detail.edges.length})</span>
                {detail.edges.length === 0 ? <p className="clb-muted">No connections yet.</p> : (
                  <ul className="clb-list" style={{ maxHeight: 160 }}>
                    {detail.edges.map(edge => {
                      const from = detail.nodes.find(node => node.id === edge.from)?.label ?? edge.from;
                      const to = detail.nodes.find(node => node.id === edge.to)?.label ?? edge.to;
                      return (
                        <li key={edge.id} className="clb-item">
                          <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                            <span className="clb-item-title">{from} <span className="clb-muted">→ {edge.label || 'related to'} →</span> {to}</span>
                            {detail.canEdit && <Btn size="sm" variant="danger" disabled={busy} onClick={() => void send_ops([{ op: 'remove-edge', edgeId: edge.id }], 'Connection removed.')}>Remove</Btn>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="clb-col">
          {detail ? (
            <>
              <Card
                title={detail.title}
                subtitle={detail.description || 'Shared concept map'}
                actions={<>
                  {detail.canEdit && <Badge tone="accent">can edit</Badge>}
                  {detail.canManage && <Btn size="sm" variant="danger" disabled={busy} onClick={() => void delete_graph()}>Delete</Btn>}
                </>}
              >
                <div className="clb-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <span className="clb-muted">ID <CopyId value={detail.id} /> · revision {detail.revision} · your role: {detail.myRole ?? 'viewer'}</span>
                  <span className="clb-muted">updated {fmt_datetime(detail.updatedAt)}</span>
                </div>
                {detail.nodes.length === 0 ? (
                  <Empty title="Empty graph"><p>Add your first concept node to start the shared map.</p></Empty>
                ) : (
                  <svg className="clb-svg" viewBox={`0 0 ${SVG_W} ${SVG_H}`} role="img" aria-label={`Concept graph ${detail.title}`}>
                    <defs>
                      <marker id="clb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#3c4a68" />
                      </marker>
                    </defs>
                    {detail.edges.map(edge => {
                      const from = positions.get(edge.from);
                      const to = positions.get(edge.to);
                      if (!from || !to) return null;
                      const dx = to.x - from.x;
                      const dy = to.y - from.y;
                      const length = Math.max(1, Math.hypot(dx, dy));
                      const pad = 34;
                      const x1 = from.x + (dx / length) * pad;
                      const y1 = from.y + (dy / length) * pad;
                      const x2 = to.x - (dx / length) * pad;
                      const y2 = to.y - (dy / length) * pad;
                      const midX = (x1 + x2) / 2;
                      const midY = (y1 + y2) / 2;
                      return (
                        <g key={edge.id}>
                          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2b364e" strokeWidth="1.6" markerEnd="url(#clb-arrow)" />
                          {edge.label && (
                            <text x={midX} y={midY - 5} textAnchor="middle" fill="#8f9ab5" fontSize="10">{edge.label.slice(0, 26)}</text>
                          )}
                        </g>
                      );
                    })}
                    {detail.nodes.map(node => {
                      const pos = positions.get(node.id) ?? { x: SVG_W / 2, y: SVG_H / 2 };
                      const active = selectedNode === node.id;
                      const label = node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label;
                      return (
                        <g key={node.id} onClick={() => setSelectedNode(node.id)} style={{ cursor: 'pointer' }}>
                          <title>{`${node.label}${node.description ? ` — ${node.description}` : ''} (by ${node.updatedByName || 'Member'})`}</title>
                          <circle cx={pos.x} cy={pos.y} r={30} fill={active ? '#141f35' : '#0b0e17'} stroke={active ? '#86dcf0' : '#364564'} strokeWidth={active ? 2.2 : 1.4} />
                          <circle cx={pos.x} cy={pos.y} r={22} fill="none" stroke={active ? '#86dcf0' : '#24304a'} strokeWidth="1" opacity={0.8} />
                          <text x={pos.x} y={pos.y + 4} textAnchor="middle" fill="#f0f3fb" fontSize="10.5" fontWeight="600">{label}</text>
                        </g>
                      );
                    })}
                  </svg>
                )}
                <div className="clb-row" style={{ marginTop: 10 }}>
                  {detail.contributors.map(item => (
                    <span key={`${item.userId ?? 'x'}-${item.displayName}`} className="clb-chip">
                      <Avatar name={item.displayName} /> {item.displayName} · {item.edits} edit{item.edits === 1 ? '' : 's'}
                    </span>
                  ))}
                  {detail.contributors.length === 0 && <span className="clb-muted">No contributors yet. Add a node to start attributing edits.</span>}
                </div>
              </Card>
              {selectedNode && detail.nodes.some(node => node.id === selectedNode) && (
                <Card title="Focused concept">
                  {(() => {
                    const node = detail.nodes.find(item => item.id === selectedNode)!;
                    return (
                      <div className="clb-col">
                        <div className="clb-item-title">{node.label} <Badge tone="cyan">last edited by {node.updatedByName || 'Member'}</Badge></div>
                        <p className="clb-muted">{node.description || 'No description added for this concept.'}</p>
                        <div className="clb-item-meta">Node ID <CopyId value={node.id} /> · updated {fmt_datetime(node.updatedAt)}</div>
                      </div>
                    );
                  })()}
                </Card>
              )}
            </>
          ) : (
            <Card title="Graph canvas">
              <Empty title="Select or create a concept graph"><p>Visualize concepts and relationships with multiple contributors.</p></Empty>
            </Card>
          )}
        </div>
      </div>
      <span className="clb-muted" style={{ display: 'none' }}>{user.id}</span>
    </div>
  );
}
