import type { ReactNode } from 'react';
import { Icon } from '../../_components/Icon';
import './study-tool.css';

export function StudyTool({ title, back, backLabel = 'Studio', actions, className = '', children }: {
  title: string;
  back: () => void;
  backLabel?: string;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`study-tool pagelm-ui ${className}`}>
      <header className="study-tool__bar">
        <div>
          <button type="button" className="study-tool__back" onClick={back}><Icon name="left" size={14} /> {backLabel}</button>
          <h1>{title}</h1>
        </div>
        {actions && <div className="study-tool__actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function StudyEmpty({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <div className="study-empty">
      <span className="study-empty__icon" aria-hidden="true"><Icon name={icon} size={22} /></span>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}

export function StudyProgress({ count, label, states }: {
  count: number;
  label: string;
  states: Array<'done' | 'active' | 'waiting'>;
}) {
  return (
    <div className="study-progress">
      <div className="study-progress__steps" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuenow={count} aria-valuemax={states.length}>
        {states.map((state, index) => <span key={index} data-step={state} aria-hidden="true" />)}
      </div>
    </div>
  );
}
