'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Badge, Btn, Card, ErrorNote, Field, InfoNote, ScopePicker, StudioShell, WarnNote, apiFetch, formatDate, jsonBody, useSearchParam, useStudioScope,
} from '../math-lab/studio-kit';
import { AiButton } from '@/components/pagelm/ai-button';
import { GenStatus } from '../_studio/gen-status';

type CodeTest = { name: string; args: unknown[]; expected: unknown; hidden?: boolean };
type CodeExercise = {
  id: string;
  title: string;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  language: 'javascript';
  prompt: string;
  functionName: string;
  starterCode: string;
  examples: { args: unknown[]; expected: unknown }[];
  tests: CodeTest[];
  complexity: { time: string; space: string; hint: string };
  tags: string[];
  walkthrough: string[];
  provenance: { generatedBy: string; notebookId: string | null; sourceIds: string[]; sourceRevisions: Record<string, number> };
  createdAt: number;
};
type TestResult = { name: string; passed: boolean; error?: string };
type CodeAttempt = { id: string; exerciseId: string; passed: number; total: number; code: string; results: TestResult[]; created: number };
type CatalogItem = { id: string; title: string; topic: string; difficulty: string; tags: string[] };

type RunOutcome = { results: TestResult[]; fatal: string };

const WORKER_SOURCE = `self.fetch=undefined;self.XMLHttpRequest=undefined;self.WebSocket=undefined;self.EventSource=undefined;self.importScripts=undefined;self.Worker=undefined;self.SharedWorker=undefined;self.indexedDB=undefined;self.caches=undefined;
self.onmessage=function(event){
  var payload=event.data||{};
  var code=String(payload.code||'');
  var fnName=String(payload.fnName||'');
  var tests=Array.isArray(payload.tests)?payload.tests:[];
  function post(msg){self.postMessage(Object.assign({source:'pagelm-code-lab'},msg));}
  function stable(v){
    if(v===null||typeof v!=='object')return JSON.stringify(v);
    if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
    var keys=Object.keys(v).sort();
    return '{'+keys.map(function(k){return JSON.stringify(k)+':'+stable(v[k]);}).join(',')+'}';
  }
  function equal(a,b){
    if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<=1e-9;
    if(a===b)return true;
    if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return false;
    if(Array.isArray(a)!==Array.isArray(b))return false;
    return stable(a)===stable(b);
  }
  function trunc(s,n){s=String(s==null?'':s);return s.length>n?s.slice(0,n)+'…':s;}
  var fn=null;
  try{
    var factory=new Function('"use strict";\\n'+code+'\\n; return typeof '+fnName+' === "function" ? '+fnName+' : null;');
    fn=factory();
  }catch(err){
    post({type:'result',results:tests.map(function(t){return {name:t.name,passed:false,error:trunc((err&&err.message)||String(err),200)};})});
    return;
  }
  if(typeof fn!=='function'){
    post({type:'result',results:tests.map(function(t){return {name:t.name,passed:false,error:'Define a function named '+fnName};})});
    return;
  }
  var results=[];
  for(var i=0;i<tests.length;i++){
    var test=tests[i];
    try{
      var args=JSON.parse(JSON.stringify(test.args==null?[]:test.args));
      var actual=fn.apply(null,args);
      var pass=equal(actual,test.expected);
      results.push(Object.assign({name:test.name,passed:pass},pass?{}:{error:'Expected '+trunc(stable(test.expected),120)+' but received '+trunc(stable(actual),120)}));
    }catch(err){
      results.push({name:test.name,passed:false,error:trunc((err&&err.message)||String(err),200)});
    }
  }
  post({type:'result',results:results});
};`;

const build_srcdoc = (payload: { code: string; fnName: string; tests: CodeTest[] }): string => {
  const data = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const worker = JSON.stringify(WORKER_SOURCE).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob: data:; connect-src 'none'; img-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"></head><body><script>
(function(){
  var payload=${data};
  function send(msg){try{parent.postMessage(Object.assign({source:'pagelm-code-lab'},msg),'*');}catch(e){}}
  function stable(v){
    if(v===null||typeof v!=='object')return JSON.stringify(v);
    if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
    var keys=Object.keys(v).sort();
    return '{'+keys.map(function(k){return JSON.stringify(k)+':'+stable(v[k]);}).join(',')+'}';
  }
  function equal(a,b){
    if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<=1e-9;
    if(a===b)return true;
    if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return false;
    if(Array.isArray(a)!==Array.isArray(b))return false;
    return stable(a)===stable(b);
  }
  function trunc(s,n){s=String(s==null?'':s);return s.length>n?s.slice(0,n)+'…':s;}
  function run_inline(){
    var results=[];
    var fn=null;
    try{
      var factory=new Function('"use strict";\\n'+payload.code+'\\n; return typeof '+payload.fnName+' === "function" ? '+payload.fnName+' : null;');
      fn=factory();
    }catch(err){
      send({type:'result',results:payload.tests.map(function(t){return {name:t.name,passed:false,error:trunc((err&&err.message)||String(err),200)};})});
      return;
    }
    if(typeof fn!=='function'){
      send({type:'result',results:payload.tests.map(function(t){return {name:t.name,passed:false,error:'Define a function named '+payload.fnName};})});
      return;
    }
    for(var i=0;i<payload.tests.length;i++){
      var test=payload.tests[i];
      try{
        var args=JSON.parse(JSON.stringify(test.args==null?[]:test.args));
        var actual=fn.apply(null,args);
        var pass=equal(actual,test.expected);
        results.push(Object.assign({name:test.name,passed:pass},pass?{}:{error:'Expected '+trunc(stable(test.expected),120)+' but received '+trunc(stable(actual),120)}));
      }catch(err){
        results.push({name:test.name,passed:false,error:trunc((err&&err.message)||String(err),200)});
      }
    }
    send({type:'result',results:results});
  }
  try{
    var source=${worker};
    var blobUrl=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    var worker=new Worker(blobUrl);
    var settled=false;
    worker.onmessage=function(event){settled=true;send(event.data||{type:'fatal',message:'empty sandbox response'});worker.terminate();try{URL.revokeObjectURL(blobUrl);}catch(e){}};
    worker.onerror=function(event){settled=true;send({type:'fatal',message:'Execution error: '+((event&&event.message)||'worker error')});worker.terminate();try{URL.revokeObjectURL(blobUrl);}catch(e){}};
    worker.postMessage(payload);
    setTimeout(function(){if(!settled){worker.terminate();send({type:'fatal',message:'Execution timed out after 2500 ms (possible infinite loop).'});}},2500);
  }catch(err){
    run_inline();
  }
})();
</script></body></html>`;
};

const VALID_FN = /^[A-Za-z_$][A-Za-z0-9_$]{0,48}$/;

export default function CodeLabPage() {
  const exerciseParam = useSearchParam('exercise');
  const scope = useStudioScope();
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [exercises, setExercises] = useState<CodeExercise[]>([]);
  const [attempts, setAttempts] = useState<CodeAttempt[]>([]);
  const [stats, setStats] = useState<{ exercises: number; solved: number; attempts: number; bestPassRate: number } | null>(null);
  const [sandboxNotice, setSandboxNotice] = useState('');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard' | ''>('');
  const [useAi, setUseAi] = useState(false);
  const [useAiWalkthrough, setUseAiWalkthrough] = useState(false);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [walkBusy, setWalkBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [active, setActive] = useState<CodeExercise | null>(null);
  const [code, setCode] = useState('');
  const [outcome, setOutcome] = useState<RunOutcome | null>(null);
  const [walkthrough, setWalkthrough] = useState<{ mode: string; lines: string[]; note?: string } | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [frameDoc, setFrameDoc] = useState('');
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const pendingRef = useRef<{ resolve: (outcome: RunOutcome) => void; timer: ReturnType<typeof setTimeout> } | null>(null);
  const paramLoaded = useRef(false);

  const load_overview = useCallback(async () => {
    try {
      const data = await apiFetch<{
        catalog: CatalogItem[]; exercises: CodeExercise[]; attempts: CodeAttempt[];
        stats: { exercises: number; solved: number; attempts: number; bestPassRate: number }; sandboxNotice: string;
      }>('/api/v1/studios/code-lab');
      setCatalog(data.catalog ?? []);
      setExercises(data.exercises ?? []);
      setAttempts(data.attempts ?? []);
      setStats(data.stats ?? null);
      setSandboxNotice(data.sandboxNotice ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Code Lab');
    }
  }, []);

  useEffect(() => { void load_overview(); }, [load_overview]);

  useEffect(() => {
    if (paramLoaded.current || !exerciseParam) return;
    paramLoaded.current = true;
    (async () => {
      try {
        const data = await apiFetch<{ exercise: CodeExercise }>(`/api/v1/studios/code-lab?exerciseId=${encodeURIComponent(exerciseParam)}`);
        setActive(data.exercise);
        setCode(data.exercise.starterCode);
        setOutcome(null);
        setWalkthrough(null);
        setShowHint(false);
      } catch { /* ignore stale param */ }
    })();
  }, [exerciseParam]);

  const select_exercise = (exercise: CodeExercise) => {
    setActive(exercise);
    setCode(exercise.starterCode);
    setOutcome(null);
    setWalkthrough(null);
    setShowHint(false);
    setError('');
    setNotice('');
  };

  const finish_run = useCallback((outcomeValue: RunOutcome) => {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    clearTimeout(pending.timer);
    setFrameDoc('');
    setRunning(false);
    pending.resolve(outcomeValue);
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current?.contentWindow;
      if (!frame || event.source !== frame) return;
      const data = event.data as { source?: string; type?: string; results?: TestResult[]; message?: string };
      if (!data || data.source !== 'pagelm-code-lab') return;
      if (data.type === 'result') finish_run({ results: Array.isArray(data.results) ? data.results : [], fatal: '' });
      else if (data.type === 'fatal') finish_run({ results: [], fatal: data.message || 'Sandbox error' });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [finish_run]);

  useEffect(() => () => {
    if (pendingRef.current) { clearTimeout(pendingRef.current.timer); pendingRef.current = null; }
  }, []);

  const create_exercise = async (override?: { templateId?: string; topic?: string }) => {
    setError(''); setNotice('');
    const selectedTopic = (override?.topic ?? topic).trim();
    if (!selectedTopic && !scope.notebookId) { setError('Enter a topic or select a notebook/source to pick an exercise.'); return; }
    setBusy(true);
    try {
      const data = await apiFetch<{ exercise: CodeExercise }>('/api/v1/studios/code-lab', jsonBody({
        action: 'create',
        topic: selectedTopic || undefined,
        difficulty: difficulty || undefined,
        notebookId: scope.notebookId || undefined,
        sourceIds: scope.sourceIds.length ? scope.sourceIds : undefined,
        useAi,
        templateId: override?.templateId,
      }));
      select_exercise(data.exercise);
      setNotice(`Exercise ready: ${data.exercise.title} (${data.exercise.provenance.generatedBy}).`);
      await load_overview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create exercise');
    } finally {
      setBusy(false);
    }
  };

  const execute = (exercise: CodeExercise, submittedCode: string): Promise<RunOutcome> => new Promise(resolve => {
    if (running) { resolve({ results: [], fatal: 'A run is already in progress.' }); return; }
    if (submittedCode.length > 20000) { resolve({ results: [], fatal: 'Code exceeds the 20,000 character sandbox limit.' }); return; }
    if (!VALID_FN.test(exercise.functionName)) { resolve({ results: [], fatal: 'Exercise has an invalid function name.' }); return; }
    setRunning(true);
    setOutcome(null);
    const doc = build_srcdoc({ code: submittedCode, fnName: exercise.functionName, tests: exercise.tests });
    const timer = setTimeout(() => {
      finish_run({ results: [], fatal: 'Execution timed out after 5 seconds in the isolated sandbox.' });
    }, 5200);
    pendingRef.current = { resolve, timer };
    setFrameDoc(doc);
  });

  const run_tests = async () => {
    if (!active) return;
    setError(''); setNotice('');
    const exercise = active;
    const outcomeValue = await execute(exercise, code);
    setOutcome(outcomeValue);
    if (outcomeValue.fatal && !outcomeValue.results.length) return;
    const passed = outcomeValue.results.filter(result => result.passed).length;
    try {
      await apiFetch('/api/v1/studios/code-lab', jsonBody({
        action: 'attempt',
        exerciseId: exercise.id,
        code,
        results: outcomeValue.results.map(result => ({ name: result.name.slice(0, 120), passed: result.passed, ...(result.error ? { error: result.error.slice(0, 280) } : {}) })),
        passed,
        total: outcomeValue.results.length,
      }));
      await load_overview();
    } catch { /* local results remain visible even if saving the attempt failed */ }
  };

  const load_walkthrough = async () => {
    if (!active) return;
    setError(''); setWalkBusy(true);
    try {
      const data = await apiFetch<{ mode: string; lines: string[]; note?: string }>('/api/v1/studios/code-lab', jsonBody({
        action: 'walkthrough',
        exerciseId: active.id,
        code,
        useAi: useAiWalkthrough,
      }));
      setWalkthrough(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build walkthrough');
    } finally {
      setWalkBusy(false);
    }
  };

  const active_attempts = active ? attempts.filter(attempt => attempt.exerciseId === active.id) : [];
  const passedCount = outcome?.results.filter(result => result.passed).length ?? 0;
  const totalCount = outcome?.results.length ?? 0;
  const solved = active ? active_attempts.some(attempt => attempt.total > 0 && attempt.passed === attempt.total) : false;

  return (
    <StudioShell
      kicker="New Studio Suite · STEM Labs"
      title="Code Lab"
      subtitle="Algorithm and CS exercises with test assertions, complexity hints and walkthroughs. Learner code runs only inside a sandboxed opaque-origin iframe + worker with a strict CSP, no network access and a hard timeout; the server never executes submitted code."
      accent="violet"
      actions={<Btn onClick={() => void load_overview()}>Refresh</Btn>}
    >
      <InfoNote>
        <span>{sandboxNotice || 'Sandboxed runner: sandbox="allow-scripts" without allow-same-origin, CSP default-src none, worker timeout 2.5s, outer timeout 5s, 20,000 character limit.'}</span>
      </InfoNote>

      <div className="ssl-grid ssl-grid-main" style={{ marginTop: 14 }}>
        <div className="ssl-col">
          <Card title="Create or pick an exercise" subtitle="Pick a curated algorithm exercise by topic, or ground it in your notebook sources. AI generation is optional and always falls back to the verified catalog.">
            <div className="ssl-col">
              <ScopePicker scope={scope} topicValue={topic} onTopicChange={setTopic} topicPlaceholder="e.g. arrays, hash map, dynamic programming, graphs" disabled={busy} />
              <div className="ssl-row" style={{ alignItems: 'flex-end' }}>
                <Field label="Difficulty">
                  <select className="ssl-select" value={difficulty} disabled={busy} onChange={event => setDifficulty(event.target.value as typeof difficulty)}>
                    <option value="">Any</option>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </Field>
                <label className="ssl-muted" style={{ display: 'flex', gap: 7, alignItems: 'center', cursor: 'pointer', paddingBottom: 9 }}>
                  <input type="checkbox" checked={useAi} disabled={busy} onChange={event => setUseAi(event.target.checked)} /> Try AI-generated exercise (falls back to catalog)
                </label>
                <AiButton variant="solid" loadingLabel={['Drafting prompt', 'Preparing tests']} doneLabel="Ready" disabled={busy} onClick={() => create_exercise()}>Build exercise</AiButton>
                {busy && <GenStatus label="Preparing exercise" />}
              </div>
              <div>
                <span className="ssl-label">Curated catalog</span>
                <div className="ssl-inline-list" style={{ marginTop: 7 }}>
                  {catalog.map(item => (
                    <button key={item.id} type="button" className="ssl-chip" disabled={busy} onClick={() => { setTopic(item.title); void create_exercise({ templateId: item.id, topic: item.title }); }}>
                      {item.title} <span style={{ opacity: .6 }}>{item.difficulty}</span>
                    </button>
                  ))}
                </div>
              </div>
              <ErrorNote message={error} />
              {notice && <p className="ssl-success" role="status">{notice}</p>}
            </div>
          </Card>

          <Card title="Saved exercises" subtitle={`${exercises.length} exercise${exercises.length === 1 ? '' : 's'} in your library${stats ? ` · ${stats.solved} solved · ${stats.attempts} attempts` : ''}`}>
            {exercises.length === 0 ? (
              <p className="ssl-muted">No saved exercises yet. Build one above; it will stay in your library with attempt history.</p>
            ) : (
              <ul className="ssl-list">
                {exercises.map(item => {
                  const itemAttempts = attempts.filter(attempt => attempt.exerciseId === item.id);
                  const best = itemAttempts.reduce((max, attempt) => Math.max(max, attempt.total ? attempt.passed / attempt.total : 0), 0);
                  return (
                    <li key={item.id} className="ssl-list-item" data-active={active?.id === item.id}>
                      <button type="button" className="ssl-click" style={{ background: 'transparent', border: 0, padding: 0 }} onClick={() => select_exercise(item)}>
                        <div className="ssl-row" style={{ gap: 7, marginBottom: 4 }}>
                          <strong style={{ fontSize: 13, color: '#f2f2f8' }}>{item.title}</strong>
                          <Badge tone={item.difficulty === 'easy' ? 'good' : item.difficulty === 'hard' ? 'bad' : 'warn'}>{item.difficulty}</Badge>
                          {best >= 1 && <Badge tone="good">solved</Badge>}
                          <Badge>{item.provenance.generatedBy}</Badge>
                        </div>
                        <span className="ssl-muted">{item.topic} · {formatDate(item.createdAt)} · best {Math.round(best * 100)}%</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="ssl-col">
          {!active ? (
            <Card title="Workspace">
              <div className="ssl-empty">
                <h3>Pick an exercise to start coding</h3>
                <p>Choose a curated exercise above or type a topic like &quot;sliding window&quot; or &quot;graphs&quot;. You&apos;ll get a prompt, starter function, test cases and a sandboxed runner.</p>
              </div>
            </Card>
          ) : (
            <>
              <Card
                title={active.title}
                subtitle={`${active.topic} · ${active.difficulty} · ${active.tests.length} tests · JavaScript`}
                actions={<>{solved && <Badge tone="good">solved</Badge>}<Badge tone="accent">{active.provenance.generatedBy}</Badge></>}
              >
                <div className="ssl-col">
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: '#dfe0ea' }}>{active.prompt}</p>
                  <div>
                    <span className="ssl-label">Function signature</span>
                    <pre className="ssl-pre" style={{ marginTop: 6 }}>{`function ${active.functionName}(...) { ... }`}</pre>
                  </div>
                  {active.examples.length > 0 && (
                    <div>
                      <span className="ssl-label">Examples</span>
                      <ul className="ssl-list" style={{ marginTop: 7 }}>
                        {active.examples.map((example, index) => (
                          <li key={index} className="ssl-list-item">
                            <div className="ssl-mono" style={{ fontSize: 11.5, color: '#b9c7ff' }}>{active.functionName}({example.args.map(arg => JSON.stringify(arg)).join(', ')})</div>
                            <div className="ssl-mono" style={{ fontSize: 11.5, color: '#93e6b8', marginTop: 3 }}>→ {JSON.stringify(example.expected)}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {active.provenance.sourceIds.length > 0 && (
                    <p className="ssl-hint">Provenance: {active.provenance.sourceIds.length} source{active.provenance.sourceIds.length === 1 ? '' : 's'} · notebook {active.provenance.notebookId ? active.provenance.notebookId.slice(0, 8) : 'not scoped'}</p>
                  )}
                </div>
              </Card>

              <Card title="Your solution" subtitle="Use plain JavaScript. No imports, DOM, network or Node APIs — the sandbox blocks them.">
                <div className="ssl-col">
                  <textarea className="ssl-textarea" style={{ minHeight: 230 }} spellCheck={false} aria-label="Code editor" value={code} disabled={running} onChange={event => setCode(event.target.value)} />
                  <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
                    <div className="ssl-row">
                      <Btn variant="primary" onClick={() => void run_tests()} disabled={running || !code.trim()}>{running ? 'Running in sandbox…' : 'Run tests'}</Btn>
                      <Btn onClick={() => { setCode(active.starterCode); setOutcome(null); setNotice(''); }} disabled={running}>Reset starter</Btn>
                      <Btn onClick={() => setShowHint(value => !value)}>{showHint ? 'Hide complexity hint' : 'Complexity hint'}</Btn>
                    </div>
                    <label className="ssl-muted" style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                      <input type="checkbox" checked={useAiWalkthrough} onChange={event => setUseAiWalkthrough(event.target.checked)} /> AI walkthrough
                    </label>
                  </div>
                  {showHint && (
                    <div className="ssl-info" style={{ flexDirection: 'column' }}>
                      <strong style={{ fontSize: 12 }}>Complexity · {active.complexity.time} time · {active.complexity.space} space</strong>
                      <span>{active.complexity.hint}</span>
                    </div>
                  )}
                  <ErrorNote message={outcome?.fatal ?? ''} />
                  {outcome && outcome.results.length > 0 && (
                    <div className="ssl-col">
                      <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
                        <span className="ssl-label">Test results</span>
                        <Badge tone={passedCount === totalCount ? 'good' : passedCount > 0 ? 'warn' : 'bad'}>{passedCount}/{totalCount} passed</Badge>
                      </div>
                      <div className="ssl-progress"><span style={{ width: `${totalCount ? Math.round((passedCount / totalCount) * 100) : 0}%` }} /></div>
                      <ul className="ssl-list">
                        {outcome.results.map((result, index) => (
                          <li key={index} className="ssl-list-item" style={{ borderColor: result.passed ? '#214a35' : '#54262f', background: result.passed ? '#08150e' : '#160b0d' }}>
                            <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
                              <span style={{ fontSize: 12.5, fontWeight: 600, color: result.passed ? '#a8edc5' : '#ffb4bc' }}>{result.passed ? '✓' : '✕'} {result.name}</span>
                              <Badge tone={result.passed ? 'good' : 'bad'}>{result.passed ? 'pass' : 'fail'}</Badge>
                            </div>
                            {result.error && <div className="ssl-mono" style={{ fontSize: 11.5, color: '#f3aeb7', marginTop: 5, overflowWrap: 'anywhere' }}>{result.error}</div>}
                          </li>
                        ))}
                      </ul>
                      {passedCount === totalCount && <p className="ssl-success" role="status">All tests pass. Try the walkthrough and check the complexity hint to deepen understanding.</p>}
                    </div>
                  )}
                </div>
              </Card>

              <Card
                title="Line-by-line walkthrough"
                subtitle="Deterministic outline by default; enable AI walkthrough for explanations of your exact code."
                actions={<Btn onClick={() => void load_walkthrough()} disabled={walkBusy}>{walkBusy ? 'Building…' : 'Explain my code'}</Btn>}
              >
                {!walkthrough ? (
                  <p className="ssl-muted">Run the tests first, then request a walkthrough. The server never executes your code — it only reads the text you submit.</p>
                ) : (
                  <div className="ssl-col">
                    <div className="ssl-row">
                      <Badge tone={walkthrough.mode === 'ai' ? 'accent' : 'default'}>{walkthrough.mode === 'ai' ? 'AI walkthrough' : 'deterministic outline'}</Badge>
                      {walkthrough.note && <span className="ssl-hint">{walkthrough.note}</span>}
                    </div>
                    <ol className="ssl-steps">
                      {walkthrough.lines.filter(line => line.trim()).map((line, index) => (
                        <li key={index} className="ssl-step"><p className="ssl-mono" style={{ overflowWrap: 'anywhere' }}>{line}</p></li>
                      ))}
                    </ol>
                  </div>
                )}
              </Card>

              {active_attempts.length > 0 && (
                <Card title="Attempt history" subtitle={`${active_attempts.length} saved attempt${active_attempts.length === 1 ? '' : 's'} for this exercise`}>
                  <ul className="ssl-list">
                    {active_attempts.slice(0, 8).map(attempt => (
                      <li key={attempt.id} className="ssl-list-item">
                        <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
                          <span style={{ fontSize: 12.5, color: '#e6e6ef' }}>{attempt.passed}/{attempt.total} tests passed</span>
                          <Badge tone={attempt.total > 0 && attempt.passed === attempt.total ? 'good' : 'warn'}>{formatDate(attempt.created)}</Badge>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>
      </div>

      {frameDoc && (
        <iframe
          ref={frameRef}
          title="Code Lab sandbox"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={frameDoc}
          style={{ display: 'none' }}
        />
      )}
      {running && <p className="ssl-muted" role="status">Running your code inside the isolated sandbox…</p>}
      {!sandboxNotice && <WarnNote message="Sandbox policy text was not returned by the server." />}
    </StudioShell>
  );
}
