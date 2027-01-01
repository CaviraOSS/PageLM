'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SmartNotesDocument } from '../../../../modules/study/smartnotes-blocks.ts';

type SyncSourceReport = { sourceId: string; filename: string; fromRevision: number | null; toRevision: number; changed: boolean; addedChars: number; newExcerpts: string[]; summary: string };
type SyncChange = {
  id: string; blockId: string | null; kind: 'update' | 'insert'; title: string; reason: string;
  sourceId: string; sourceFilename: string; fromRevision: number | null; toRevision: number;
  excerpt: string; diffPreview: { before: string; after: string; added: string }; resolution?: 'accepted' | 'rejected';
};
type SyncProposal = {
  id: string; noteId: string; noteTitle: string; status: 'pending' | 'resolved' | 'superseded'; createdAt: number; updatedAt: number;
  summary: string; sources: SyncSourceReport[]; changes: SyncChange[];
};
type CheckState = {
  status: 'up_to_date' | 'updates_available' | 'baseline_created' | 'no_linked_sources';
  noteId: string; noteTitle: string; checkedAt: number; sources: SyncSourceReport[]; proposal: SyncProposal | null; message: string;
};
type ProposalResponse = { ok: true; document?: SmartNotesDocument; proposal: SyncProposal; applied?: string[]; conflicts?: { id: string; message: string }[] };

const MODAL_CSS = `
.sn-sync-backdrop{position:fixed;inset:0;z-index:220;background:rgba(0,0,0,.74);backdrop-filter:blur(6px);display:flex;align-items:flex-start;justify-content:center;padding:clamp(14px,4vh,44px) clamp(10px,3vw,22px);overflow:auto;}
.sn-sync-modal{width:min(100%,780px);background:#0a0a0e;border:1px solid #262632;border-radius:18px;box-shadow:0 30px 80px rgba(0,0,0,.6);padding:20px;color:#ececf2;font-family:var(--font,ui-sans-serif,system-ui,sans-serif);}
.sn-sync-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px;}
.sn-sync-head h2{margin:0;font-size:19px;letter-spacing:-.02em;color:#fbfbfd;}
.sn-sync-close{appearance:none;background:#111117;border:1px solid #262632;color:#a7a7b5;border-radius:9px;width:30px;height:30px;cursor:pointer;font-size:15px;line-height:1;}
.sn-sync-col{display:flex;flex-direction:column;gap:12px;}
.sn-sync-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
.sn-sync-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:7px 12px;border-radius:9px;border:1px solid #2a2a36;background:#13131a;color:#ececf3;font:inherit;font-size:12px;font-weight:600;cursor:pointer;}
.sn-sync-btn:hover:not(:disabled){background:#1c1c25;border-color:#3c3c4d;color:#fff;}
.sn-sync-btn:disabled{opacity:.42;cursor:not-allowed;}
.sn-sync-btn.primary{background:linear-gradient(180deg,#24304a,#182032);border-color:#3f4f76;color:#f7f9ff;}
.sn-sync-btn.danger{border-color:#4e252d;background:#180b0e;color:#ffb3ba;}
.sn-sync-btn.sm{min-height:29px;padding:5px 9px;font-size:11px;border-radius:8px;}
.sn-sync-card{padding:14px;border-radius:14px;border:1px solid #1d1d27;background:#08080c;}
.sn-sync-card.active{border-color:#3d4d78;background:#0b101b;}
.sn-sync-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;border:1px solid #292934;background:#111117;color:#b6b6c5;}
.sn-sync-badge.good{border-color:#245038;background:#0b1a12;color:#95e8ba;}
.sn-sync-badge.warn{border-color:#574425;background:#19140a;color:#f1d08d;}
.sn-sync-badge.info{border-color:#33456e;background:#111726;color:#b7c9ff;}
.sn-sync-badge.bad{border-color:#592a33;background:#1c0d10;color:#ffa8b1;}
.sn-sync-hint{margin:0;font-size:11.5px;line-height:1.5;color:#858593;}
.sn-sync-error{margin:0;padding:10px 12px;border-radius:10px;border:1px solid #56262f;background:#1a0c0f;color:#ffb4bc;font-size:12.5px;line-height:1.45;}
.sn-sync-ok{margin:0;padding:10px 12px;border-radius:10px;border:1px solid #245038;background:#0b1a12;color:#95e8ba;font-size:12.5px;line-height:1.45;}
.sn-sync-warn{margin:0;padding:10px 12px;border-radius:10px;border:1px solid #574425;background:#19140a;color:#f1d08d;font-size:12.5px;line-height:1.45;}
.sn-sync-diff{margin:0;padding:10px 11px;border-radius:9px;background:#050508;border:1px solid #191922;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;}
.sn-sync-diff .old{color:#ffb3ba;text-decoration:line-through;text-decoration-color:#703a42;}
.sn-sync-diff .new{color:#9be8be;}
.sn-sync-diff .added{color:#d9c57f;margin-top:6px;display:block;}
.sn-sync-change-title{font-size:13px;font-weight:650;color:#f2f2f8;overflow-wrap:anywhere;}
.sn-sync-change-meta{font-size:11.5px;color:#858593;line-height:1.45;}
.sn-sync-check{display:flex;gap:10px;align-items:flex-start;cursor:pointer;}
@media(max-width:560px){.sn-sync-modal{padding:15px;border-radius:14px;}}
`;

async function sync_post(body: unknown): Promise<ProposalResponse | { ok: true; state: CheckState } | { ok: true; noteId: string; tracked: number; updatedAt: number }> {
  const response = await fetch('/smartnotes/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null;
  if (!response.ok || !data?.ok) throw new Error(data?.error || `Sync request failed (${response.status})`);
  return data as ProposalResponse;
}

export default function SourceUpdatesButton({ doc, onApplied }: { doc: SmartNotesDocument; onApplied: (doc: SmartNotesDocument) => void }) {
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [state, setState] = useState<CheckState | null>(null);
  const [proposal, setProposal] = useState<SyncProposal | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [working, setWorking] = useState('');
  const [conflicts, setConflicts] = useState<{ id: string; message: string }[]>([]);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape' && !working) setOpen(false); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, working]);

  const sync_selection = (next: SyncProposal | null) => {
    setSelected(new Set((next?.changes ?? []).filter(change => !change.resolution).map(change => change.id)));
  };

  const check_updates = useCallback(async () => {
    setChecking(true); setError(''); setNotice(''); setConflicts([]);
    try {
      const lookup = await fetch(`/smartnotes/sync?noteId=${encodeURIComponent(doc.id)}`, { cache: 'no-store', credentials: 'same-origin' });
      if (lookup.status === 404) {
        const saved = await fetch('/smartnotes/documents', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ document: doc, snapshotLabel: 'Source sync baseline' }),
        });
        if (!saved.ok) throw new Error('Could not save this SmartNotes document before checking sources.');
      } else if (!lookup.ok) {
        const data = await lookup.json().catch(() => null) as { error?: string } | null;
        throw new Error(data?.error || 'Could not read source sync state.');
      }
      const result = await sync_post({ action: 'check', noteId: doc.id });
      if (!('state' in result)) throw new Error('Unexpected sync response');
      setState(result.state);
      setProposal(result.state.proposal);
      sync_selection(result.state.proposal);
      if (result.state.proposal?.changes.some(change => change.resolution)) setNotice('This proposal was already partly resolved. Remaining changes are shown below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check linked sources.');
    } finally {
      setChecking(false);
    }
  }, [doc]);

  const open_modal = () => {
    setOpen(true);
    setState(null);
    setProposal(null);
    setSelected(new Set());
    setError('');
    setNotice('');
    setConflicts([]);
    void check_updates();
  };

  const decide = async (action: 'accept' | 'reject', changeIds: string[]) => {
    if (!proposal || !changeIds.length) return;
    setWorking(changeIds.join(','));
    setError(''); setNotice(''); setConflicts([]);
    try {
      const result = await sync_post({ action, noteId: doc.id, proposalId: proposal.id, changeIds });
      if ('state' in result) throw new Error('Unexpected sync response');
      const response = result as ProposalResponse;
      if (action === 'accept') {
        const applied = response.applied ?? [];
        const foundConflicts = response.conflicts ?? [];
        setConflicts(foundConflicts);
        if (response.document) onApplied(response.document);
        setNotice(applied.length
          ? `Applied ${applied.length} change${applied.length === 1 ? '' : 's'} to the document${foundConflicts.length ? `; ${foundConflicts.length} could not be applied` : ''}.`
          : foundConflicts.length ? 'No changes were applied because the target blocks changed.' : 'Nothing was applied.');
      } else {
        setNotice(`Rejected ${changeIds.length} change${changeIds.length === 1 ? '' : 's'}. Nothing was modified.`);
      }
      setProposal(response.proposal);
      setState(current => current ? { ...current, proposal: response.proposal } : current);
      if (response.proposal.status === 'resolved') {
        setNotice(current => `${current} Source updates resolved; the sync baseline now matches the latest source revisions.`.trim());
      }
      setSelected(current => {
        const next = new Set(current);
        for (const id of changeIds) next.delete(id);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply source update.');
    } finally {
      setWorking('');
    }
  };

  const toggle_change = (id: string) => {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const unresolved = proposal?.changes.filter(change => !change.resolution) ?? [];
  const selectedUnresolved = unresolved.filter(change => selected.has(change.id));
  const hasPending = proposal?.status === 'pending' && unresolved.length > 0;

  return (
    <>
      <button type="button" className="action secondary" onClick={open_modal} title="Check linked sources for revision changes and review block-by-block updates">
        Source Updates
      </button>
      {open && (
        <div className="sn-sync-backdrop" role="dialog" aria-modal="true" aria-label="SmartNotes source updates" onMouseDown={event => { if (event.target === event.currentTarget && !working) setOpen(false); }}>
          <style>{MODAL_CSS}</style>
          <div className="sn-sync-modal">
            <div className="sn-sync-head">
              <div>
                <span style={{ display: 'inline-block', fontSize: 10.5, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#b6c8ff', marginBottom: 5 }}>SmartNotes · Source Change Sync</span>
                <h2>Source Updates</h2>
                <p className="sn-sync-hint" style={{ marginTop: 5 }}>
                  Detect linked source revisions that advanced since this document was generated or synced, then accept or reject each proposed block change. Nothing overwrites your edits automatically.
                </p>
              </div>
              <button type="button" className="sn-sync-close" aria-label="Close source updates" disabled={!!working} onClick={() => setOpen(false)}>×</button>
            </div>

            <div className="sn-sync-col">
              {checking && <p className="sn-sync-hint" role="status">Checking linked source revisions…</p>}
              {error && <p className="sn-sync-error" role="alert">{error}</p>}
              {notice && <p className="sn-sync-ok" role="status">{notice}</p>}
              {conflicts.map(conflict => <p className="sn-sync-warn" key={conflict.id} role="alert">{conflict.message}</p>)}

              {state && (
                <>
                  <div className="sn-sync-row" style={{ justifyContent: 'space-between' }}>
                    <div className="sn-sync-row">
                      <span className={`sn-sync-badge ${state.status === 'updates_available' ? 'warn' : state.status === 'no_linked_sources' ? 'bad' : 'good'}`}>
                        {state.status === 'updates_available' ? 'Updates available' : state.status === 'baseline_created' ? 'Baseline captured' : state.status === 'up_to_date' ? 'Up to date' : 'No linked sources'}
                      </span>
                      <span className="sn-sync-hint">{state.message}</span>
                    </div>
                    <button type="button" className="sn-sync-btn sm" disabled={checking || !!working || hasPending} onClick={() => void check_updates()} title={hasPending ? 'Resolve the pending proposal first' : 'Re-check linked sources'}>
                      {checking ? 'Checking…' : 'Re-check'}
                    </button>
                  </div>

                  {state.sources.length > 0 && (
                    <div className="sn-sync-card">
                      <div className="sn-sync-row" style={{ marginBottom: 8 }}>
                        <strong style={{ fontSize: 12.5, color: '#f1f1f8' }}>Linked sources</strong>
                        <span className="sn-sync-hint">{state.sources.filter(source => source.changed).length} changed · {state.sources.length} tracked</span>
                      </div>
                      <div className="sn-sync-col" style={{ gap: 7 }}>
                        {state.sources.map(source => (
                          <div key={source.sourceId} className="sn-sync-row" style={{ justifyContent: 'space-between' }}>
                            <span style={{ fontSize: 12, color: '#e9e9f2' }}>{source.filename}</span>
                            <span className="sn-sync-row">
                              <span className="sn-sync-hint">r{source.fromRevision ?? '—'} → r{source.toRevision}</span>
                              <span className={`sn-sync-badge ${source.changed ? 'warn' : 'good'}`}>{source.changed ? 'advanced' : 'current'}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!proposal && state.status === 'no_linked_sources' && (
                    <p className="sn-sync-hint">
                      Generate this SmartNotes document from notebook sources (or attach source footnotes) so it carries source links. Once linked, PageLM tracks each source revision and proposes reviewable updates when a source changes.
                    </p>
                  )}

                  {!proposal && state.status === 'baseline_created' && (
                    <p className="sn-sync-hint">Baseline captured at current source revisions. When a linked source is updated later, reopen Source Updates to review block-level changes.</p>
                  )}

                  {proposal && (
                    <div className="sn-sync-col">
                      <div className="sn-sync-row" style={{ justifyContent: 'space-between' }}>
                        <div>
                          <strong style={{ fontSize: 13, color: '#f4f4fa' }}>Reviewable block changes ({unresolved.length} pending)</strong>
                          <p className="sn-sync-hint" style={{ marginTop: 4 }}>{proposal.summary}</p>
                        </div>
                        <span className={`sn-sync-badge ${proposal.status === 'pending' ? 'info' : 'good'}`}>{proposal.status === 'pending' ? 'pending review' : proposal.status}</span>
                      </div>

                      <div className="sn-sync-row">
                        <label className="sn-sync-check sn-sync-hint" style={{ cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={unresolved.length > 0 && selectedUnresolved.length === unresolved.length}
                            disabled={!unresolved.length || !!working}
                            onChange={event => setSelected(event.target.checked ? new Set(unresolved.map(change => change.id)) : new Set())}
                          />
                          Select all pending ({unresolved.length})
                        </label>
                        <span className="sn-sync-hint" style={{ marginLeft: 'auto' }}>{selectedUnresolved.length} selected</span>
                      </div>

                      <div className="sn-sync-col">
                        {proposal.changes.map(change => {
                          const resolved = change.resolution;
                          return (
                            <div key={change.id} className={`sn-sync-card${selected.has(change.id) && !resolved ? ' active' : ''}`}>
                              <div className="sn-sync-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                                <label className="sn-sync-check" style={{ flex: 1 }}>
                                  <input type="checkbox" checked={selected.has(change.id)} disabled={!!resolved || !!working} onChange={() => toggle_change(change.id)} aria-label={`Select change for ${change.title}`} />
                                  <span>
                                    <span className="sn-sync-change-title">{change.title}</span>
                                    <span className="sn-sync-change-meta" style={{ display: 'block', marginTop: 3 }}>
                                      {change.sourceFilename} · revision {change.fromRevision ?? '—'} → {change.toRevision} · {change.kind === 'update' ? 'update block' : 'insert new block'}
                                    </span>
                                  </span>
                                </label>
                                <span className={`sn-sync-badge ${resolved === 'accepted' ? 'good' : resolved === 'rejected' ? 'bad' : change.kind === 'update' ? 'warn' : 'info'}`}>
                                  {resolved ? resolved : change.kind}
                                </span>
                              </div>
                              <p className="sn-sync-hint" style={{ marginBottom: 8 }}>{change.reason}</p>
                              <pre className="sn-sync-diff">
                                {change.diffPreview.before && <span className="old">{change.diffPreview.before}{'\n'}</span>}
                                {change.diffPreview.after && <span className="new">{change.diffPreview.after}</span>}
                                {change.excerpt && <span className="added">New source excerpt: {change.excerpt}</span>}
                              </pre>
                              {!resolved && (
                                <div className="sn-sync-row" style={{ marginTop: 9 }}>
                                  <button type="button" className="sn-sync-btn primary sm" disabled={!!working} onClick={() => void decide('accept', [change.id])}>
                                    {working === change.id ? 'Applying…' : 'Accept this change'}
                                  </button>
                                  <button type="button" className="sn-sync-btn danger sm" disabled={!!working} onClick={() => void decide('reject', [change.id])}>
                                    Reject
                                  </button>
                                  {change.blockId && <span className="sn-sync-hint">Target block {change.blockId.slice(0, 12)}</span>}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {hasPending && (
                        <div className="sn-sync-row" style={{ justifyContent: 'flex-end' }}>
                          <button type="button" className="sn-sync-btn danger" disabled={!!working || !selectedUnresolved.length} onClick={() => void decide('reject', selectedUnresolved.map(change => change.id))}>
                            Reject selected ({selectedUnresolved.length})
                          </button>
                          <button type="button" className="sn-sync-btn primary" disabled={!!working || !selectedUnresolved.length} onClick={() => void decide('accept', selectedUnresolved.map(change => change.id))}>
                            {working && working.includes(',') ? 'Applying…' : `Accept selected (${selectedUnresolved.length})`}
                          </button>
                        </div>
                      )}

                      {proposal.status === 'resolved' && (
                        <p className="sn-sync-ok" role="status">All changes in this proposal were resolved. The sync baseline was advanced to the latest source revisions so resolved updates are not proposed again.</p>
                      )}
                    </div>
                  )}

                  <div className="sn-sync-card">
                    <p className="sn-sync-hint">
                      <strong style={{ color: '#dcdce8' }}>How this stays safe:</strong> proposals are computed against the source revision stored in your sync baseline. Accepted changes apply only to untouched blocks; if you edited a block after the proposal was created, PageLM reports a conflict and leaves your edit intact.
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
