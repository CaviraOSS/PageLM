import { clean_podcast_turn } from './podcast_tags.ts';

export type PodcastTurn = { spk: 'A' | 'B'; md: string };
export type PodcastKeypoint = { turn: number; title: string; text: string };
export type PodcastBookmark = { turn: number; time: number; label: string };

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
