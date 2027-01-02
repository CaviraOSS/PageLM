'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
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

type Participant = { userId: string; displayName: string; joinedAt: number; lastSeen: number; muted: boolean; mutedBy: string | null; isSelf?: boolean };
type RoomSummary = {
  id: string;
  ownerId: string;
  groupId: string | null;
  sessionId: string | null;
  title: string;
  moderationState: string;
  participantCount: number;
  createdAt: number;
  updatedAt: number;
};
type RoomDetail = RoomSummary & { participants: Participant[]; canModerate: boolean; joined: boolean; serverNow: number };
type Signal = { id: number; roomId: string; fromUserId: string; type: 'offer' | 'answer' | 'ice'; payload: Record<string, unknown>; createdAt: number };
type StudyOption = { id: string; title: string; groupId: string | null };

const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

export default function VoicePanel({ user }: { user: CollabUser }) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [studySessions, setStudySessions] = useState<StudyOption[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [joined, setJoined] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [peerStates, setPeerStates] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [groupId, setGroupId] = useState('');
  const [sessionId, setSessionId] = useState('');

  const selectedRef = useRef<string | null>(null);
  const roomRef = useRef<RoomDetail | null>(null);
  const joinedRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const signalSinceRef = useRef(0);
  const processedSignalsRef = useRef<Set<number>>(new Set());
  const userRef = useRef(user);
  userRef.current = user;
  selectedRef.current = selected;
  roomRef.current = room;
  joinedRef.current = joined;

  const load_list = useCallback(async () => {
    try {
      const data = await api<{ rooms: RoomSummary[] }>('voice/rooms');
      setRooms(data.rooms);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_room = useCallback(async (id: string, quiet = false) => {
    try {
      const data = await api<{ room: RoomDetail }>(`voice/rooms/${id}`);
      setRoom(data.room);
      roomRef.current = data.room;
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
      try {
        const data = await api<{ sessions: StudyOption[] }>('study-sessions');
        setStudySessions(data.sessions.map(item => ({ id: item.id, title: item.title, groupId: item.groupId })));
      } catch {
        setStudySessions([]);
      }
    })();
  }, [load_list]);

  const send_signal = useCallback(async (to: string, type: 'offer' | 'answer' | 'ice', payload: Record<string, unknown>) => {
    const roomId = selectedRef.current;
    if (!roomId) return;
    try {
      await api(`voice/rooms/${roomId}/signals`, { body: { to, type, payload } });
    } catch {
      // Signaling failures are recoverable; the next poll/round retries.
    }
  }, []);

  const cleanup_peer = useCallback((peerId: string) => {
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // already closed
      }
      pcsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    const audio = audioElsRef.current.get(peerId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audioElsRef.current.delete(peerId);
    }
    setPeerStates(prev => {
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const cleanup_all = useCallback(() => {
    for (const peerId of [...pcsRef.current.keys()]) cleanup_peer(peerId);
    for (const peerId of [...audioElsRef.current.keys()]) cleanup_peer(peerId);
    const stream = localStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    localStreamRef.current = null;
    pendingIceRef.current.clear();
    signalSinceRef.current = 0;
    processedSignalsRef.current.clear();
  }, [cleanup_peer]);

  const create_peer = useCallback((peerId: string): RTCPeerConnection | null => {
    if (typeof window === 'undefined' || typeof window.RTCPeerConnection === 'undefined') return null;
    const existing = pcsRef.current.get(peerId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const stream = localStreamRef.current;
    if (stream) {
      for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
    }
    pc.onicecandidate = event => {
      if (event.candidate) {
        const init = typeof event.candidate.toJSON === 'function' ? event.candidate.toJSON() : { candidate: event.candidate.candidate, sdpMid: event.candidate.sdpMid, sdpMLineIndex: event.candidate.sdpMLineIndex };
        void send_signal(peerId, 'ice', { candidate: init });
      }
    };
    pc.ontrack = event => {
      let audio = audioElsRef.current.get(peerId);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        audioElsRef.current.set(peerId, audio);
      }
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      audio.srcObject = remoteStream;
      const participant = roomRef.current?.participants.find(item => item.userId === peerId);
      audio.muted = Boolean(participant?.muted);
      void audio.play().catch(() => undefined);
    };
    pc.onconnectionstatechange = () => {
      setPeerStates(prev => ({ ...prev, [peerId]: pc.connectionState }));
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        cleanup_peer(peerId);
      }
    };
    pcsRef.current.set(peerId, pc);
    return pc;
  }, [cleanup_peer, send_signal]);

  const flush_ice = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || !pc.remoteDescription) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        // ignore stale candidate
      }
    }
  }, []);

  const make_offer = useCallback(async (peerId: string) => {
    if (pcsRef.current.has(peerId)) return;
    if (!localStreamRef.current) return;
    const pc = create_peer(peerId);
    if (!pc) return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const description = pc.localDescription;
      if (description) await send_signal(peerId, 'offer', { sdp: description.sdp, type: description.type });
    } catch (err) {
      setPeerStates(prev => ({ ...prev, [peerId]: `offer-failed: ${err instanceof Error ? err.message : 'error'}` }));
    }
  }, [create_peer, send_signal]);

  const handle_signal = useCallback(async (signal: Signal) => {
    const self = userRef.current;
    if (signal.fromUserId === self.id) return;
    const from = signal.fromUserId;
    if (signal.type === 'offer') {
      const sdp = typeof signal.payload.sdp === 'string' ? signal.payload.sdp : '';
      if (!sdp) return;
      let pc = pcsRef.current.get(from);
      if (pc && pc.signalingState !== 'stable') {
        // A duplicate/retried offer while negotiating: ignore.
        return;
      }
      if (!pc) {
        const created = create_peer(from);
        if (!created) return;
        pc = created;
      }
      try {
        await pc.setRemoteDescription({ type: 'offer', sdp });
        await flush_ice(from, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        const description = pc.localDescription;
        if (description) await send_signal(from, 'answer', { sdp: description.sdp, type: description.type });
      } catch {
        cleanup_peer(from);
      }
      return;
    }
    if (signal.type === 'answer') {
      const sdp = typeof signal.payload.sdp === 'string' ? signal.payload.sdp : '';
      const pc = pcsRef.current.get(from);
      if (!pc || !sdp) return;
      try {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription({ type: 'answer', sdp });
          await flush_ice(from, pc);
        }
      } catch {
        cleanup_peer(from);
      }
      return;
    }
    const candidate = signal.payload.candidate;
    if (!candidate || typeof candidate !== 'object') return;
    const init = candidate as RTCIceCandidateInit;
    const pc = pcsRef.current.get(from);
    if (pc?.remoteDescription) {
      try {
        await pc.addIceCandidate(init);
      } catch {
        // ignore bad candidate
      }
    } else {
      const queue = pendingIceRef.current.get(from) ?? [];
      queue.push(init);
      pendingIceRef.current.set(from, queue);
    }
  }, [cleanup_peer, create_peer, flush_ice, send_signal]);

  const reconcile_peers = useCallback((current: RoomDetail) => {
    const self = userRef.current;
    const others = current.participants.filter(participant => participant.userId !== self.id);
    const activeIds = new Set(others.map(participant => participant.userId));
    for (const peerId of [...pcsRef.current.keys()]) {
      if (!activeIds.has(peerId)) cleanup_peer(peerId);
    }
    for (const participant of others) {
      const audio = audioElsRef.current.get(participant.userId);
      if (audio) audio.muted = participant.muted;
      if (localStreamRef.current && self.id < participant.userId && !pcsRef.current.has(participant.userId)) {
        void make_offer(participant.userId);
      }
    }
    const me = current.participants.find(participant => participant.userId === self.id);
    const muted = Boolean(me?.muted);
    const stream = localStreamRef.current;
    if (stream) {
      for (const track of stream.getAudioTracks()) track.enabled = !muted;
    }
  }, [cleanup_peer, make_offer]);

  const ensure_local_media = useCallback(async (): Promise<MediaStream | null> => {
    if (localStreamRef.current) return localStreamRef.current;
    if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof window.RTCPeerConnection === 'undefined') {
      setAudioError('Voice audio is unavailable in this browser (no microphone/WebRTC support). You can still join presence and view signaling activity.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      localStreamRef.current = stream;
      setAudioError('');
      return stream;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'permission denied';
      setAudioError(`Microphone unavailable (${message}). You can still join the room in listen/presence mode; check browser permissions to speak.`);
      return null;
    }
  }, []);

  const join_room = useCallback(async (roomId: string) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await ensure_local_media();
      const data = await api<{ room: RoomDetail }>(`voice/rooms/${roomId}/join`, { body: {} });
      setRoom(data.room);
      roomRef.current = data.room;
      setJoined(true);
      joinedRef.current = true;
      signalSinceRef.current = 0;
      processedSignalsRef.current.clear();
      setPeerStates({});
      reconcile_peers(data.room);
      await load_list();
    } catch (err) {
      setError(error_message(err));
      cleanup_all();
      setJoined(false);
      joinedRef.current = false;
    } finally {
      setBusy(false);
    }
  }, [cleanup_all, ensure_local_media, load_list, reconcile_peers]);

  const leave_room = useCallback(async () => {
    const roomId = selectedRef.current;
    cleanup_all();
    setJoined(false);
    joinedRef.current = false;
    setPeerStates({});
    if (roomId) {
      try {
        await api(`voice/rooms/${roomId}/leave`, { body: {} });
      } catch {
        // leave best-effort
      }
      await load_room(roomId, true);
      await load_list();
    }
  }, [cleanup_all, load_list, load_room]);

  const select_room = (id: string) => {
    void (async () => {
      if (joinedRef.current) await leave_room();
      setSelected(id);
      setNotice('');
      setError('');
      await load_room(id);
    })();
  };

  useEffect(() => {
    if (!selected) return;
    void load_room(selected);
  }, [selected, load_room]);

  useEffect(() => () => {
    cleanup_all();
    const roomId = selectedRef.current;
    if (roomId) void api(`voice/rooms/${roomId}/leave`, { body: {} }).catch(() => undefined);
  }, [cleanup_all]);

  usePoll(async () => {
    const roomId = selectedRef.current;
    if (!roomId || !joinedRef.current) return;
    try {
      const data = await api<{ room: RoomDetail }>(`voice/rooms/${roomId}/join`, { body: {} });
      setRoom(data.room);
      roomRef.current = data.room;
      reconcile_peers(data.room);
    } catch (err) {
      const message = error_message(err);
      cleanup_all();
      setJoined(false);
      joinedRef.current = false;
      setPeerStates({});
      setNotice(message);
      await load_room(roomId, true);
      await load_list();
    }
  }, 4000, joined && Boolean(selected));

  usePoll(async () => {
    const roomId = selectedRef.current;
    if (!roomId || !joinedRef.current) return;
    try {
      const data = await api<{ signals: Signal[]; serverNow: number }>(`voice/rooms/${roomId}/signals?since=${signalSinceRef.current}`);
      for (const signal of data.signals) {
        if (processedSignalsRef.current.has(signal.id)) continue;
        processedSignalsRef.current.add(signal.id);
        if (signal.id > signalSinceRef.current) signalSinceRef.current = signal.id;
        await handle_signal(signal);
      }
    } catch {
      // transient polling error
    }
  }, 1200, joined && Boolean(selected));

  const create_room = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ room: RoomDetail }>('voice/rooms', {
          body: { title: title.trim(), ...(groupId ? { groupId } : {}), ...(sessionId ? { sessionId } : {}) },
        });
        setTitle('');
        setSelected(data.room.id);
        await load_list();
        await join_room(data.room.id);
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const toggle_self_mute = async () => {
    if (!room || !joined) return;
    setError('');
    const me = room.participants.find(participant => participant.userId === user.id);
    const nextMuted = !me?.muted;
    setBusy(true);
    try {
      const data = await api<{ roomId: string; participant: Participant }>(`voice/rooms/${room.id}/mute`, { body: { userId: user.id, muted: nextMuted } });
      const updated: RoomDetail = { ...room, participants: room.participants.map(item => item.userId === user.id ? data.participant : item) };
      setRoom(updated);
      roomRef.current = updated;
      const stream = localStreamRef.current;
      if (stream) for (const track of stream.getAudioTracks()) track.enabled = !data.participant.muted;
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const moderate_mute = async (participant: Participant) => {
    if (!room) return;
    setError('');
    setBusy(true);
    try {
      const data = await api<{ roomId: string; participant: Participant }>(`voice/rooms/${room.id}/mute`, { body: { userId: participant.userId, muted: !participant.muted } });
      setRoom({ ...room, participants: room.participants.map(item => item.userId === participant.userId ? data.participant : item) });
      const audio = audioElsRef.current.get(participant.userId);
      if (audio) audio.muted = data.participant.muted;
      setNotice(data.participant.muted ? `${participant.displayName} muted.` : `${participant.displayName} unmuted.`);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const kick_participant = async (participant: Participant) => {
    if (!room) return;
    setError('');
    setBusy(true);
    try {
      await api(`voice/rooms/${room.id}/kick`, { body: { userId: participant.userId, reason: 'Removed by moderator', minutes: 15 } });
      cleanup_peer(participant.userId);
      const updated = { ...room, participants: room.participants.filter(item => item.userId !== participant.userId), participantCount: Math.max(0, room.participantCount - 1) };
      setRoom(updated);
      roomRef.current = updated;
      setNotice(`${participant.displayName} removed from the voice room for 15 minutes.`);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const delete_room = async () => {
    if (!room) return;
    setError('');
    setBusy(true);
    try {
      await leave_room();
      await api(`voice/rooms/${room.id}`, { method: 'DELETE' });
      setSelected(null);
      setRoom(null);
      await load_list();
      setNotice('Voice room deleted.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const me = room?.participants.find(participant => participant.userId === user.id);
  const mutedByModerator = Boolean(me?.muted && me.mutedBy && me.mutedBy !== user.id);

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      {audioError && <Note tone="warn">{audioError}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Voice rooms" subtitle="Peer-to-peer browser WebRTC audio rooms with authenticated SDP/ICE signaling. Mute and kick controls are enforced server-side; rooms work within your study groups or directly by room link.">
            <ul className="clb-list" style={{ maxHeight: 250 }}>
              {rooms.length === 0 && <li><Empty title="No voice rooms yet"><p>Create a room for your study group or a focused session.</p></Empty></li>}
              {rooms.map(item => (
                <li key={item.id}>
                  <button type="button" className="clb-item clb-click" data-active={selected === item.id} onClick={() => select_room(item.id)}>
                    <div className="clb-item-title">
                      {item.title}
                      <Badge tone={item.participantCount ? 'good' : 'neutral'}>{item.participantCount} in room</Badge>
                      {item.groupId && <Badge tone="accent">group</Badge>}
                      {item.sessionId && <Badge tone="cyan">study session</Badge>}
                    </div>
                    <div className="clb-item-meta">updated {fmt_datetime(item.updatedAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
            <hr className="clb-divider" />
            <form className="clb-col" onSubmit={create_room}>
              <Field label="New voice room title">
                <input className="clb-input" value={title} maxLength={120} placeholder="e.g. Physics revision room" disabled={busy} onChange={event => setTitle(event.target.value)} />
              </Field>
              <div className="clb-row">
                <Field label="Study group (optional)">
                  <select className="clb-select" value={groupId} disabled={busy} onChange={event => { setGroupId(event.target.value); setSessionId(''); }}>
                    <option value="">Open room (any signed-in user with ID)</option>
                    {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                  </select>
                </Field>
                <Field label="Link to study session (optional)">
                  <select className="clb-select" value={sessionId} disabled={busy || !studySessions.length} onChange={event => setSessionId(event.target.value)}>
                    <option value="">No linked session</option>
                    {studySessions.map(session => <option key={session.id} value={session.id}>{session.title}</option>)}
                  </select>
                </Field>
              </div>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || !title.trim()}>Create voice room</Btn>
              </div>
            </form>
          </Card>

          <Card title="How the audio room works" subtitle="Signaling only flows through authenticated endpoints; audio itself is peer-to-peer WebRTC.">
            <ul className="clb-feature-list" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
              <li className="clb-feature"><b>1 · Join the room</b>Your browser asks for microphone permission and registers presence. If microphone or WebRTC is unavailable, the room still works in graceful presence/listen mode.</li>
              <li className="clb-feature"><b>2 · Signal exchange</b>Peers exchange SDP offers/answers and ICE candidates through <span className="clb-mono">/api/v1/collab/voice/rooms/:id/signals</span>; only addressed recipients can read a signal.</li>
              <li className="clb-feature"><b>3 · Moderation</b>The room owner, group moderators or platform moderators can mute or remove a participant. A moderator mute blocks self-unmute until lifted, and removed participants cannot rejoin until the kick expires.</li>
            </ul>
          </Card>
        </div>

        <div className="clb-col">
          {room ? (
            <>
              <Card
                title={room.title}
                subtitle={`Room ID ${''}`}
                actions={<>
                  {room.canModerate && <Badge tone="accent">can moderate</Badge>}
                  <Badge tone={joined ? 'good' : 'neutral'}>{joined ? 'joined' : 'not joined'}</Badge>
                </>}
              >
                <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                  <span className="clb-muted"><CopyId value={room.id} /> · owner {room.ownerId === user.id ? 'you' : 'member'}</span>
                  <span className="clb-muted">synced {fmt_datetime(room.serverNow)}</span>
                </div>
                <div className="clb-row" style={{ marginTop: 12 }}>
                  {!joined ? (
                    <Btn variant="good" disabled={busy} onClick={() => void join_room(room.id)}>Join voice room</Btn>
                  ) : (
                    <>
                      <Btn variant={me?.muted ? 'accent' : 'default'} disabled={busy || mutedByModerator} onClick={() => void toggle_self_mute()}>
                        {me?.muted ? (mutedByModerator ? 'Muted by moderator' : 'Unmute microphone') : 'Mute microphone'}
                      </Btn>
                      <Btn variant="danger" disabled={busy} onClick={() => void leave_room()}>Leave room</Btn>
                    </>
                  )}
                  {room.canModerate && (
                    <Btn size="sm" variant="danger" disabled={busy} onClick={() => void delete_room()}>Delete room</Btn>
                  )}
                </div>
                {joined && (
                  <p className="clb-hint" style={{ marginTop: 8 }}>
                    Peer connections: {Object.keys(peerStates).length === 0 ? 'waiting for other participants' : Object.entries(peerStates).map(([id, state]) => `${room.participants.find(p => p.userId === id)?.displayName ?? 'peer'}: ${state}`).join(' · ')}
                  </p>
                )}
                <hr className="clb-divider" />
                <span className="clb-label">Participants ({room.participants.length})</span>
                {room.participants.length === 0 ? <p className="clb-muted">Nobody is in the room right now.</p> : (
                  <ul className="clb-list" style={{ maxHeight: 300 }}>
                    {room.participants.map(participant => (
                      <li key={participant.userId} className="clb-item">
                        <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                          <div className="clb-row" style={{ gap: 7 }}>
                            <Avatar name={participant.displayName} />
                            <span className="clb-item-title">{participant.displayName}</span>
                            {participant.userId === room.ownerId && <Badge tone="accent">host</Badge>}
                            {participant.userId === user.id && <Badge tone="cyan">you</Badge>}
                            {participant.muted ? <Badge tone="warn">muted{participant.mutedBy && participant.mutedBy !== participant.userId ? ' by moderator' : ''}</Badge> : <Badge tone="good">live</Badge>}
                          </div>
                          {room.canModerate && participant.userId !== user.id && (
                            <div className="clb-row" style={{ gap: 5 }}>
                              <Btn size="sm" disabled={busy} onClick={() => void moderate_mute(participant)}>{participant.muted ? 'Unmute' : 'Mute'}</Btn>
                              <Btn size="sm" variant="danger" disabled={busy} onClick={() => void kick_participant(participant)}>Remove</Btn>
                            </div>
                          )}
                        </div>
                        <div className="clb-item-meta">joined {fmt_datetime(participant.joinedAt)}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              {!joined && (
                <Note tone="info">
                  Join to authenticate presence and start peer signaling. Your microphone stays off until you join. Audio is peer-to-peer; if the network blocks direct connections, browsers use the configured STUN server and surface connection state per peer.
                </Note>
              )}
            </>
          ) : (
            <Card title="Audio room">
              <Empty title="Select or create a voice room"><p>Bring a study group into a live voice room with moderator controls.</p></Empty>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
