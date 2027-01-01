import { clean_podcast_turn } from './podcast_tags.ts';

export type PodcastTurn = { spk: 'A' | 'B'; md: string };
export type PodcastKeypoint = { turn: number; title: string; text: string };
export type PodcastBookmark = { id?: string; turn: number; time: number; label: string; kind?: 'bookmark' | 'note' };

export function podcastWords(text: string) {
  return clean_podcast_turn(text, 'plain').replace(/\*([^*\n]+)\*/g, '$1');
}

export function formatTime(seconds: number) {
  const total = Number.isFinite(seconds) ? Math.floor(Math.max(0, seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = String(Math.floor(total / 60) % 60);
  return (hours ? `${hours}:${minutes.padStart(2, '0')}` : minutes) + ':' + String(total % 60).padStart(2, '0');
}

export function episodeTimeline(segments: PodcastTurn[], duration: number, recorded?: number[]) {
  if (!Number.isFinite(duration) || duration <= 0 || !segments.length) return { estimated: false, starts: [] };
  if (recorded?.length === segments.length && recorded[0] === 0 &&
      recorded.every((start, index) => Number.isFinite(start) && start < duration && (!index || start > recorded[index - 1]))) {
    return { estimated: false, starts: recorded };
  }
  const weights = segments.map(({ md }) => Math.max(1, podcastWords(md).length));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let elapsed = 0;
  const starts = weights.map(weight => {
    const start = elapsed / total * duration;
    elapsed += weight;
    return start;
  });
  return { estimated: true, starts };
}

export function activeTurn(starts: number[], time: number) {
  for (let index = starts.length - 1; index >= 0; index--) {
    if (starts[index] <= time) return index;
  }
  return -1;
}

export function turnProgress(starts: number[], duration: number, index: number, time: number) {
  if (index < 0 || index >= starts.length || !Number.isFinite(time)) return 0;
  const start = starts[index];
  const next = index + 1 < starts.length ? starts[index + 1] : duration;
  if (!Number.isFinite(start) || !Number.isFinite(next) || next <= start) return 0;
  return Math.max(0, Math.min(1, (time - start) / (next - start)));
}

export function studyMarkdown(
  episode: { title: string; summary: string; segments: PodcastTurn[] },
  starts: number[],
  points: PodcastKeypoint[],
  bookmarks: PodcastBookmark[] = [],
  includeTranscript = false,
) {
  const lines: string[] = ['# ' + episode.title];
  if (episode.summary.trim()) lines.push('', episode.summary.trim());
  if (points.length) {
    lines.push('', '## Keypoints');
    for (const point of points) {
      const stamp = point.turn < starts.length ? '[' + formatTime(starts[point.turn]) + '] ' : '';
      lines.push('- ' + stamp + '**' + point.title + '** — ' + point.text);
    }
  }
  if (bookmarks.length) {
    lines.push('', '## Pinned moments');
    for (const mark of bookmarks) {
      lines.push('- [' + formatTime(mark.time) + '] Turn ' + (mark.turn + 1) + ': ' + mark.label);
    }
  }
  if (includeTranscript && episode.segments.length) {
    lines.push('', '## Transcript');
    for (const [index, segment] of episode.segments.entries()) {
      const stamp = index < starts.length ? '[' + formatTime(starts[index]) + '] ' : '';
      lines.push(stamp + '**Speaker ' + segment.spk + ':** ' + podcastWords(segment.md));
    }
  }
  return lines.join('\n');
}

const stopwords = new Set('about actually also another because being could does every first from have here into just like look make many might most only other over really same some than that their them then there these they thing this those through very want well were what when where which while will with would your'.split(' '));
const terms = (text: string) => [...new Set(text.toLowerCase().match(/\p{L}[\p{L}\p{M}]{3,}/gu) ?? [])].filter(word => !stopwords.has(word));

export function keypoints(segments: PodcastTurn[]): PodcastKeypoint[] {
  const sentence = new Intl.Segmenter(undefined, { granularity: 'sentence' });
  const groups = Math.min(5, Math.ceil(segments.length / 2));
  return Array.from({ length: groups }, (_, group) => {
    const start = Math.floor(group * segments.length / groups);
    const end = Math.floor((group + 1) * segments.length / groups);
    const lines = segments.slice(start, end).flatMap(({ md }, index) =>
      Array.from(sentence.segment(podcastWords(md)), ({ segment }) => {
        const text = segment.trim();
        return { text, turn: start + index, words: terms(text) };
      }),
    );
    const frequency = new Map<string, number>();
    for (const { words } of lines) for (const word of words) frequency.set(word, (frequency.get(word) ?? 0) + 1);
    let best = lines[0];
    let score = -Infinity;
    for (const line of lines) {
      const rank = line.words.reduce((sum, word) => sum + Math.sqrt(frequency.get(word) ?? 1), 0) /
        Math.sqrt(Math.max(6, line.words.length)) - (line.text.endsWith('?') ? 2 : 0) - Math.max(0, line.text.length - 210) / 60;
      if (rank > score) { best = line; score = rank; }
    }
    if (!best) return [];
    const [lead, second] = [...best.words].sort((a, b) => (frequency.get(b) ?? 0) - (frequency.get(a) ?? 0) || b.length - a.length);
    const label = [lead, second].filter(Boolean).join(' & ');
    const title = label ? label[0].toUpperCase() + label.slice(1) : `Part ${group + 1}`;
    return [{ turn: best.turn, title, text: best.text }];
  }).flat();
}

export type PodcastChapter = { index: number; turn: number; title: string; text: string };
export type PodcastCue = { start: number; end: number; speaker: 'A' | 'B'; text: string };

export function podcastChapters(segments: PodcastTurn[]): PodcastChapter[] {
  return keypoints(segments).map((point, index) => ({
    index,
    turn: point.turn,
    title: point.title,
    text: point.text,
  }));
}

export function estimateTurnStarts(segments: PodcastTurn[], duration: number) {
  if (!Array.isArray(segments) || !segments.length) return [];
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const weights = segments.map(({ md }) => Math.max(1, podcastWords(md).length));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let elapsed = 0;
  return weights.map(weight => {
    const start = (elapsed / total) * safeDuration;
    elapsed += weight;
    return start;
  });
}

function validStarts(starts: number[] | undefined, duration: number, count: number) {
  return !!starts && starts.length === count && Number.isFinite(duration) && duration > 0 &&
    starts.every((start, index) => Number.isFinite(start) && start >= 0 && start < duration && (!index || start > starts[index - 1]));
}

export function transcriptCues(
  episode: { segments: PodcastTurn[] },
  starts: number[],
  duration: number,
  wordTimings?: { text: string; start: number; end: number }[][],
): PodcastCue[] {
  const cues: PodcastCue[] = [];
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const resolvedStarts = validStarts(starts, safeDuration, episode.segments.length)
    ? starts
    : safeDuration > 0
      ? estimateTurnStarts(episode.segments, safeDuration)
      : starts;
  episode.segments.forEach((segment, index) => {
    const text = podcastWords(segment.md).replace(/\s+/g, ' ').trim();
    if (!text) return;
    const words = text.split(' ').filter(Boolean);
    const timings = wordTimings?.[index];
    if (Array.isArray(timings) && timings.length) {
      const chunkWords = 12;
      for (let offset = 0; offset < timings.length; offset += chunkWords) {
        const slice = timings.slice(offset, offset + chunkWords);
        const first = slice[0];
        const last = slice[slice.length - 1];
        const start = Math.max(0, Number.isFinite(first.start) ? first.start : 0);
        const end = Math.max(start + 0.2, Number.isFinite(last.end) ? last.end : start + 0.2);
        const chunkText = slice.map(word => word.text).join(' ').replace(/\s+/g, ' ').trim();
        if (chunkText) cues.push({ start, end, speaker: segment.spk, text: chunkText });
      }
      return;
    }
    const start = typeof resolvedStarts[index] === 'number' && Number.isFinite(resolvedStarts[index])
      ? resolvedStarts[index]
      : 0;
    const nextStart = resolvedStarts[index + 1];
    const estimatedEnd = start + Math.max(1.5, words.length * 0.34);
    let end = Number.isFinite(nextStart) && nextStart > start
      ? nextStart
      : safeDuration > start
        ? safeDuration
        : estimatedEnd;
    if (!(end > start)) end = start + Math.max(1.2, words.length * 0.3);
    if (safeDuration > 0) end = Math.min(end, safeDuration);
    if (end <= start) end = start + 0.5;
    cues.push({ start, end, speaker: segment.spk, text });
  });
  return cues;
}

function cueTimestamp(seconds: number, separator: ',' | '.') {
  const totalMs = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 1000));
  const hours = Math.floor(totalMs / 3600000);
  const minutes = Math.floor(totalMs / 60000) % 60;
  const secs = Math.floor(totalMs / 1000) % 60;
  const ms = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

const cueSafeText = (text: string) => text.replace(/-->/g, '→').replace(/\r?\n/g, ' ').trim();

export function formatSrt(
  episode: { segments: PodcastTurn[] },
  starts: number[],
  duration: number,
  wordTimings?: { text: string; start: number; end: number }[][],
) {
  const cues = transcriptCues(episode, starts, duration, wordTimings);
  return cues.map((cue, index) =>
    `${index + 1}\n${cueTimestamp(cue.start, ',')} --> ${cueTimestamp(cue.end, ',')}\nSpeaker ${cue.speaker}: ${cueSafeText(cue.text)}\n`
  ).join('\n');
}

export function formatVtt(
  episode: { segments: PodcastTurn[] },
  starts: number[],
  duration: number,
  wordTimings?: { text: string; start: number; end: number }[][],
) {
  const cues = transcriptCues(episode, starts, duration, wordTimings);
  return 'WEBVTT\n\n' + cues.map((cue, index) =>
    `${index + 1}\n${cueTimestamp(cue.start, '.')} --> ${cueTimestamp(cue.end, '.')}\n<v Speaker ${cue.speaker}>${cueSafeText(cue.text)}\n`
  ).join('\n');
}
