'use client';

import { Icon } from '../../_components/Icon';
import { STYLES as C } from './styles';
import type {
  ConfidenceCalibration,
  ConfidenceLevel,
  PerformanceAnalytics,
  SpeedAccuracyRow
} from './types';

const CONFIDENCE_LABEL: Record<ConfidenceLevel, string> = {
  low: 'Low confidence',
  medium: 'Medium confidence',
  high: 'High confidence'
};

export function formatSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const safe = Math.max(0, Math.round(seconds * 10) / 10);
  if (safe < 60) return `${Math.round(safe)}s`;
  const minutes = Math.floor(safe / 60);
  const rest = Math.round(safe % 60);
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}

function accuracyTone(accuracy: number): string {
  return accuracy >= 75 ? C.metricFillGood : accuracy >= 50 ? C.metricFillWarn : C.metricFillBad;
}

export function BreakdownRows({ rows, emptyLabel }: { rows: SpeedAccuracyRow[]; emptyLabel: string }) {
  if (!rows.length) return <p className={C.muted}>{emptyLabel}</p>;
  return (
    <div className={C.metricList}>
      {rows.map(row => (
        <div key={row.key} className={C.metricRow}>
          <div className={C.metricTop}>
            <span className={C.metricName}>{row.label}</span>
            <span className={C.metricMeta}>
              {Math.round(row.accuracy)}% · {row.earned}/{row.points} pts
              {row.avgSec !== null ? ` · ${formatSeconds(row.avgSec)}/q` : ''}
            </span>
          </div>
          <div
            className={C.metricTrack}
            role="img"
            aria-label={`${row.label}: ${Math.round(row.accuracy)}% accuracy across ${row.questions} question${row.questions === 1 ? '' : 's'}`}
          >
            <span
              className={`${C.metricFill} ${accuracyTone(row.accuracy)}`}
              style={{ width: `${Math.max(2, Math.min(100, row.accuracy))}%` }}
            />
          </div>
          <span className={C.muted}>
            {row.questions} question{row.questions === 1 ? '' : 's'} · {row.correct} correct
            {row.partial ? ` · ${row.partial} partial` : ''}
            {row.incorrect ? ` · ${row.incorrect} incorrect` : ''}
            {row.unanswered ? ` · ${row.unanswered} unanswered` : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

export function CalibrationPanel({ confidence }: { confidence: ConfidenceCalibration }) {
  if (!confidence.enabled || !confidence.buckets.length) {
    return (
      <p className={C.sub}>
        Confidence tracking was off for these questions. Turn on Confidence check during an exam to compare how sure you felt with whether you were right.
      </p>
    );
  }
  const gap = confidence.overconfidenceGap;
  const headline = gap === null
    ? ''
    : gap > 8
      ? `Overall, confidence ran ${Math.round(gap)} points ahead of accuracy — you may be overconfident on some topics.`
      : gap < -8
        ? `Overall, accuracy ran ${Math.round(Math.abs(gap))} points ahead of confidence — you may be underestimating yourself.`
        : 'Your confidence is well calibrated against your accuracy.';
  return (
    <div className={C.stack8}>
      <div className={C.statsGrid}>
        {confidence.buckets.map(bucket => (
          <div key={bucket.level} className={C.statBox}>
            <span className={C.statLabel}>{CONFIDENCE_LABEL[bucket.level]}</span>
            <span className={C.statValue}>{Math.round(bucket.accuracy)}% accurate</span>
            <span className={C.muted}>
              {bucket.questions} question{bucket.questions === 1 ? '' : 's'} · {bucket.correct} correct
              {bucket.avgSec !== null ? ` · ${formatSeconds(bucket.avgSec)} avg` : ''}
            </span>
          </div>
        ))}
      </div>
      <div className={C.calibrationSummary}>
        <span className={`${C.callout} ${confidence.highConfidenceMistakes > 0 ? C.calloutBad : C.calloutGood}`}>
          <Icon name={confidence.highConfidenceMistakes > 0 ? 'info' : 'check'} size={13} />
          High-confidence mistakes: {confidence.highConfidenceMistakes}
        </span>
        <span className={`${C.callout} ${confidence.lowConfidenceGuesses > 0 ? C.calloutWarn : ''}`}>
          <Icon name="focus" size={13} />
          Low-confidence guesses: {confidence.lowConfidenceGuesses}
        </span>
        {confidence.confidenceAverage !== null && confidence.trackedAccuracy !== null && (
          <span className={C.callout}>
            Confidence {Math.round(confidence.confidenceAverage)}% vs accuracy {Math.round(confidence.trackedAccuracy)}%
          </span>
        )}
      </div>
      {headline && <p className={C.muted}>{headline} High-confidence mistakes are answers marked High that were wrong or partial; low-confidence guesses are correct answers marked Low.</p>}
    </div>
  );
}

export function PerformancePanels({ analytics, compact = false }: { analytics: PerformanceAnalytics; compact?: boolean }) {
  return (
    <>
      <div className={C.analyticsGrid}>
        <section className={C.analyticsSection} aria-label="Speed and accuracy by topic">
          <p className={C.label}>Speed & accuracy by topic</p>
          <BreakdownRows rows={analytics.topics} emptyLabel="No topic data yet." />
        </section>
        <section className={C.analyticsSection} aria-label="Speed and accuracy by question type">
          <p className={C.label}>Speed & accuracy by question type</p>
          <BreakdownRows rows={analytics.types} emptyLabel="No question-type data yet." />
        </section>
      </div>
      <div className={C.divider} />
      <section className={C.analyticsSection} aria-label="Confidence calibration">
        <p className={C.label}>Confidence calibration</p>
        <CalibrationPanel confidence={analytics.confidence} />
      </section>
      {!compact && (
        <p className={C.muted}>
          Pace: {analytics.avgSecPerQuestion !== null ? `${formatSeconds(analytics.avgSecPerQuestion)} per question` : 'per-question timing not recorded'} · {analytics.questions} question{analytics.questions === 1 ? '' : 's'} analysed.
        </p>
      )}
    </>
  );
}
