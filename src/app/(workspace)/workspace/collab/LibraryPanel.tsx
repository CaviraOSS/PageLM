'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Badge,
  Btn,
  Card,
  CopyId,
  Empty,
  Field,
  Note,
  api,
  clone_json_example,
  error_message,
  fmt_datetime,
  type CollabUser,
} from './collab-kit';

const KINDS = ['course', 'deck', 'template', 'notebook', 'study-pack'] as const;

type LibraryItem = {
  id: string;
  authorId: string;
  authorName: string;
  kind: string;
  title: string;
  description: string;
  subject: string;
  tags: string[];
  status: string;
  cloneCount: number;
  createdAt: number;
  updatedAt: number;
  payload?: Record<string, unknown>;
  moderationNotes?: string | null;
};
type Clone = {
  id: string;
  itemId: string;
  itemTitle: string;
  kind: string;
  title: string;
  payload: Record<string, unknown>;
  deckId?: string;
  docId?: string;
  createdAt: number;
};

export default function LibraryPanel({ user }: { user: CollabUser }) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [clones, setClones] = useState<Clone[]>([]);
  const [selected, setSelected] = useState<LibraryItem | null>(null);
  const [kindFilter, setKindFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const [kind, setKind] = useState<string>('deck');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('General');
  const [tags, setTags] = useState('');
  const [payloadText, setPayloadText] = useState(clone_json_example('deck'));

  const load_library = useCallback(async (kindValue = kindFilter, qValue = search) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (kindValue) params.set('kind', kindValue);
      if (qValue.trim()) params.set('q', qValue.trim());
      params.set('limit', '30');
      const data = await api<{ items: LibraryItem[]; total: number }>(`library?${params.toString()}`);
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setLoading(false);
    }
  }, [kindFilter, search]);

  const load_clones = useCallback(async () => {
    try {
      const data = await api<{ clones: Clone[] }>('library/clones');
      setClones(data.clones);
    } catch {
      setClones([]);
    }
  }, []);

  useEffect(() => {
    void load_library('', '');
    void load_clones();
  }, [load_library, load_clones]);

  const publish = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    let payload: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(payloadText || '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('Payload must be a JSON object.');
        return;
      }
      payload = parsed as Record<string, unknown>;
    } catch {
      setError('Payload must be valid JSON.');
      return;
    }
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ item: LibraryItem }>('library', {
          body: {
            kind,
            title: title.trim(),
            description: description.trim(),
            subject: subject.trim() || 'General',
            tags: tags.split(',').map(tag => tag.trim()).filter(Boolean),
            payload,
          },
        });
        setTitle('');
        setDescription('');
        setTags('');
        setNotice(
          data.item.status === 'published'
            ? 'Published to the public library after passing the content moderation filter.'
            : 'Submitted for moderation review. Flagged content stays hidden from discovery until a moderator approves it.',
        );
        await load_library(kindFilter, search);
        setSelected(data.item);
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const view_item = async (id: string) => {
    setError('');
    try {
      const data = await api<{ item: LibraryItem }>(`library/${id}`);
      setSelected(data.item);
    } catch (err) {
      setError(error_message(err));
    }
  };

  const clone_item = async (item: LibraryItem) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const data = await api<{ item: LibraryItem; clone: Clone }>(`library/${item.id}/clone`, { body: {} });
      const where = data.clone.deckId
        ? ` New private deck ID: ${data.clone.deckId} (open the Shared Decks tab to study it).`
        : data.clone.docId
          ? ` New private document ID: ${data.clone.docId} (open the Docs tab to edit it).`
          : ' Saved to My clones.';
      setNotice(`Cloned “${data.item.title}”.${where}`);
      await load_library(kindFilter, search);
      await load_clones();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const apply_filters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void load_library(kindFilter, search);
  };

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Moderated public course & resource library" subtitle="Discover courses, deck packs and templates that passed authentication + content moderation. Publishing flagged content holds it in the moderation queue instead of exposing it publicly.">
            <form className="clb-row" onSubmit={apply_filters} style={{ alignItems: 'flex-end' }}>
              <Field label="Kind">
                <select className="clb-select" value={kindFilter} disabled={loading} onChange={event => setKindFilter(event.target.value)}>
                  <option value="">All kinds</option>
                  {KINDS.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
              </Field>
              <Field label="Search">
                <input className="clb-input" value={search} maxLength={80} placeholder="Title, description, subject or tag" disabled={loading} onChange={event => setSearch(event.target.value)} />
              </Field>
              <Btn type="submit" disabled={loading}>{loading ? 'Searching…' : 'Search'}</Btn>
            </form>
            <hr className="clb-divider" />
            <div className="clb-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <span className="clb-label">Published resources ({total})</span>
              <Btn size="sm" disabled={loading} onClick={() => void load_library(kindFilter, search)}>Refresh</Btn>
            </div>
            {items.length === 0 ? <Empty title="Nothing published yet"><p>Publish a deck, course or template below, or try a different search.</p></Empty> : (
              <ul className="clb-list" style={{ maxHeight: 560 }}>
                {items.map(item => (
                  <li key={item.id} className="clb-item" data-active={selected?.id === item.id}>
                    <div className="clb-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="clb-item-title">
                          {item.title}
                          <Badge tone="cyan">{item.kind}</Badge>
                          <Badge tone="neutral">{item.subject}</Badge>
                          {item.status === 'published' && <Badge tone="good">published</Badge>}
                        </div>
                        <div className="clb-item-meta">
                          by {item.authorName} · {item.cloneCount} clone{item.cloneCount === 1 ? '' : 's'} · {fmt_datetime(item.createdAt)}
                        </div>
                        {item.description && <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--lm-ink-soft, #b5b5b5)', lineHeight: 1.5 }}>{item.description}</p>}
                        {item.tags.length > 0 && (
                          <div className="clb-row" style={{ marginTop: 7 }}>
                            {item.tags.map(tag => <span key={tag} className="clb-chip">#{tag}</span>)}
                          </div>
                        )}
                      </div>
                      <div className="clb-row" style={{ gap: 5 }}>
                        <Btn size="sm" disabled={busy} onClick={() => void view_item(item.id)}>View</Btn>
                        <Btn size="sm" variant="good" disabled={busy} onClick={() => void clone_item(item)}>Clone</Btn>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Publish a resource" subtitle="Everything is sanitised and scanned by the moderation pipeline before it can appear in discovery.">
            <form className="clb-col" onSubmit={publish}>
              <div className="clb-row">
                <Field label="Kind">
                  <select className="clb-select" value={kind} disabled={busy} onChange={event => { setKind(event.target.value); setPayloadText(clone_json_example(event.target.value)); }}>
                    {KINDS.map(item => <option key={item} value={item}>{item}</option>)}
                  </select>
                </Field>
                <Field label="Title">
                  <input className="clb-input" value={title} maxLength={160} placeholder="e.g. Calculus Flashcards" disabled={busy} onChange={event => setTitle(event.target.value)} />
                </Field>
                <Field label="Subject">
                  <input className="clb-input" value={subject} maxLength={80} disabled={busy} onChange={event => setSubject(event.target.value)} />
                </Field>
              </div>
              <Field label="Description">
                <textarea className="clb-textarea" style={{ minHeight: 64 }} value={description} maxLength={4000} placeholder="Who is this for and what does it contain?" disabled={busy} onChange={event => setDescription(event.target.value)} />
              </Field>
              <Field label="Tags (comma separated)">
                <input className="clb-input" value={tags} maxLength={400} placeholder="calculus, flashcards, exam-prep" disabled={busy} onChange={event => setTags(event.target.value)} />
              </Field>
              <Field label="Payload (JSON object)" hint="Decks expect { cards: [{ question, answer, tag }] }; templates with { content } clone into a private collaborative doc; courses can use { modules: [...] }.">
                <textarea className="clb-textarea clb-mono" style={{ minHeight: 150 }} value={payloadText} spellCheck={false} disabled={busy} onChange={event => setPayloadText(event.target.value)} />
              </Field>
              <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                <Btn size="sm" disabled={busy} onClick={() => setPayloadText(clone_json_example(kind))}>Insert example payload</Btn>
                <Btn variant="primary" type="submit" disabled={busy || title.trim().length < 3}>Publish resource</Btn>
              </div>
            </form>
          </Card>
        </div>

        <div className="clb-col">
          {selected ? (
            <Card
              title={selected.title}
              subtitle={`${selected.kind} · ${selected.subject} · by ${selected.authorName}`}
              actions={<>
                <Badge tone={selected.status === 'published' ? 'good' : selected.status === 'pending_review' ? 'warn' : selected.status === 'removed' ? 'bad' : 'warn'}>{selected.status}</Badge>
                {selected.status === 'published' && <Btn size="sm" variant="good" disabled={busy} onClick={() => void clone_item(selected)}>Clone</Btn>}
              </>}
            >
              <div className="clb-col">
                <p className="clb-muted">Item ID <CopyId value={selected.id} /> · {selected.cloneCount} clone{selected.cloneCount === 1 ? '' : 's'} · updated {fmt_datetime(selected.updatedAt)}</p>
                {selected.description && <p style={{ margin: 0, fontSize: 12.8, lineHeight: 1.55, color: 'var(--lm-ink-soft, #b5b5b5)' }}>{selected.description}</p>}
                {selected.tags.length > 0 && (
                  <div className="clb-row">{selected.tags.map(tag => <span key={tag} className="clb-chip">#{tag}</span>)}</div>
                )}
                {selected.status === 'pending_review' && (
                  <Note tone="warn">This item is waiting in the moderation queue and is not visible to other users until approved.</Note>
                )}
                {selected.moderationNotes && <Note tone="warn">Moderator notes: {selected.moderationNotes}</Note>}
                {selected.payload && (
                  <>
                    <span className="clb-label">Payload</span>
                    <pre className="clb-pre">{JSON.stringify(selected.payload, null, 2)}</pre>
                  </>
                )}
              </div>
            </Card>
          ) : (
            <Card title="Resource preview">
              <Empty title="Select a published resource"><p>Inspect the payload before cloning a deck, template or course pack into your workspace.</p></Empty>
            </Card>
          )}

          <Card title={`My clones (${clones.length})`} subtitle="Cloned decks become private personal decks; cloned templates become private docs; other kinds are saved as snapshots.">
            {clones.length === 0 ? <p className="clb-muted">You have not cloned anything yet.</p> : (
              <ul className="clb-list" style={{ maxHeight: 340 }}>
                {clones.map(clone => (
                  <li key={clone.id} className="clb-item">
                    <div className="clb-item-title">
                      {clone.title}
                      <Badge tone="cyan">{clone.kind}</Badge>
                      {clone.deckId && <Badge tone="good">deck</Badge>}
                      {clone.docId && <Badge tone="accent">document</Badge>}
                    </div>
                    <div className="clb-item-meta">
                      cloned {fmt_datetime(clone.createdAt)}
                      {clone.deckId && <> · deck <CopyId value={clone.deckId} /></>}
                      {clone.docId && <> · doc <CopyId value={clone.docId} /></>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <span className="clb-muted" style={{ display: 'none' }}>{user.id}</span>
        </div>
      </div>
    </div>
  );
}
