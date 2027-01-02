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
  error_message,
  fmt_date,
  fmt_datetime,
  type CollabUser,
  type GroupOption,
} from './collab-kit';

type DeckCard = { id: string; deckId: string; question: string; answer: string; tag: string; createdBy: string | null; createdAt: number; updatedAt: number };
type DeckSummary = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  description: string;
  subject: string;
  forkedFrom: string | null;
  revision: number;
  moderationState: string;
  createdAt: number;
  updatedAt: number;
  myRole: string | null;
  canEdit: boolean;
  cardCount: number;
  subscribed: boolean;
  ownerName: string;
};
type DeckDetail = DeckSummary & { canManage: boolean; cards: DeckCard[]; subscriberCount: number; serverNow: number };
type CardSchedule = {
  reps: number;
  repsTotal: number;
  lapses: number;
  state: string;
  stability: number;
  difficulty: number;
  due: number | null;
  lastRated: number | null;
  lastRating: string | null;
  intervalDays: number;
  ease: number;
  retrievability: number | null;
  dueNow: boolean;
};
type ScheduleCard = DeckCard & { schedule: CardSchedule | null };
type ScheduleResponse = { deckId: string; subscribed: boolean; dueCount: number; cards: ScheduleCard[]; serverNow: number };
type ReviewResponse = { deckId: string; cardId: string; schedule: CardSchedule; serverNow: number };

const RATINGS: [string, string][] = [['again', 'Again'], ['hard', 'Hard'], ['good', 'Good'], ['easy', 'Easy']];

const schedule_label = (schedule: CardSchedule | null): string => {
  if (!schedule) return 'New card';
  if (schedule.dueNow) return 'Due now';
  return `Due ${fmt_date(schedule.due)}`;
};

export default function DecksPanel({ user }: { user: CollabUser }) {
  const [decks, setDecks] = useState<DeckSummary[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [deck, setDeck] = useState<DeckDetail | null>(null);
  const [schedule, setSchedule] = useState<ScheduleResponse | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('General');
  const [groupId, setGroupId] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [tag, setTag] = useState('General');
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const load_list = useCallback(async () => {
    try {
      const data = await api<{ decks: DeckSummary[] }>('decks');
      setDecks(data.decks);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_deck = useCallback(async (id: string) => {
    try {
      const [deckData, scheduleData] = await Promise.all([
        api<{ deck: DeckDetail }>(`decks/${id}`),
        api<ScheduleResponse>(`decks/${id}/schedule`),
      ]);
      setDeck(deckData.deck);
      setSchedule(scheduleData);
    } catch (err) {
      setError(error_message(err));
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
      setRevealed({});
      void load_deck(selected);
    } else {
      setDeck(null);
      setSchedule(null);
    }
  }, [selected, load_deck]);

  const create_deck = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ deck: DeckDetail }>('decks', {
          body: { title: title.trim(), description: description.trim(), subject: subject.trim() || 'General', ...(groupId ? { groupId } : {}) },
        });
        setTitle('');
        setDescription('');
        await load_list();
        setSelected(data.deck.id);
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const add_card = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!deck) return;
    setError('');
    setBusy(true);
    void (async () => {
      try {
        await api(`decks/${deck.id}/cards`, { body: { question: question.trim(), answer: answer.trim(), tag: tag.trim() || 'General' } });
        setQuestion('');
        setAnswer('');
        await load_deck(deck.id);
        await load_list();
        setNotice('Card added to the shared deck.');
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const remove_card = async (cardId: string) => {
    if (!deck) return;
    setError('');
    setBusy(true);
    try {
      await api(`decks/${deck.id}/cards/${cardId}`, { method: 'DELETE' });
      await load_deck(deck.id);
      await load_list();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const subscribe = async (subscribeValue: boolean) => {
    if (!deck) return;
    setError('');
    setBusy(true);
    try {
      if (subscribeValue) await api(`decks/${deck.id}/subscribe`, { body: {} });
      else await api(`decks/${deck.id}/subscribe`, { method: 'DELETE' });
      await load_deck(deck.id);
      await load_list();
      setNotice(subscribeValue ? 'Subscribed. Your FSRS review schedule is private to your account.' : 'Unsubscribed and cleared your private review schedule for this deck.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const fork = async () => {
    if (!deck) return;
    setError('');
    setBusy(true);
    try {
      const data = await api<{ deck: DeckDetail }>(`decks/${deck.id}/fork`, { body: { title: `${deck.title} (copy)`.slice(0, 160) } });
      await load_list();
      setSelected(data.deck.id);
      setNotice('Deck forked into your personal decks with fresh private schedules.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const review = async (cardId: string, rating: string) => {
    if (!deck) return;
    setError('');
    setBusy(true);
    try {
      await api<ReviewResponse>(`decks/${deck.id}/cards/${cardId}/review`, { body: { rating } });
      const next = await api<ScheduleResponse>(`decks/${deck.id}/schedule`);
      setSchedule(next);
      setNotice('Private FSRS review saved.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const delete_deck = async () => {
    if (!deck) return;
    setError('');
    setBusy(true);
    try {
      await api(`decks/${deck.id}`, { method: 'DELETE' });
      setSelected(null);
      await load_list();
      setNotice('Deck deleted.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const scheduleById = new Map((schedule?.cards ?? []).map(card => [card.id, card]));

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Shared flashcard decks" subtitle="Subscribe to group or shared decks, fork them into your own copy, and review with an FSRS schedule that stays private to each learner.">
            <ul className="clb-list" style={{ maxHeight: 260 }}>
              {decks.length === 0 && <li><Empty title="No decks yet"><p>Create a shared deck and invite classmates to subscribe.</p></Empty></li>}
              {decks.map(item => (
                <li key={item.id}>
                  <button type="button" className="clb-item clb-click" data-active={selected === item.id} onClick={() => setSelected(item.id)}>
                    <div className="clb-item-title">
                      {item.title}
                      <Badge tone="cyan">{item.cardCount} cards</Badge>
                      {item.subscribed && <Badge tone="good">subscribed</Badge>}
                      {item.groupId && <Badge tone="accent">group</Badge>}
                      {item.myRole && <Badge>{item.myRole}</Badge>}
                    </div>
                    <div className="clb-item-meta">{item.subject} · by {item.ownerName} · updated {fmt_datetime(item.updatedAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
            <hr className="clb-divider" />
            <form className="clb-col" onSubmit={create_deck}>
              <div className="clb-row">
                <Field label="New deck title">
                  <input className="clb-input" value={title} maxLength={160} placeholder="e.g. Organic Chemistry Mechanisms" disabled={busy} onChange={event => setTitle(event.target.value)} />
                </Field>
                <Field label="Subject">
                  <input className="clb-input" value={subject} maxLength={80} disabled={busy} onChange={event => setSubject(event.target.value)} />
                </Field>
              </div>
              <div className="clb-row">
                <Field label="Description">
                  <input className="clb-input" value={description} maxLength={1500} placeholder="What does this deck cover?" disabled={busy} onChange={event => setDescription(event.target.value)} />
                </Field>
                <Field label="Study group (optional)">
                  <select className="clb-select" value={groupId} disabled={busy} onChange={event => setGroupId(event.target.value)}>
                    <option value="">Personal deck</option>
                    {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                  </select>
                </Field>
              </div>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || !title.trim()}>Create deck</Btn>
              </div>
            </form>
          </Card>

          {deck && deck.canEdit && (
            <Card title="Add card to deck" subtitle="Question and answer are checked by the content moderation pipeline before going into a shared deck.">
              <form className="clb-col" onSubmit={add_card}>
                <Field label="Question">
                  <textarea className="clb-textarea" style={{ minHeight: 58 }} value={question} maxLength={4000} placeholder="e.g. What is the derivative of sin(x)?" disabled={busy} onChange={event => setQuestion(event.target.value)} />
                </Field>
                <Field label="Answer">
                  <textarea className="clb-textarea" style={{ minHeight: 58 }} value={answer} maxLength={4000} placeholder="e.g. cos(x)" disabled={busy} onChange={event => setAnswer(event.target.value)} />
                </Field>
                <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                  <Field label="Tag">
                    <input className="clb-input" value={tag} maxLength={80} disabled={busy} onChange={event => setTag(event.target.value)} />
                  </Field>
                  <Btn variant="primary" type="submit" disabled={busy || !question.trim() || !answer.trim()}>Add card</Btn>
                </div>
              </form>
            </Card>
          )}
        </div>

        <div className="clb-col">
          {deck ? (
            <>
              <Card
                title={deck.title}
                subtitle={deck.description || `${deck.subject} deck by ${deck.ownerName}`}
                actions={<>
                  {deck.subscribed ? (
                    <Btn size="sm" disabled={busy} onClick={() => void subscribe(false)}>Unsubscribe</Btn>
                  ) : (
                    <Btn size="sm" variant="good" disabled={busy} onClick={() => void subscribe(true)}>Subscribe</Btn>
                  )}
                  <Btn size="sm" variant="accent" disabled={busy} onClick={() => void fork()}>Fork</Btn>
                  {deck.canManage && <Btn size="sm" variant="danger" disabled={busy} onClick={() => void delete_deck()}>Delete</Btn>}
                </>}
              >
                <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                  <span className="clb-muted">ID <CopyId value={deck.id} /> · revision {deck.revision} · {deck.subscriberCount} subscriber{deck.subscriberCount === 1 ? '' : 's'}</span>
                  <span className="clb-row" style={{ gap: 5 }}>
                    <Badge tone={deck.canEdit ? 'accent' : 'neutral'}>{deck.myRole ?? 'viewer'}</Badge>
                    {schedule && <Badge tone={schedule.dueCount > 0 ? 'warn' : 'good'}>{schedule.dueCount} due now</Badge>}
                  </span>
                </div>
                <Note tone="info">
                  FSRS schedules are stored per learner account and are never shared with other deck subscribers. {schedule?.subscribed ? 'You are subscribed — rate a card to schedule your next review.' : 'Subscribe first to start reviewing privately.'}
                </Note>
                <hr className="clb-divider" />
                {deck.cards.length === 0 ? <Empty title="No cards in this deck"><p>Editors can add the first card from the left panel.</p></Empty> : (
                  <ul className="clb-list" style={{ maxHeight: 560 }}>
                    {deck.cards.map(card => {
                      const schedCard = scheduleById.get(card.id);
                      const sched = schedCard?.schedule ?? null;
                      const isOpen = Boolean(revealed[card.id]);
                      return (
                        <li key={card.id} className="clb-item">
                          <div className="clb-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="clb-item-title">{card.question}</div>
                              <div className="clb-item-meta">Tag: {card.tag}</div>
                            </div>
                            <div className="clb-row" style={{ gap: 5 }}>
                              {deck.canEdit && <Btn size="sm" variant="danger" disabled={busy} onClick={() => void remove_card(card.id)}>Delete</Btn>}
                            </div>
                          </div>
                          <div className="clb-row" style={{ marginTop: 8 }}>
                            <Btn size="sm" onClick={() => setRevealed(prev => ({ ...prev, [card.id]: !prev[card.id] }))}>{isOpen ? 'Hide answer' : 'Reveal answer'}</Btn>
                            <Badge tone={!sched || sched.dueNow ? 'warn' : 'good'}>{schedule_label(sched)}</Badge>
                            {sched && <span className="clb-muted">reps {sched.repsTotal} · stability {sched.stability.toFixed(1)} · {sched.lastRating ?? 'new'}</span>}
                          </div>
                          {isOpen && (
                            <div className="clb-item" style={{ marginTop: 8, background: '#050506' }}>
                              <p style={{ margin: 0, fontSize: 13, color: 'var(--lm-ink, #f5f5f5)', lineHeight: 1.55 }}>{card.answer}</p>
                            </div>
                          )}
                          {schedule?.subscribed && (
                            <div className="clb-row" style={{ marginTop: 8 }}>
                              {RATINGS.map(([rating, label]) => (
                                <Btn key={rating} size="sm" disabled={busy} onClick={() => void review(card.id, rating)}>{label}</Btn>
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </>
          ) : (
            <Card title="Deck viewer">
              <Empty title="Select or create a deck"><p>Shared decks work for groups; you can also fork any deck into a private copy.</p></Empty>
            </Card>
          )}
        </div>
      </div>
      <span className="clb-muted" style={{ display: 'none' }}>{user.id}</span>
    </div>
  );
}
