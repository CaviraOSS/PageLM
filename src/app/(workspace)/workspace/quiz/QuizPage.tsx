'use client';
import type { CSSProperties, MouseEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { EmptyState, LoadingState, PracticeProgress } from '../../_components/PracticeState';
type Question = { question: string; options: string[]; correct: number; hint: string; explanation: string };
export type QuizModel = {
  topic: string; busy: boolean; error: string; items: Question[]; index: number;
  answers: Record<number,number>; checked: boolean; checkedItems: Record<number,boolean>; finished: boolean; hint: boolean; moved: string;
  back: () => void; setTopic: (topic:string)=>void; generate:()=>void; pick:(option:number)=>void; action:(action:string)=>void; again:()=>void;
};
function Action({label, icon, action, primary=false, disabled=false, onClick}: {label:string; icon:string; action:string; primary?:boolean; disabled?:boolean; onClick:()=>void}) {
  return <button type="button" className={'action '+(primary?'primary':'secondary')} data-action={action} disabled={disabled} onClick={event=>{event.stopPropagation();event.nativeEvent.stopImmediatePropagation();onClick();}}><Icon name={icon} size={17}/><span>{label}</span></button>;
}
export default function QuizPage({model}: {model:QuizModel}) {
  const item = model.items[model.index], right=(i:number)=>!!model.checkedItems[i] && model.answers[i]===model.items[i].correct-1;
  const score=model.items.filter((_,i)=>right(i)).length, pct=model.items.length?Math.round(score/model.items.length*100):0;
  const stop=(event:MouseEvent,fn:()=>void)=>{event.stopPropagation();event.nativeEvent.stopImmediatePropagation();fn();};
  return <div className="page-scroll"><div className="page"><button type="button" className="backlink" data-route="practice" onClick={event=>stop(event,model.back)}><Icon name="left" size={17}/> Studio</button><div className="practice-shell practice-quiz">
    <div className="page-head"><div><h1>{model.finished?'Session complete':'Practice quiz'}</h1><p>{item?model.topic:'Check your understanding'}</p></div></div>
    <form id="liveQuizForm" className="inline-form card-generator" onSubmit={event=>{event.preventDefault();event.stopPropagation();event.nativeEvent.stopImmediatePropagation();model.generate();}}><input name="topic" aria-label="Quiz topic" placeholder="What would you like to practise?" maxLength={4000} value={model.topic} required disabled={model.busy} onChange={event=>{event.stopPropagation();event.nativeEvent.stopImmediatePropagation();model.setTopic(event.target.value);}}/><button className="action primary" type="submit" disabled={model.busy}>{model.busy?'Generating…':'Generate quiz'}</button></form>
    {model.error && <p role="alert">{model.error}</p>}
    {!item ? (model.busy?<LoadingState label="Creating questions…" rows={5}/>:<EmptyState icon="quiz" title="No quiz yet" description="Name a topic above. You get multiple-choice questions with a hint and an explanation for each."/>) : model.finished ? <>
      <div className={'result-panel '+model.moved}><div className="result-ring" style={{'--score':pct} as CSSProperties} role="img" aria-label={pct+'% correct'}><span aria-hidden="true">{pct}%</span></div><div className="result-copy"><div className="result-number">{score}<span>/{model.items.length}</span></div><p>Correct answers</p></div><button className="action secondary" type="button" data-quiz-again="" onClick={event=>stop(event,model.again)}><Icon name="quiz" size={17}/><span>Try again</span></button></div>
      <h2 className="section-title">Review your answers</h2><div className="list quiz-review">{model.items.map((question,i)=><div className={'row '+(right(i)?'is-right':'is-wrong')} key={i}><span className="quiz-mark"><Icon name={right(i)?'check':'close'} size={15}/></span><span className="grow"><h3>{question.question}</h3><p className="quiz-answer">{!right(i)&&<>You chose: {model.checkedItems[i]?question.options[model.answers[i]]:'No answer'}<br/></>}Answer: {question.options[question.correct-1]}</p><p>{question.explanation}</p></span></div>)}</div>
    </> : <>
      <div className="quiz-counters"><span>Question {model.index+1} of {model.items.length}</span><span>{Object.keys(model.checkedItems).length} checked</span></div>
      <PracticeProgress completed={model.items.map((_,i)=>!!model.checkedItems[i])} label="Questions checked"/>
      <div className={'quiz-prompt texture-surface '+model.moved}><h2 className="quiz-question">{item.question}</h2></div>
      <div className={'option-list '+model.moved}>{item.options.map((option,i)=>{const mark=!model.checked?'':i===item.correct-1?'correct':model.answers[model.index]===i?'wrong':'';return <button type="button" key={i} className={'option '+(model.answers[model.index]===i?'selected ':'')+mark} data-pick={i} aria-pressed={model.answers[model.index]===i} disabled={model.checked} onClick={event=>stop(event,()=>model.pick(i))}><span className="letter">{mark?<Icon name={mark==='correct'?'check':'close'} size={15}/>:String.fromCharCode(65+i)}</span>{option}{mark&&<span className="sr-only">{mark==='correct'?'Correct answer':'Your answer, incorrect'}</span>}</button>;})}</div>
      {model.checked?<div className={'feedback '+(right(model.index)?'is-right':'is-wrong')} role="status"><b>{right(model.index)?'Correct':'Not quite'}</b>{item.explanation}</div>:model.hint?<div className="feedback" role="status"><b>Hint</b>{item.hint}</div>:null}
      <div className="bottom-actions"><Action label="Previous" icon="left" action="quiz-prev" disabled={model.index===0} onClick={()=>model.action('quiz-prev')}/>{!model.checked&&<Action label={model.hint?'Hide hint':'Hint'} icon="info" action="quiz-hint" onClick={()=>model.action('quiz-hint')}/>}
      {model.checked?<Action label={model.index===model.items.length-1?'See results':'Next question'} icon="right" action="quiz-next" primary onClick={()=>model.action('quiz-next')}/>:<Action label="Check answer" icon="check" action="quiz-check" primary disabled={model.answers[model.index]===undefined} onClick={()=>model.action('quiz-check')}/>}</div>
    </>}
  </div></div></div>;
}
