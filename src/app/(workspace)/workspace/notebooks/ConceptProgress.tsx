import { Icon } from '../../_components/Icon';
import { formatShortDate, type ConceptProgressEntry, type NotebookProgressResponse } from '../../_components/workspace-api';

const bandLabels: Record<ConceptProgressEntry['evidenceBand'], string> = {
  sparse: 'Sparse evidence',
  moderate: 'Moderate evidence',
  stronger: 'Stronger evidence',
};

const bandDescriptions: Record<ConceptProgressEntry['evidenceBand'], string> = {
  sparse: 'Fewer than 3 distinct questions',
  moderate: '3–4 distinct questions',
  stronger: '5 or more distinct questions',
};

const verdictLabels: Record<ConceptProgressEntry['items'][number]['latestVerdict'], string> = {
  correct: 'Correct',
  partial: 'Partial',
  incorrect: 'Missed',
  unanswered: 'Unanswered',
};

const typeLabels: Record<string, string> = {
  mcq: 'Multiple choice',
  short: 'Short answer',
  free: 'Free response',
};

export default function ConceptProgress({
  concepts,
  summary,
  onOpenExam,
}: {
  concepts: ConceptProgressEntry[];
  summary: NotebookProgressResponse['conceptSummary'];
  onOpenExam?: () => void;
}) {
  return (
    <div className="nb-progress-block nb-concepts" data-nb-concepts="">
      <div className="nb-concepts-head">
        <h4>Concept progress</h4>
        <span className="artifact-muted">From scored ExamLab attempts in this notebook</span>
      </div>

      {concepts.length === 0 ? (
        <div className="nb-concept-empty" data-nb-concepts-empty="">
          <strong>No concept evidence in this notebook yet</strong>
          <p>Submit a scored ExamLab exam while this notebook is active and its concepts will appear here with distinct questions, latest accuracy and recency.</p>
          <p className="artifact-muted">Retaking a question updates that question's latest result instead of adding new evidence.</p>
          {onOpenExam && (
            <button className="sp-btn sp-btn-primary" type="button" onClick={onOpenExam}>
              <Icon name="practice" size={14} /> Open ExamLab
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="nb-concepts-note">
            Each distinct question counts once using its latest result; retakes never inflate evidence.
            <span>Sparse: fewer than 3 distinct questions · Moderate: 3–4 · Stronger: 5 or more</span>
          </p>
          <ul className="nb-concept-list">
            {concepts.map(entry => {
              const percent = Math.round(Math.max(0, Math.min(1, entry.accuracy)) * 100);
              return (
                <li key={entry.concept} className="nb-concept-card" data-concept-progress={entry.concept} data-evidence-band={entry.evidenceBand}>
                  <div className="nb-concept-top">
                    <div className="nb-concept-title">
                      <strong>{entry.concept}</strong>
                      <span className={`nb-evidence-band nb-evidence-band-${entry.evidenceBand}`} title={bandDescriptions[entry.evidenceBand]}>
                        {bandLabels[entry.evidenceBand]}
                      </span>
                    </div>
                    <span className="nb-concept-accuracy">{percent}%</span>
                  </div>
                  <div className="nb-mastery-bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
                  <p className="nb-concept-caption">Latest accuracy across {entry.distinctItems} distinct question{entry.distinctItems === 1 ? '' : 's'}</p>
                  <dl className="nb-concept-stats">
                    <div><dt>Distinct questions</dt><dd>{entry.distinctItems}</dd></div>
                    <div><dt>Attempts</dt><dd>{entry.attempts}</dd></div>
                    <div><dt>Latest results</dt><dd>{entry.correctItems} correct · {entry.partialItems} partial · {entry.missedItems} missed · {entry.unansweredItems} unanswered</dd></div>
                    <div><dt>Last practised</dt><dd>{formatShortDate(entry.lastSeenAt)}</dd></div>
                  </dl>
                  {entry.repeatedItems > 0 && (
                    <p className="nb-concept-repeat">
                      {entry.repeatedItems} question{entry.repeatedItems === 1 ? '' : 's'} retaken; the latest result replaced the earlier one.
                    </p>
                  )}
                  <details className="nb-concept-items">
                    <summary>View {entry.items.length} question{entry.items.length === 1 ? '' : 's'}</summary>
                    <ul>
                      {entry.items.map(item => (
                        <li key={item.key} data-concept-item={item.key}>
                          <p className="nb-concept-question">{item.question}</p>
                          <div className="nb-concept-item-meta">
                            <span className={`nb-verdict nb-verdict-${item.latestVerdict}`}>{verdictLabels[item.latestVerdict]}</span>
                            <span>{typeLabels[item.type] ?? item.type}</span>
                            <span>
                              {item.latestPoints > 0 ? `${item.latestEarned}/${item.latestPoints} points · ` : ''}
                              Seen {item.exposures}× across {item.attempts} attempt{item.attempts === 1 ? '' : 's'}
                            </span>
                            <span>Last {formatShortDate(item.lastSeenAt)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
          {summary.truncated && (
            <p className="artifact-muted">Showing the latest {summary.attempts} attempts (limit {summary.attemptLimit}) for this notebook.</p>
          )}
        </>
      )}
    </div>
  );
}
