import { Icon } from './Icon';
export function EmptyState({icon, title, description}: {icon: string; title: string; description: string}) {
  return <div className="practice-empty"><Icon name={icon} size={22}/><div><strong>{title}</strong><p>{description}</p></div></div>;
}
export function LoadingState({label, rows = 3}: {label: string; rows?: number}) {
  return <div className="practice-loading"><p role="status">{label}</p>{Array.from({length:rows}, (_,i)=><i key={i} aria-hidden="true"/>)}</div>;
}
export function PracticeProgress({completed,label}: {completed:boolean[]; label:string}) {
  return <div className="led-progress" role="progressbar" aria-label={label} aria-valuenow={completed.filter(Boolean).length} aria-valuemin={0} aria-valuemax={completed.length}>{completed.map((done,i)=><i key={i} className={done?'lit':''} aria-hidden="true"/>)}</div>;
}
