'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
  home:'<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3Z"/>',
  folder:'<path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  studio:'<rect x="4" y="4" width="6" height="6" rx="1.3"/><rect x="14" y="4" width="6" height="6" rx="1.3"/><rect x="4" y="14" width="6" height="6" rx="1.3"/><rect x="14" y="14" width="6" height="6" rx="1.3"/>',
  learn:'<path d="M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 3-2Z"/><path d="M7 10h10M7 13h6"/>',
  library:'<path d="M4 4h6v16H4zM10 6h5v14h-5m5-15 4-1 4 15-4 1Z"/>',
  practice:'<rect x="4" y="3" width="12" height="16" rx="3"/><path d="M16 6h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2M7 10l2 2 4-5"/>',
  history:'<path d="M3 11a9 9 0 1 1 3 7M3 5v6h6m3-4v5l3 2"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="#141414"/><circle cx="15" cy="17" r="2.5" fill="#141414"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  up:'<path d="M12 19V5m-6 6 6-6 6 6"/>',
  right:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  left:'<path d="M20 12H4m6-6-6 6 6 6"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  file:'<path d="M6 3h8l4 4v14H6Z M14 3v5h4M9 12h6m-6 4h6"/>',
  card:'<rect x="6" y="6" width="14" height="15" rx="3"/><path d="M16 3H5a2 2 0 0 0-2 2v12m7-4h6"/>',
  quiz:'<path d="m4 6 2 2 3-4m-5 9 2 2 3-4m3-4h8m-8 7h8m-8 6h8"/>',
  notes:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  audio:'<path d="M4 14v-4m4 8V6m4 15V3m4 15V6m4 8v-4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  map:'<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4m-6 4v-4h12v4"/>',
  mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6"/>',
  play:'<path d="m7 4 14 8-14 8Z"/>',
  pause:'<path d="M8 5v14m8-14v14"/>',
  trash:'<path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  edit:'<path d="m4 16 12-12 4 4L8 20H4Zm9-9 4 4"/>'
};
const icon=(n,size=20)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]||icons.file}</svg>`;
// Neutral, original line-art open-book glyph.
const mark=(size=29)=>`<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 26V8C12 5 7 4 3 6v17c4-2 9-1 13 3Zm0 0V8c4-3 9-4 13-2v17c-4-2-9-1-13 3Z"/><path d="M7 11c2-.2 4 .3 6 1M19 12c2-.7 4-1.2 6-1"/></svg>`;
const nav=[['learn','Learn','learn'],['library','Library','library'],['practice','Practice','practice'],['history','History','history']];
const tools=[
 ['notes','SmartNotes','notes','Summarise and edit your notes'],
 ['report','Report','file','Build a briefing, guide or FAQ'],
 ['video','Video overview','play','Turn a topic into a narrated slide deck'],
 ['learning','Learning profile','learn','Personalise study with LongMemory'],
 ['mindmap','Mind map','map','Connect key concepts'],
 ['exam','ExamLab','clock','Timed practice with review'],
 ['planner','Homework planner','quiz','Organise assignments'],
 ['podcast','Podcast','audio','Listen to a sample lesson'],
 ['debate','Debate','learn','Compare explanations and arguments'],
 ['companion','Study companion','card','Plan a focused study session'],
 ['transcript','Voice transcribe','mic','Review a sample lecture transcript'],
 ['models','AI models','settings','Fetch provider models or add your own']
];
const deck=[
 ['Why do atoms form chemical bonds?','Bond formation can lower the total energy of the system, creating a more stable arrangement.'],
 ['What is a covalent bond?','Atoms share one or more pairs of electrons.'],
 ['What is an ionic bond?','Electrostatic attraction between oppositely charged ions.'],
 ['What is electronegativity?','The tendency of an atom to attract shared electrons.'],
 ['What shape is methane (CH₄)?','Tetrahedral, with bond angles of approximately 109.5°.'],
 ['Why is NH₃ pyramidal?','Three bonding pairs and one lone pair cause a trigonal pyramidal shape.'],
 ['What is a coordinate bond?','A covalent bond in which both shared electrons are initially supplied by one atom.'],
 ['Why does molten NaCl conduct electricity?','Its ions can move and carry an electric charge.']
];
const bank=[
 {q:'Which bond forms when two atoms share electrons?',o:['Ionic bonding','Covalent bonding','Metallic bonding','Hydrogen bonding'],a:1,why:'A covalent bond forms when two atoms share one or more pairs of electrons.',hint:'Think about the electron pair shared between two hydrogen atoms.'},
 {q:'What is the molecular geometry of methane (CH₄)?',o:['Linear','Trigonal planar','Tetrahedral','Square planar'],a:2,why:'Four bonding pairs around carbon arrange tetrahedrally to minimise repulsion.',hint:'Carbon has four bonding regions and no lone pairs in methane.'},
 {q:'Which property describes attraction for shared electrons?',o:['Electronegativity','Ionisation energy','Atomic radius','Mass number'],a:0,why:'Electronegativity measures attraction for electrons shared in a chemical bond.',hint:'It is a property related to bond polarity.'},
 {q:'Why does molten sodium chloride conduct electricity?',o:['It has free protons','Its ions become mobile','It changes into a metal','The salt molecules become neutral'],a:1,why:'Mobile positive and negative ions carry charge in molten salt.',hint:'Consider what happens to charged particles when the solid lattice melts.'},
 {q:'Which molecule has a polar bond?',o:['H₂','Cl₂','N₂','HCl'],a:3,why:'Chlorine is more electronegative than hydrogen, so the electrons are shared unequally.',hint:'A bond between identical atoms is nonpolar.'}
];
const notesText='Chemical bonding\n\nIonic: electrons transfer; oppositely charged ions attract. Example: NaCl.\n\nCovalent: atoms share electron pairs. Example: H₂.\n\nMetallic: positive ions are surrounded by delocalised electrons.\n\nMolecular geometry: electron pairs arrange to minimise repulsion. CH₄ is tetrahedral; NH₃ is trigonal pyramidal.\n\nKey distinction: polar bonds share electrons unequally. A molecule can contain polar bonds without being polar overall.';
const chapters=[
 'Atoms form bonds when doing so lowers the total energy of the system. Chemical bonding helps explain the properties of substances.',
 'Ionic bonds involve electrostatic attraction between oppositely charged ions. Covalent bonds involve shared pairs of electrons. Metallic bonding involves delocalised electrons.',
 'Molecular geometry depends on how electron pairs arrange around a central atom. Methane is tetrahedral, while ammonia has a trigonal pyramidal shape.',
 'To revise, explain each bond in your own words, compare an example, and test yourself without looking at your notes.'
];
const defaultSessions=[
 {id:'bonding',title:'Chemical bonding',when:'Today',messages:[{who:'user',text:'Can you explain the difference between ionic and covalent bonds?'},{who:'assistant',kind:'bonding'}]},
 {id:'motion',title:'Laws of motion',when:'Yesterday',messages:[{who:'user',text:'What are Newton’s three laws of motion?'},{who:'assistant',kind:'motion'}]},
 {id:'organic',title:'Organic chemistry',when:'Yesterday',messages:[{who:'user',text:'What makes carbon able to form so many compounds?'},{who:'assistant',kind:'organic'}]}
];
const defaultSources=[{id:'chem',name:'Chemical bonding.pdf',size:'Sample · PDF'},{id:'motion-src',name:'Motion formulas.docx',size:'Sample · Document'},{id:'org-src',name:'Organic chemistry.md',size:'Sample · Markdown'}];
const copy=v=>JSON.parse(JSON.stringify(v));
function stored(key,fallback){try{const v=JSON.parse(localStorage.getItem('pagelm-access-'+key)||'null');return v??copy(fallback)}catch{return copy(fallback)}}
let prefs={layout:'workspace',material:'dither',intensity:80,color:'blue',motion:true,focus:false,...stored('prefs',{})};
// Material one is always the initial selection. Other preferences persist.
prefs.material='dither';
if(!prefs.workspaceLayoutSeen){prefs.layout='workspace';prefs.workspaceLayoutSeen=true}
if(!['workspace','library','dock','islands'].includes(prefs.layout))prefs.layout='workspace';
if(!['auto','full','lite'].includes(prefs.performance))prefs.performance='auto';
let state={
 route:'learn',sessions:stored('sessions',defaultSessions),sources:stored('sources',defaultSources),
 active:'draft',draft:'',attachments:[],mode:'Chat',length:'Medium',contextTab:'sources',
 contextOpen:false,sidebarOpen:false,railCompact:false, notes:stored('notes',notesText),
 tasks:stored('tasks',[{text:'Revise bond types',done:false},{text:'Finish chemistry flashcards',done:false},{text:'Attempt the bonding quiz',done:false}]),
 quiz:stored('quiz',{index:0,answers:{},checked:false,finished:false,hint:false}),exam:stored('exam',{index:0,answers:{},marked:{},finished:false,end:0}),
 card:stored('card',0),revealed:false,ratings:stored('ratings',{}),map:0,chapter:0,playing:false,
 debate:'',companion:'',dialog:null
};
if(!Array.isArray(state.sessions)||!state.sessions.length)state.sessions=copy(defaultSessions);
if(!Array.isArray(state.sources))state.sources=copy(defaultSources);
state.sessions=state.sessions.filter(x=>Array.isArray(x.messages)&&x.messages.length).map(x=>x.id==='draft'?{...x,id:'saved-'+Date.now()+'-'+Math.random().toString(36).slice(2)}:x);
state.sessions.unshift({id:'draft',title:'New chat',when:'Now',messages:[]});
const active=()=>state.sessions.find(x=>x.id===state.active)||state.sessions[0];
// Preserve unsent work when moving between a conversation and Home.
const drafts=new Map();
function stashDraft(){drafts.set(state.active,{draft:state.draft,attachments:[...state.attachments]})}
function activateSession(sessionId){stashDraft();state.active=sessionId;const saved=drafts.get(sessionId);state.draft=saved?.draft||'';state.attachments=[...(saved?.attachments||[])];state.contextOpen=false}

function save(){try{for(const k of ['sessions','sources','notes','tasks','ratings','quiz','exam','card'])localStorage.setItem('pagelm-access-'+k,JSON.stringify(state[k]));localStorage.setItem('pagelm-access-prefs',JSON.stringify(prefs));}catch{}}
const id=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);
const button=(label,action,ico='',cls='',extra='')=>`<button class="action ${cls}" data-action="${action}" ${extra}>${ico?icon(ico,17):''}<span>${esc(label)}</span></button>`;
const routeButton=(label,route,ico='',cls='')=>`<button class="action ${cls}" data-route="${route}">${ico?icon(ico,17):''}<span>${esc(label)}</span></button>`;
const ib=(action,ico,label,cls='')=>`<button class="icon-button ${cls}" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}">${icon(ico)}</button>`;
const head=(title,desc='',action='')=>`<div class="page-head"><div><h1>${esc(title)}</h1>${desc?`<p>${esc(desc)}</p>`:''}</div>${action}</div>`;
const back=()=>`<button class="backlink" data-route="practice">${icon('left',17)} ${prefs.layout==='workspace'?'Studio':'Practice'}</button>`;
const page=content=>`<div class="page-scroll"><div class="page">${content}</div></div>`;
const searchField=(target,placeholder)=>`<label class="search-field">${icon('search',18)}<input type="search" id="${target}" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}"></label>`;
function currentTab(){return ['learn','library','history','practice','cards','quiz','notes'].includes(state.route)?state.route:'practice'}
const routeLabels={learn:'Chat',library:'Library',practice:'All study tools',history:'History',cards:'Flashcards',quiz:'Practice quiz',notes:'SmartNotes',report:'Report',video:'Video overview',learning:'Learning profile',exam:'ExamLab',planner:'Homework planner',podcast:'Podcast',mindmap:'Mind map',debate:'Debate',companion:'Study companion',transcript:'Voice transcribe',models:'AI models'};
const layouts=[['workspace','Workspace','Floating sidebar, recent study and bottom composer'],['library','Library','Full sidebar and recent chats'],['dock','Dock','Bottom app navigation'],['islands','Islands','Separate floating navigation groups']];
const layoutName=()=>layouts.find(x=>x[0]===prefs.layout)?.[1]||'Workspace';
const isDrawer=()=>innerWidth<=740||!['library','workspace'].includes(prefs.layout);
const navDestinations=[['learn','Chat','learn'],['library','Library','library'],['cards','Cards','card'],['quiz','Quiz','quiz'],['notes','Notes','notes'],['practice','Tools','practice'],['history','History','history']];
const floatingNav=([r,l,k],extra='')=>`<button class="float-item ${currentTab()===r?'active':''} ${extra}" data-route="${r}" title="${routeLabels[r]||l}" aria-label="${routeLabels[r]||l}" ${currentTab()===r?'aria-current="page"':''}>${icon(k,21)}<span>${l}</span></button>`;
const floatingAction=(a,l,k,extra='')=>`<button class="float-item ${extra}" data-action="${a}" title="${l}" aria-label="${l}">${icon(k,20)}<span>${l}</span></button>`;
function renderFloating(){
 $('studyDock').innerHTML=`<div class="dock-inner">${navDestinations.map(n=>floatingNav(n,['notes','practice'].includes(n[0])?'dock-extra':'')).join('')}<i class="dock-divider" aria-hidden="true"></i>${floatingAction('sidebar-toggle','Chats','panel','dock-open')}</div>`;
 $('islandStack').innerHTML=`<div class="island-group island-start"><button class="island-mark" data-action="new" title="New chat" aria-label="New chat">${mark(28)}</button>${floatingAction('new','New','plus')}</div><div class="island-group island-main">${navDestinations.filter(n=>n[0]!=='history').map(n=>floatingNav(n)).join('')}</div><div class="island-group island-utility">${floatingNav(navDestinations[6])}${floatingAction('search','Search','search')}${floatingAction('sidebar-toggle','Chats','panel')}</div>`;
 $('islandMobile').innerHTML=`<div class="island-group island-phone-main">${navDestinations.slice(0,4).map(n=>floatingNav(n)).join('')}</div><div class="island-group island-phone-utility">${floatingNav(navDestinations[6])}${floatingNav(navDestinations[5])}</div>`;
}
function layoutChoices(){return `<div class="layout-choices">${layouts.map(([n,title,desc])=>`<button class="layout-choice ${prefs.layout===n?'active':''}" data-layout="${n}" aria-pressed="${prefs.layout===n}"><span class="layout-preview layout-preview-${n}" aria-hidden="true"><i></i><b></b><em></em><u></u></span><span class="layout-title">${title}${prefs.layout===n?icon('check',14):''}</span><small>${desc}</small></button>`).join('')}</div>`}
function selectLayout(name){
 if(!layouts.some(x=>x[0]===name))return;
 prefs.layout=name;state.railCompact=false;state.sidebarOpen=false;save();
 if(state.dialog==='layout')closeDialog(false);
 render({keep:true});
 if(state.dialog==='settings')for(const el of $('dialog').querySelectorAll('[data-layout]')){const selected=el.dataset.layout===name;el.classList.toggle('active',selected);el.setAttribute('aria-pressed',String(selected));const title=el.querySelector('.layout-title');if(title)title.innerHTML=layouts.find(x=>x[0]===el.dataset.layout)[1]+(selected?icon('check',14):'')}
 else $('workspaceBar').querySelector('.layout-trigger')?.focus({preventScroll:true});
}
function renderWorkspaceNav(){
 const onHome=state.route==='learn'&&!active().messages.length;
 const sessionPage=state.route==='history'||(state.route==='learn'&&!onHome);
 const sideButton=(label,k,attr,selected)=>`<button class="rail-item workspace-item ${selected?'selected':''}" ${attr} title="${esc(label)}" aria-label="${esc(label)}" ${selected?'aria-current="page"':''}>${icon(k,19)}<span>${esc(label)}</span></button>`;
 $('rail').innerHTML=`<div class="rail-brand"><button class="brand" data-action="home" aria-label="PageLM home">${mark(29)}<span>PageLM</span></button><button class="icon-button rail-collapse" data-action="sidebar-toggle" aria-label="Toggle navigation" title="Toggle navigation">${icon('panel',18)}</button></div>
 <div class="rail-label">Workspace</div><div class="rail-links workspace-main-links">
 ${sideButton('Home','home','data-action="home"',onHome)}
 ${sideButton('Sessions','history','data-route="history"',sessionPage)}
 ${sideButton('Sources','folder','data-route="library"',state.route==='library')}
 ${sideButton('Studio','studio','data-route="practice"',!['learn','history','library'].includes(state.route))}
 </div><div class="rail-primary workspace-new"><button class="new-chat" data-action="new" title="New chat"><span class="new-chat-icon">${icon('plus',18)}</span><span>New chat</span></button></div>
 <div class="rail-label history-label">Recent sessions <button data-route="history" aria-label="All sessions" title="All sessions">${icon('right',15)}</button></div>
 <div class="rail-history">${state.sessions.filter(x=>x.messages.length).slice(0,7).map(x=>`<button class="rail-item history-item ${state.route==='learn'&&state.active===x.id?'selected':''}" data-session="${esc(x.id)}" title="${esc(x.title)}">${icon('history',16)}<span>${esc(x.title)}</span></button>`).join('')||'<p class="rail-empty">No recent sessions</p>'}</div>
 <div class="rail-bottom"><button class="rail-item" data-action="settings" title="Settings" aria-label="Settings">${icon('settings',19)}<span>Settings</span></button><button class="rail-item nav-layout-action" data-action="layout" title="Navigation layout">${icon('panel',19)}<span>Layout</span><small>${layoutName()}</small></button></div>`;
 $('workspaceBar').innerHTML=`<div class="bar-left"><button class="icon-button workspace-toggle mobile-menu" data-action="sidebar-toggle" title="Toggle navigation" aria-label="Toggle navigation">${icon('panel',20)}</button><span class="bar-title">${esc(onHome?'Home':state.route==='learn'?active().title:state.route==='history'?'Sessions':state.route==='library'?'Sources':state.route==='practice'?'Studio':routeLabels[state.route]||'Study')}</span></div><div class="bar-right">
 <button class="layout-trigger" data-action="layout" title="Change navigation layout" aria-label="Navigation layout: ${layoutName()}">${icon('panel',16)}<span>${layoutName()}</span>${icon('down',13)}</button>
 ${state.route==='learn'&&!onHome?`<button class="bar-source ${state.contextOpen?'active':''}" data-action="context-toggle" aria-label="Show session sources" aria-expanded="${state.contextOpen}">${icon('library',19)}<span>Sources</span><small>${state.sources.length}</small></button>`:''}
 <button class="workspace-search" data-action="search" title="Search anything (Ctrl K)" aria-label="Search anything">${icon('search',18)}<span>Search anything</span><kbd>Ctrl K</kbd></button>
 ${!onHome?`<button class="icon-button workspace-new-top" data-action="new" title="New chat" aria-label="New chat">${icon('plus',19)}</button>`:''}
 </div>`;
 const mobileWorkspace=[['Home','home','data-action="home"',onHome],['Sessions','history','data-route="history"',sessionPage],['Sources','folder','data-route="library"',state.route==='library'],['Studio','studio','data-route="practice"',!['learn','history','library'].includes(state.route)]];
 $('mobileNav').innerHTML=mobileWorkspace.map(([label,k,attr,selected])=>`<button class="navitem ${selected?'active':''}" ${attr} ${selected?'aria-current="page"':''}>${icon(k)}<span>${label}</span></button>`).join('');
}
function renderNav(){
 const navItems=[['library','Library','library'],['cards','Flashcards','card'],['quiz','Practice quiz','quiz'],['notes','SmartNotes','notes'],['practice','All study tools','practice']];
 const navButton=([r,l,k])=>`<button class="rail-item ${currentTab()===r?'selected':''}" data-route="${r}" aria-label="${l}" title="${l}" ${currentTab()===r?'aria-current="page"':''}>${icon(k,19)}<span>${l}</span></button>`;
 $('rail').innerHTML=`<div class="rail-brand texture-surface"><button class="brand" data-action="new" aria-label="PageLM new chat">${mark(30)}<span>PageLM</span></button><button class="icon-button rail-collapse" data-action="sidebar-toggle" aria-label="Toggle navigation" title="Toggle navigation">${icon('panel',18)}</button></div>
 <div class="rail-primary"><button class="new-chat" data-action="new" title="New chat"><span class="new-chat-icon">${icon('plus',18)}</span><span>New chat</span></button>${navButton(['learn','Chat','learn'])}<button class="rail-item" data-action="search" title="Search (Ctrl K)">${icon('search',19)}<span>Search</span><kbd>Ctrl K</kbd></button></div>
 <div class="rail-label">Study</div><div class="rail-links">${navItems.map(navButton).join('')}</div>
 <div class="rail-label history-label">Recent chats <button data-route="history" aria-label="View all chat history" title="View all chat history">${icon('right',15)}</button></div>
 <div class="rail-history">${state.sessions.filter(x=>x.messages.length).slice(0,7).map(x=>`<button class="rail-item history-item ${state.route==='learn'&&state.active===x.id?'selected':''}" data-session="${esc(x.id)}" title="${esc(x.title)}" ${state.route==='learn'&&state.active===x.id?'aria-current="true"':''}>${icon('learn',15)}<span>${esc(x.title)}</span></button>`).join('')||'<p class="rail-empty">No recent chats</p>'}</div>
 <div class="rail-bottom">${navButton(['history','History','history'])}<button class="rail-item" data-action="settings" title="Settings">${icon('settings',19)}<span>Settings</span></button><button class="rail-item nav-layout-action" data-action="layout" title="Navigation layout">${icon('panel',19)}<span>Layout</span><small>${layoutName()}</small></button></div>`;
 const mobileItems=[['learn','Chat','learn'],['library','Library','library'],['cards','Cards','card'],['quiz','Quiz','quiz'],['history','History','history']];
 $('mobileNav').innerHTML=mobileItems.map(([r,l,k])=>`<button class="navitem ${currentTab()===r?'active':''}" data-route="${r}" ${currentTab()===r?'aria-current="page"':''}>${icon(k)}<span>${l}</span></button>`).join('');
 $('workspaceBar').innerHTML=`<div class="bar-left"><button class="icon-button mobile-menu" data-action="sidebar-toggle" title="Menu" aria-label="Open navigation">${icon('panel',21)}</button><button class="icon-button desktop-expand" data-action="sidebar-toggle" title="Expand navigation" aria-label="Expand navigation">${icon('panel',20)}</button><span class="bar-title">${esc(state.route==='learn'?active().title:routeLabels[state.route]||'Study')}</span></div><div class="bar-right"><button class="layout-trigger" data-action="layout" title="Change navigation layout" aria-label="Navigation layout: ${layoutName()}">${icon('panel',17)}<span>${layoutName()}</span>${icon('down',13)}</button>${state.route==='learn'?`<button class="bar-source ${state.contextOpen?'active':''}" data-action="context-toggle" aria-label="Show session sources" aria-expanded="${state.contextOpen}">${icon('library',19)}<span>Sources</span><small>${state.sources.length}</small></button>`:''}<button class="icon-button bar-search" data-action="search" title="Search" aria-label="Search">${icon('search',19)}</button><button class="icon-button bar-new" data-action="new" title="New chat" aria-label="New chat">${icon('plus',20)}</button></div>`;
 if(prefs.layout==='workspace')renderWorkspaceNav();
 renderFloating();
 const app=$('app');app.classList.toggle('sidebar-open',state.sidebarOpen);app.classList.toggle('rail-compact',state.railCompact&&['library','workspace'].includes(prefs.layout));
 for(const [n] of layouts)app.classList.toggle('nav-'+n,prefs.layout===n);
 const scrim=document.querySelector('.sidebar-scrim');if(scrim)scrim.hidden=!state.sidebarOpen;
 const shell=document.querySelector('.main-shell');
 $('rail').inert=isDrawer()&&!state.sidebarOpen;
 if(shell)shell.inert=isDrawer()&&state.sidebarOpen;
 $('islandStack').inert=prefs.layout!=='islands'||innerWidth<=740||state.sidebarOpen;
}
function baseAnswer(kind){
 if(kind==='motion')return `<h2>Newton's three laws of motion</h2><p><strong>First law:</strong> An object remains at rest or moves at constant velocity unless acted on by a net external force.</p><p><strong>Second law:</strong> The net force equals the rate of change of momentum; for constant mass, F = ma.</p><p><strong>Third law:</strong> Interacting bodies exert equal and opposite forces on each other.</p><div class="notice">${icon('info',18)}<p>Action–reaction forces act on different bodies, so they do not cancel on a single object.</p></div>`;
 if(kind==='organic')return `<h2>Carbon's versatility</h2><p>Carbon has four valence electrons and can form four covalent bonds. It can form chains, branched structures and rings, a property called catenation.</p><h3>Key examples</h3><p>Methane contains only single bonds; ethene has a double bond; ethyne has a triple bond.</p><div class="notice">${icon('info',18)}<p>Functional groups influence the chemical properties of organic compounds.</p></div>`;
 if(kind==='geometry')return `<h2>Molecular geometry</h2><p>Electron pairs around a central atom repel each other. The arrangement that minimises these repulsions determines the shape.</p><table class="bond-table"><thead><tr><th>Molecule</th><th>Shape</th><th>Bond angle</th></tr></thead><tbody><tr><td>CH₄</td><td>Tetrahedral</td><td>109.5°</td></tr><tr><td>NH₃</td><td>Trigonal pyramidal</td><td>~107°</td></tr><tr><td>H₂O</td><td>Bent</td><td>~104.5°</td></tr></tbody></table><div class="notice">${icon('info',18)}<p>Lone pairs exert greater repulsion than bonding pairs, which can reduce bond angles.</p></div>`;
 if(kind==='fallback')return `<h2>Offline preview</h2><p>This prototype isn't connected to an AI model. Try asking about chemical bonding, molecular geometry, Newton's laws, or organic chemistry to see an example response.</p><p>You can still explore the practice tools, attach materials and change the response controls.</p>`;
 return `<h2>Ionic vs. covalent bonding</h2><p>Both types of chemical bonds help atoms reach a more stable arrangement. What differs is the way their valence electrons interact.</p><table class="bond-table"><thead><tr><th>Property</th><th>Ionic</th><th>Covalent</th></tr></thead><tbody><tr><td>Electrons</td><td>Transferred</td><td>Shared</td></tr><tr><td>Typical atoms</td><td>Metal + non-metal</td><td>Non-metals</td></tr><tr><td>Example</td><td>NaCl</td><td>H₂O</td></tr></tbody></table><h3>Why the difference matters</h3><p>In sodium chloride, sodium loses an electron and chlorine gains it. In water, oxygen shares electrons with hydrogen; the unequal sharing makes the bonds polar.</p><div class="notice">${icon('info',18)}<p><strong>Remember:</strong> Ionic substances conduct when molten or dissolved because their ions can move. Covalent bonding involves shared electron pairs.</p></div>`;
}
function answer(kind,mode='Chat',length='Medium'){
 const base=baseAnswer(kind);
 if(kind==='fallback')return base;
 if(length==='Short'||mode==='Summarize'){
   const h=base.match(/<h2>.*?<\/h2>/)?.[0]||'';
   const p=base.match(/<p>.*?<\/p>/)?.[0]||'';
   const notice=base.match(/<div class="notice">.*?<\/div>/)?.[0]||'';
   return h+p+notice;
 }
 const exercise=kind==='motion'?'Explain why action and reaction forces act on different objects.':kind==='organic'?'Compare a single, double and triple bond between carbon atoms.':kind==='geometry'?'Predict the difference between the shape of CH₄ and NH₃.':'Describe how a bond forms in NaCl and H₂O without looking at the table.';
 return base+(mode==='Explain'||length==='Detailed'?`<h3>Check your understanding</h3><p>${exercise}</p>`:'');
}
function sourceRow(s,remove=false){
 const ext=s.name.includes('.')?s.name.split('.').pop().toUpperCase().slice(0,5):'FILE';
 return `${remove?'<div class="library-row">':''}<button class="source" data-source="${esc(s.id)}"><span class="file-icon">${esc(ext)}</span><span class="file-text"><b>${esc(s.name)}</b><small>${esc(s.size)}</small></span>${icon('chevron',14)}</button>${remove?`<button class="icon-button" data-remove-source="${esc(s.id)}" aria-label="Remove ${esc(s.name)}" title="Remove source">${icon('trash',17)}</button></div>`:''}`
}
function contextBody(){
 if(state.contextTab==='notes')return `<h3>Session notes</h3><textarea class="context-memo" id="quickNotes" aria-label="Session notes">${esc(state.notes)}</textarea>${button('Save notes','save-notes','check','secondary')}${routeButton('Open SmartNotes','notes','notes','')}`;
 if(state.contextTab==='review')return `<h3>Active recall</h3><div class="context-tools"><button data-route="cards">${icon('card')}<span>Flashcards <small style="display:block;color:#999;margin-top:4px;font-size:11px">${Object.keys(state.ratings).length} / ${deck.length} reviewed</small></span>${icon('chevron',15)}</button><button data-route="quiz">${icon('quiz')}<span>Practice quiz <small style="display:block;color:#999;margin-top:4px;font-size:11px">${bank.length} questions</small></span>${icon('chevron',15)}</button><button data-route="exam">${icon('clock')}<span>ExamLab</span>${icon('chevron',15)}</button></div><h3>Current card</h3><div class="notice"><p>${esc(deck[state.card][0])}</p></div>${routeButton('Review now','cards','right','secondary')}`;
 return `<h3 class="context-section-title">Study materials <span class="source-count">${state.sources.length}</span></h3>${state.sources.length?state.sources.map(s=>sourceRow(s)).join(''):'<p class="hint">No materials added.</p>'}${button('Add materials','add-source','plus','secondary')}<h3>Related tools</h3><div class="context-tools"><button data-route="notes">${icon('notes')}<span>SmartNotes</span>${icon('chevron',14)}</button><button data-route="cards">${icon('card')}<span>Flashcards</span>${icon('chevron',14)}</button><button data-route="quiz">${icon('quiz')}<span>Practice quiz</span>${icon('chevron',14)}</button></div>`;
}
function contextView(){
 return state.contextOpen?`<aside class="context" aria-label="Session materials"><div class="context-top texture-surface"><h2>Session materials</h2>${ib('context-close','close','Close session kit')}</div><div class="context-tabs" role="tablist" aria-label="Session materials">${['sources','notes','review'].map(n=>`<button data-context="${n}" role="tab" aria-selected="${state.contextTab===n}" class="${state.contextTab===n?'active':''}">${n[0].toUpperCase()+n.slice(1)}</button>`).join('')}</div><div class="context-body">${contextBody()}</div></aside>`:'';
}
function messageView(m,i){
 if(m.who==='user')return `<div class="message user"><div class="user-text">${esc(m.text)}</div></div>`;
 return `<article class="message assistant"><div class="assistant-id"><span class="mini-mark">${mark(22)}</span>PageLM <small>Sample response</small></div><div class="lesson">${answer(m.kind,m.mode,m.length)}</div><div class="msg-actions"><button data-copy-answer="${i}">${icon('copy',15)} Copy</button><button data-save-answer="${i}">${icon('notes',15)} Save to notes</button><button data-route="cards">${icon('card',15)} Flashcards</button><button data-route="quiz">${icon('quiz',15)} Quiz</button></div></article>`;
}
function composer(){
 const options=`<button class="control options-trigger" type="button" data-menu="options" aria-label="Answer mode and length" aria-haspopup="listbox" aria-expanded="false">${icon('learn',15)}<span class="options-mode">${esc(state.mode)}</span><span class="options-sep">·</span><span class="options-length">${esc(state.length)}</span>${icon('down',12)}</button>`;
 return `<div class="composer-zone"><div class="composer-wrap"><div class="composer" id="composer"><textarea id="prompt" aria-label="Ask PageLM" placeholder="${innerWidth<=740?'Ask anything…':'Ask a question or attach your notes…'}" rows="${innerWidth<=740?1:2}" enterkeyhint="send">${esc(state.draft)}</textarea><div class="attachments">${state.attachments.map((f,i)=>`<div class="filechip">${icon('file',13)}<span>${esc(f)}</span><button data-remove-attachment="${i}" title="Remove attachment" aria-label="Remove ${esc(f)}">${icon('close',13)}</button></div>`).join('')}</div><div class="composer-controls"><button class="attach" data-action="attach" title="Attach files" aria-label="Attach files">${icon('plus',18)}<span class="sr-only">Attach files</span></button>${options}<span class="push"></span><button class="send" id="sendButton" data-action="send" aria-label="Send question" title="Send question" ${state.draft.trim()?'':'disabled'}>${icon('up',20)}</button></div></div><div class="composer-foot"><span>Offline design preview · sample learning content</span><kbd>Enter to send · Shift Enter to newline</kbd></div></div></div>`;
}
function workspaceHome(){
 const recent=state.sessions.filter(x=>x.messages.length).slice(0,4);
 const learned=deck.filter((_,i)=>Object.prototype.hasOwnProperty.call(state.ratings,i)).length;
 const sessionRows=recent.map(s=>`<button class="work-session" data-session="${esc(s.id)}"><span class="work-item-icon">${icon('learn',19)}</span><span class="work-item-copy"><strong>${esc(s.title)}</strong><small>Learning session · ${esc(s.when)}</small></span>${icon('chevron',16)}</button>`);
 // If the session grid has a free spot, offer an actual tool and actual
 // progress instead of inventing sessions or review counts.
 if(sessionRows.length<4)sessionRows.push(`<button class="work-session" data-route="cards"><span class="work-item-icon">${icon('card',19)}</span><span class="work-item-copy"><strong>Review flashcards</strong><small>${learned} / ${deck.length} reviewed</small></span>${icon('chevron',16)}</button>`);
 const sources=state.sources.slice(0,3);
 return `<div class="workspace-home">
 <canvas class="welcome-ribbon" aria-hidden="true"></canvas>
 <div class="workspace-home-scroll" id="workspaceHomeScroll"><section class="workspace-home-inner">
 <header class="workspace-hero"><div class="workspace-hero-copy"><h1>What would you like<br class="workspace-hero-break"> to learn today?</h1><p>Ask a question, explore a topic, or bring your own study material.</p><p class="mobile-hero-sub">Ask a question or learn from your notes.</p></div></header>
 <section class="workspace-section"><div class="workspace-section-head"><h2>Continue learning</h2><button data-route="history" class="workspace-list-link">All sessions ${icon('right',14)}</button></div>
 <div class="workspace-session-grid">${sessionRows.join('')}</div></section>
 <section class="workspace-section workspace-sources"><div class="workspace-section-head"><h2>Your sources</h2><button data-route="library" class="workspace-list-link">View library ${icon('right',14)}</button></div>
 <div class="workspace-source-grid">${sources.map(s=>`<button class="work-source" data-source="${esc(s.id)}"><span class="work-item-icon ${s.name.toLowerCase().endsWith('.pdf')?'pdf':''}">${icon('file',18)}</span><span class="work-item-copy"><strong>${esc(s.name)}</strong><small>${esc(s.size)}</small></span>${icon('chevron',15)}</button>`).join('')}${sources.length<3?`<button class="work-source source-add" data-action="add-source"><span class="work-item-icon">${icon('plus',19)}</span><span class="work-item-copy"><strong>Add a source</strong><small>Documents or notes</small></span>${icon('chevron',15)}</button>`:''}</div></section>
 <div class="workspace-quick"><button data-action="attach">${icon('plus',17)} Add files</button><button data-route="cards">${icon('card',17)} <span>Flashcards</span></button><button data-route="quiz" aria-label="Practice quiz">${icon('quiz',17)} <span class="quick-wide">Practice quiz</span><span class="quick-compact">Quiz</span></button><button data-prompt="Explain ionic and covalent bonds" aria-label="Try a sample question">${icon('learn',17)} <span class="quick-wide">Try a sample question</span><span class="quick-compact">Example</span></button></div>
 </section></div>
 ${composer()}
 </div>`;
}
function learn(){
 const s=active(),isEmpty=!s.messages.length;
 const blank=`<div class="new-chat-start"><canvas class="welcome-ribbon" aria-hidden="true"></canvas><section class="start-content"><div class="start-heading"><div class="heading-copy"><h1>Ask a question.</h1><p>Explain a concept, work through a problem, or revise your notes.</p></div></div>${composer()}<div class="start-links"><button data-action="attach">${icon('file',18)}<span>Add a document</span></button><button data-route="cards">${icon('card',18)}<span>Flashcards</span></button><button data-route="quiz">${icon('quiz',18)}<span>Practice quiz</span></button></div><button class="sample-prompt" data-prompt="Explain ionic and covalent bonds">${icon('learn',16)} Try a sample question ${icon('right',14)}</button></section></div>`;
 return `<div class="workbench ${state.contextOpen?'':'context-hidden'} ${isEmpty?'is-empty':''}"><section class="conversation" ${state.contextOpen&&innerWidth<=1050?'inert':''}>${isEmpty?(prefs.layout==='workspace'?workspaceHome():blank):`<div class="scroll-area" id="conversationScroll"><div class="transcript">${s.messages.map(messageView).join('')}</div></div>${composer()}`}</section>${contextView()}</div>`
}
function historyList(filter=''){
 return state.sessions.filter(s=>s.messages.length&&s.title.toLowerCase().includes(filter.toLowerCase())).map(s=>`<button class="row" data-session="${esc(s.id)}"><span class="row-icon">${icon('learn',20)}</span><span class="grow"><h3>${esc(s.title)}</h3><p>${s.messages.filter(x=>x.who==='user').length} questions · Offline session</p></span><span class="stamp">${esc(s.when)}</span>${icon('chevron',17)}</button>`).join('')||'<p style="color:#aaa;padding:14px 0">No matching sessions.</p>';
}
function history(){return page(head(prefs.layout==='workspace'?'Sessions':'History','Pick up an earlier conversation.',button('New session','new','plus','primary'))+searchField('historySearch','Find a session')+`<div class="list" id="historyList">${historyList()}</div>`)}
function libraryList(filter=''){return state.sources.filter(s=>s.name.toLowerCase().includes(filter.toLowerCase())).map(s=>sourceRow(s,true)).join('')||'<p style="color:#aaa;padding:14px 0">No matching files.</p>'}
function library(){return page(head(prefs.layout==='workspace'?'Sources':'Library',`${state.sources.length} study materials`,button('Add files','add-source','plus','primary'))+`<button class="drop-area texture-surface" id="libraryDrop" data-action="add-source"><span class="drop-art"><i>${icon('file',24)}</i><i>${icon('plus',23)}</i></span><div><strong>Drop study materials here</strong><span>PDFs, documents or notes</span></div></button>`+searchField('librarySearch','Search your materials')+`<div class="list" id="libraryList">${libraryList()}</div><p style="color:#8b8b8b;font-size:12px;line-height:1.6">Files are recorded by name and size in this demo; their content is not uploaded or indexed.</p>`)}
const perfOptions=[['auto','Auto'],['full','Full'],['lite','Lite']];
function perfMode(){
 const p=prefs.performance;
 if(p==='lite'||p==='full')return p;
 const cores=(typeof navigator!=='undefined'&&navigator.hardwareConcurrency)||8,memory=(typeof navigator!=='undefined'&&navigator.deviceMemory)||8;
 return cores<=4||memory<=4||(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches)?'lite':'full';
}
function perfLite(){return perfMode()==='lite'}
function syncSurfaceTheme(){
 const root=document.documentElement;
 root.classList.toggle('perf-lite',perfLite());
 root.classList.toggle('optical-still',!prefs.motion);
 const rgb=(colors[prefs.color]||colors.blue).join(',');
 root.style?.setProperty('--optical-rgb',rgb);
 root.style?.setProperty('--optical-intensity',String(Math.max(0,Math.min(1,prefs.intensity/100))));
}
function ledProgress(total,completed,label){
 const done=Array.isArray(completed)?completed:Array.from({length:total},(_,i)=>i<completed);
 const n=done.filter(Boolean).length;
 return `<div class="led-progress" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${n}" aria-valuemin="0" aria-valuemax="${total}">${Array.from({length:total},(_,i)=>`<i class="${done[i]?'lit':''}" aria-hidden="true"></i>`).join('')}</div>`
}
function practice(){
 const reviewed=deck.map((_,i)=>Object.prototype.hasOwnProperty.call(state.ratings,i));
 const answered=bank.map((_,i)=>Object.prototype.hasOwnProperty.call(state.quiz.answers,i));
 return page(head(prefs.layout==='workspace'?'Studio':'Practice','Chemical bonding · Sample study set')+`<div class="practice-lead study-practice">
 <button class="practice-tile texture-surface" data-route="cards"><div class="practice-widget-body"><div class="tile-top">${icon('card',23)}<span>Flashcards</span></div><div class="tile-bottom"><span class="study-readout">${reviewed.filter(Boolean).length}/${deck.length}</span><p>Cards reviewed</p></div>${ledProgress(deck.length,reviewed,'Cards reviewed')}</div><span class="widget-arrow">${icon('right',23)}</span></button>
 <button class="practice-tile secondary texture-surface" data-route="quiz"><div class="practice-widget-body"><div class="tile-top">${icon('quiz',23)}<span>Practice quiz</span></div><div class="tile-bottom"><span class="study-readout">${answered.filter(Boolean).length}/${bank.length}</span><p>Questions answered</p></div>${ledProgress(bank.length,answered,'Questions answered')}</div><span class="widget-arrow">${icon('right',23)}</span></button>
 </div><div class="section-title">Study tools</div><div class="tools-list">${tools.map(([route,label,k,desc])=>`<button class="tool-link" data-route="${route}">${icon(k,24)}<span><strong>${label}</strong><small>${desc}</small></span>${icon('chevron',15)}</button>`).join('')}</div>`)
}
function quiz(exam=false){
 const q=exam?state.exam:state.quiz, title=exam?'ExamLab':'Practice quiz';
 if(exam&&!q.end&&!q.finished){q.end=Date.now()+300000;save()}
 let score=bank.reduce((n,b,i)=>n+(q.answers[i]===b.a?1:0),0);
 if(q.finished)return page(back()+`<div class="practice-shell">${head('Session complete',title)}<div class="result-panel texture-surface"><div><div class="result-number">${score}<span style="font-size:.5em;color:#aaa">/${bank.length}</span></div><p>Correct answers</p></div></div><div class="list">${bank.map((x,i)=>`<div class="row">${icon(q.answers[i]===x.a?'check':'close')}<span class="grow"><h3>${esc(x.q)}</h3><p>${esc(x.why)}</p></span></div>`).join('')}</div><div class="bottom-actions">${routeButton('Study tools','practice','left','secondary')}${button('Try again',exam?'reset-exam':'reset-quiz','right','primary')}</div></div>`);
 const x=bank[q.index],answered=q.index in q.answers;
 return page(back()+`<div class="practice-shell">${head(title,'Chemical bonding',exam?'<span class="timer" id="examTimer" aria-label="Time remaining">05:00</span>':'')}${ledProgress(bank.length,bank.map((_,i)=>Object.prototype.hasOwnProperty.call(q.answers,i)),'Questions answered')}<div class="quiz-counters"><span>Question ${q.index+1} / ${bank.length}</span><span>${Object.keys(q.answers).length} answered</span></div><div class="quiz-prompt texture-surface"><h2 class="quiz-question">${esc(x.q)}</h2></div><div class="option-list">${x.o.map((o,i)=>`<button class="option ${q.answers[q.index]===i?'selected':''} ${!exam&&q.checked?(i===x.a?'correct':q.answers[q.index]===i?'wrong':''):''}" data-pick="${i}" aria-pressed="${q.answers[q.index]===i}" ${!exam&&q.checked?'disabled':''}><span class="letter">${String.fromCharCode(65+i)}</span>${esc(o)}</button>`).join('')}</div>${!exam&&q.checked?`<div class="feedback" role="status"><b>${q.answers[q.index]===x.a?'Correct!':'Not quite.'}</b>${esc(x.why)}</div>`:!exam&&q.hint?`<div class="feedback" role="status">${esc(x.hint)}</div>`:''}<div class="bottom-actions">${button('Previous','quiz-prev','left','secondary',q.index===0?'disabled':'')}${exam?button(q.marked[q.index]?'Unmark':'Mark for review','exam-mark','', 'secondary'):button('Hint','quiz-hint','info','secondary',q.checked?'disabled':'')}${exam?button(q.index===bank.length-1?'Submit exam':'Next','quiz-next','right','primary'):q.checked?button(q.index===bank.length-1?'See results':'Next question','quiz-next','right','primary'):button('Check answer','quiz-check','check','primary',answered?'':'disabled')}</div>${exam?`<div class="section-title">Question navigator</div><div style="display:flex;gap:6px;flex-wrap:wrap">${bank.map((_,i)=>`<button class="action ${i===q.index?'primary':'secondary'}" data-jump-q="${i}" aria-label="Question ${i+1}${q.marked[i]?', marked':''}">${i+1}${q.marked[i]?'·':''}</button>`).join('')}</div>`:''}</div>`);
}
function cards(){
 const c=deck[state.card],reviewed=Object.keys(state.ratings).length;
 return page(back()+`<div class="practice-shell">${head('Flashcards','Chemical bonding · Active recall')}${ledProgress(deck.length,deck.map((_,i)=>Object.prototype.hasOwnProperty.call(state.ratings,i)),'Cards reviewed')}<div class="quiz-counters"><span>${reviewed} / ${deck.length} reviewed</span><span>Card ${state.card+1}</span></div><button class="recall-card texture-surface ${state.revealed?'revealed':''}" data-action="flip" aria-label="${state.revealed?'Show question':'Reveal answer'}"><span class="recall-top"><span class="card-index">${String(state.card+1).padStart(2,'0')} / ${String(deck.length).padStart(2,'0')} · ${state.revealed?'ANSWER':'QUESTION'}</span></span><strong>${esc(c[state.revealed?1:0])}</strong><small>${state.revealed?'Tap to see question':'Tap to reveal answer'}</small></button><div class="rating-set">${['Again','Hard','Good','Easy'].map(x=>`<button data-rate="${x}" ${state.revealed?'':'disabled'}>${x}</button>`).join('')}</div><div class="bottom-actions">${button('Previous','card-prev','left','secondary')}${button('Next','card-next','right','primary')}</div></div>`);
}
function notes(){return page(back()+head('SmartNotes','Chemical bonding',button('Export','export-notes','download','primary'))+`<div class="note-outline">${button('Save notes','save-notes','check','secondary')}${button('Restore sample','restore-notes','notes','secondary')}${routeButton('Flashcards','cards','card','secondary')}</div><textarea id="notesEditor" class="editor" aria-label="Edit your notes">${esc(state.notes)}</textarea>`)}
function planner(){return page(back()+head('Homework planner',`${state.tasks.filter(x=>x.done).length} of ${state.tasks.length} completed`)+`<form class="inline-form" id="taskForm"><input id="taskText" placeholder="Add an assignment" aria-label="Assignment" required><button class="action primary" type="submit">${icon('plus',18)} Add</button></form><div class="list">${state.tasks.map((x,i)=>`<div class="task ${x.done?'done':''}"><button class="check" role="checkbox" aria-checked="${x.done}" aria-label="${esc(x.text)}" data-check-task="${i}">${icon('check',15)}</button><span class="task-text">${esc(x.text)}</span><button class="icon-button" data-delete-task="${i}" title="Remove assignment" aria-label="Remove assignment">${icon('trash',16)}</button></div>`).join('')}</div>`);}
const mapItems=[['Ionic bonding','Electrostatic attraction of positive and negative ions.'],['Covalent bonding','Sharing electron pairs between atoms.'],['Metallic bonding','Delocalised electrons surrounding positive ions.'],['Molecular geometry','Arrangement of electron pairs around a central atom.']];
function mindmap(){return page(back()+head('Mind map','Select a concept to review its definition')+`<div class="mindmap"><div class="map-center texture-surface"><span>Chemical bonding</span></div>${mapItems.map(([n],i)=>`<button class="map-node ${i===state.map?'selected':''}" data-map="${i}">${icon('map',25)}<strong>${esc(n)}</strong></button>`).join('')}</div><div class="notice">${icon('info',20)}<p><strong>${esc(mapItems[state.map][0])}</strong><br>${esc(mapItems[state.map][1])}</p></div>`)}
function podcast(){return page(back()+head('Podcast','Sample audio lesson · Chemical bonding')+`<div class="audio-player"><div class="audio-art texture-surface">${icon('audio',30)}</div><div class="audio-info"><h2>Understanding bonds</h2><p id="playStatus">${state.playing?'Playing sample lesson':'Ready to listen'}</p>${button(state.playing?'Stop':'Play lesson','play',state.playing?'pause':'play','primary')}</div></div><div class="section-title">Chapters</div><div class="list">${chapters.map((x,i)=>`<button class="row" data-chapter="${i}"><span class="row-icon">${icon('play',16)}</span><span class="grow"><h3>${['Why atoms bond','Three types of bonds','Molecular geometry','Revision tips'][i]}</h3><p>${esc(x)}</p></span>${icon('chevron',15)}</button>`).join('')}</div>`)}
function transcript(){return page(back()+head('Voice transcribe','Sample lecture transcript',button('Export','export-transcript','download','primary'))+`<div class="lesson">${chapters.map((c,i)=>`<h3>Part ${i+1}</h3><p>${esc(c)}</p>`).join('')}</div><div class="notice">${icon('info',18)}<p>This offline prototype shows a prepared transcript. Microphone transcription would require an audio-processing backend.</p></div>`)}
function debate(){return page(back()+head('Debate','Compare reasoning in a sample study topic')+`<div class="lesson"><h2>Is an ionic or covalent bond stronger?</h2><p>Strength depends on the particular bonds and the structural environment. Avoid a blanket rule.</p><h3>Consider both sides</h3><p>Ionic lattices can have high lattice energies, while many individual covalent bonds are also strong. The measurements describe different physical processes.</p></div><textarea id="debateText" class="editor" style="min-height:155px" placeholder="Write your own reasoning…">${esc(state.debate)}</textarea><div class="bottom-actions">${button('Save argument','save-debate','check','primary')}</div>`)}
function companion(){return page(back()+head('Study companion','Plan a focused revision session')+`<div class="lesson companion-intro texture-surface"><div><h2>Revise chemical bonding</h2><p>Start with recall, check misconceptions, then apply the concepts in practice questions.</p></div></div><div class="context-tools"><button data-route="cards">${icon('card')}<span>Review flashcards</span>${icon('right')}</button><button data-route="quiz">${icon('quiz')}<span>Try a practice quiz</span>${icon('right')}</button><button data-route="notes">${icon('notes')}<span>Summarise your mistakes</span>${icon('right')}</button></div><textarea id="companionText" class="editor" style="min-height:140px;margin-top:20px" placeholder="What will you work on next?">${esc(state.companion)}</textarea><div class="bottom-actions">${button('Save plan','save-plan','check','primary')}</div>`)}
const studioStandby=(title,desc)=>page(head(title,desc));
const views={learn,history,library,practice,quiz:()=>quiz(false),exam:()=>quiz(true),cards,notes,report:()=>studioStandby('Report','Build a structured briefing, study guide, FAQ or timeline'),video:()=>studioStandby('Video overview','Turn a topic into a narrated slide deck'),learning:()=>studioStandby('Learning profile','Personalise study with LongMemory'),planner,mindmap,podcast,transcript,debate,companion,models:()=>studioStandby('AI models','Fetch provider models or add one manually')};
let lastScroll=0, renderedRoute='', toastTimer, menuNode=null, menuTrigger=null, dialogReturn=null, uploadTarget='source';
let ribbonController=null;
let ribbonToken=0;
function syncWelcomeRibbon(){
 const canvas=document.querySelector('.welcome-ribbon');
 if(ribbonController){ribbonController.dispose();ribbonController=null;}
 if(!canvas||perfLite()||!prefs.motion||reduced.matches)return;
 const token=++ribbonToken;
 const handle=mountWelcomeRibbon(canvas);
 ribbonController=handle;
 handle.ready().then(ctrl=>{
  if(token!==ribbonToken||ribbonController!==handle){ctrl?.dispose?.();return;}
  if(ctrl)ribbonController={mode:ctrl.mode,dispose(){handle.dispose();ctrl.dispose?.();}};
 }).catch(()=>{});
}
const ribbon_reduced=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const ribbon_pointer=(canvas)=>{
 const state={x:0,y:0,tx:0,ty:0};
 const move=event=>{const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;state.tx=Math.max(-1,Math.min(1,((event.clientX-rect.left)/rect.width)*2-1));state.ty=Math.max(-1,Math.min(1,((event.clientY-rect.top)/rect.height)*2-1));};
 window.addEventListener('pointermove',move,{passive:true});
 return {state,ease(dt){const k=Math.min(1,dt*3.2);state.x+=(state.tx-state.x)*k;state.y+=(state.ty-state.y)*k;},dispose(){window.removeEventListener('pointermove',move);}};
};
const ribbon_fallback=(canvas,pointer)=>{
 const ctx=canvas.getContext('2d');if(!ctx)return {dispose(){}};
 let frame=0,time=0,last=0,width=300,height=150;
 const resize=()=>{const rect=canvas.getBoundingClientRect(),dpr=Math.min(1.5,window.devicePixelRatio||1);const w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}width=canvas.width;height=canvas.height;};
 const draw=now=>{
  frame=0;const dt=last?Math.min(.05,(now-last)/1000):.016;last=now;if(!ribbon_reduced())time+=dt;pointer.ease(dt);
  resize();ctx.clearRect(0,0,width,height);
  const aspect=width/height,y_of=c=>(.5-c*.5)*height,t=time*.11;
  const band=offset=>{ctx.beginPath();for(let i=0;i<=64;i++){const px=i/64,x=(px-.5)*aspect;
   const center=-.075+.085*Math.sin(x*1.55+t*.55)+.032*Math.sin(x*.62-t*.82)+pointer.state.y*.035;
   const thickness=.05+.014*Math.sin(x*1.2+t*.7)+pointer.state.x*.008;
   const cy=y_of(center+thickness*offset);if(!i)ctx.moveTo(px*width,cy);else ctx.lineTo(px*width,cy);}};
  const gradient=ctx.createLinearGradient(0,0,width,0);
  gradient.addColorStop(.08,'rgba(79,105,220,0)');gradient.addColorStop(.34,'rgba(148,174,255,.34)');
  gradient.addColorStop(.58,'rgba(225,233,255,.58)');gradient.addColorStop(.82,'rgba(117,146,255,.28)');gradient.addColorStop(.94,'rgba(79,105,220,0)');
  ctx.lineCap='round';ctx.strokeStyle=gradient;
  ctx.globalAlpha=.36;ctx.lineWidth=Math.max(1,height*.052);band(0);ctx.stroke();
  ctx.globalAlpha=.65;ctx.lineWidth=Math.max(1,height*.006);band(-.62);ctx.stroke();
  ctx.globalAlpha=.12;ctx.lineWidth=Math.max(1,height*.004);band(1.9);ctx.stroke();
  ctx.globalAlpha=1;
  if(!ribbon_reduced())frame=requestAnimationFrame(draw);
 };
 resize();if(ribbon_reduced())draw(0);else frame=requestAnimationFrame(draw);
 const wake=()=>{if(!frame&&!ribbon_reduced()){last=0;frame=requestAnimationFrame(draw);}};
 const ro=typeof ResizeObserver==='function'?new ResizeObserver(wake):null;ro?.observe(canvas);
 return {dispose(){if(frame)cancelAnimationFrame(frame);frame=0;ro?.disconnect();ctx.clearRect(0,0,width,height);}};
};
const ribbon_wgsl=`
struct Uniforms { time: f32, aspect: f32, pointer: vec2f, }
@group(0) @binding(0) var<uniform> u: Uniforms;
struct VertexOut { @builtin(position) position: vec4f, @location(0) uv: vec2f, }
@vertex fn vs_main(@builtin(vertex_index) index: u32) -> VertexOut {
  var positions = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var uvs = array<vec2f, 3>(vec2f(0.0, 1.0), vec2f(2.0, 1.0), vec2f(0.0, -1.0));
  var out: VertexOut; out.position = vec4f(positions[index], 0.0, 1.0); out.uv = uvs[index]; return out;
}
@fragment fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let x = (in.uv.x - 0.5) * u.aspect; let y = in.uv.y * -0.5; let t = u.time * 0.11;
  let center = -0.075 + 0.085 * sin(x * 1.55 + t * 0.55) + 0.032 * sin(x * 0.62 - t * 0.82) + u.pointer.y * 0.035;
  let thickness = 0.05 + 0.014 * sin(x * 1.2 + t * 0.7) + u.pointer.x * 0.008;
  let d = (y - center) / thickness;
  let edge = 1.0 - smoothstep(0.78, 1.0, abs(d));
  let body = exp(-d * d * 1.5); let halo = exp(-d * d * 0.22);
  let travel = x * 2.4 - t * 1.1 + u.pointer.x * 0.6;
  let sheen = pow(0.5 + 0.5 * cos(travel * 1.4), 10.0);
  let lip = exp(-pow((d + 0.62) * 3.2, 2.0)); let lower = exp(-pow((d - 0.72) * 3.6, 2.0));
  let base = vec3f(0.025, 0.055, 0.18); let lit = vec3f(0.48, 0.62, 1.0); let white = vec3f(0.88, 0.93, 1.0);
  var color = mix(base, lit, 0.22 + sheen * 0.5 + lip * 0.3);
  color = mix(color, white, (lip * 0.55 + sheen * 0.22) * edge);
  var alpha = body * 0.42 + edge * 0.22 + halo * 0.045; alpha *= 1.0 + 0.22 * sheen;
  let echo_d = (d - 1.9) * 3.1; let echo = exp(-echo_d * echo_d) * 0.16;
  color = mix(color, lit * 0.55, echo * 2.0); alpha += echo;
  let fade = smoothstep(0.0, 0.16, in.uv.x) * smoothstep(1.0, 0.84, in.uv.x);
  alpha *= fade * 0.8; color *= (0.75 + lower * 0.35);
  return vec4f(color * alpha, alpha);
}`;
function mountWelcomeRibbon(canvas){
 if(!canvas||typeof canvas.getContext!=='function')return {mode:'none',dispose(){},ready:async()=>null};
 const pointer=ribbon_pointer(canvas);
 if(typeof navigator==='undefined'||!navigator.gpu){const fallback=ribbon_fallback(canvas,pointer);canvas.dataset.ribbon='canvas';return {mode:'canvas',dispose(){fallback.dispose();pointer.dispose();}};}
 let device=null,frame=0,disposed=false;
 let renderer;
 try{
  renderer=(async()=>{
   const adapter=await navigator.gpu.requestAdapter({powerPreference:'low-power'});if(!adapter)throw new Error('no adapter');
   device=await adapter.requestDevice();const context=canvas.getContext('webgpu');if(!context)throw new Error('no context');
   const format=navigator.gpu.getPreferredCanvasFormat();context.configure({device,format,alphaMode:'premultiplied'});
   const module=device.createShaderModule({code:ribbon_wgsl});
   const pipeline=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs_main'},fragment:{module,entryPoint:'fs_main',targets:[{format,blend:{color:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}}}]},primitive:{topology:'triangle-list'}});
   const uniform=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
   const bindGroup=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniform}}]});
   const values=new Float32Array(4);let width=300,height=150,last=0,time=0;
   const resize=()=>{const rect=canvas.getBoundingClientRect(),dpr=Math.min(1.5,window.devicePixelRatio||1);const w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}width=canvas.width;height=canvas.height;};
   resize();
   const draw=now=>{frame=0;if(disposed||!canvas.isConnected)return;const dt=last?Math.min(.05,(now-last)/1000):.016;last=now;if(!ribbon_reduced())time+=dt;pointer.ease(dt);resize();
    values[0]=time;values[1]=width/height;values[2]=pointer.state.x;values[3]=pointer.state.y;device.queue.writeBuffer(uniform,0,values);
    const encoder=device.createCommandEncoder();const pass=encoder.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),clearValue:{r:0,g:0,b:0,a:0},loadOp:'clear',storeOp:'store'}]});
    pass.setPipeline(pipeline);pass.setBindGroup(0,bindGroup);pass.draw(3);pass.end();device.queue.submit([encoder.finish()]);
    if(!ribbon_reduced())frame=requestAnimationFrame(draw);
   };
   const wake=()=>{if(!frame&&!disposed&&!ribbon_reduced()){last=0;frame=requestAnimationFrame(draw);}};
   const ro=typeof ResizeObserver==='function'?new ResizeObserver(wake):null;ro?.observe(canvas);
   device.lost?.then(()=>{if(!disposed){disposed=true;if(frame)cancelAnimationFrame(frame);}});
   canvas.dataset.ribbon='webgpu';draw(0);
   return {mode:'webgpu',dispose(){disposed=true;if(frame)cancelAnimationFrame(frame);ro?.disconnect();try{context.unconfigure();}catch{}try{uniform.destroy();}catch{}try{device.destroy();}catch{}pointer.dispose();}};
  })();
 }catch{renderer=Promise.reject(new Error('webgpu init'));}
 return {
  get mode(){return canvas.dataset.ribbon||'pending';},
  dispose(){
   disposed=true;if(frame)cancelAnimationFrame(frame);pointer.dispose();
   renderer.then(ctrl=>ctrl?.dispose?.()).catch(()=>{});
  },
  async ready(){
   try{
    const ctrl=await renderer;return ctrl;
   }catch{
    const fallback=ribbon_fallback(canvas,pointer);canvas.dataset.ribbon='canvas';
    return {mode:'canvas',dispose(){fallback.dispose();pointer.dispose();}};
   }
  }
 };
}
function resizePrompt(){
 const p=$('prompt');if(!p)return;
 const mobile=innerWidth<=740;
 p.rows=mobile?1:2;p.placeholder=mobile?'Ask anything…':'Ask a question or attach your notes…';
 if(mobile){
   // Measure content from a collapsed row. Empty placeholders must never resize the input.
   p.style.height='0px';const limit=Math.max(48,Math.min(112,Math.round(innerHeight*.19)));
   p.style.height=(p.value?Math.min(limit,Math.max(46,p.scrollHeight+2)):46)+'px';
 }else{p.style.height='auto';p.style.height=Math.min(180,Math.max(48,p.scrollHeight))+'px'}
}
function render(opts={}){
 const scroll=$('conversationScroll');if(scroll)lastScroll=scroll.scrollTop;const homeTop=$('workspaceHomeScroll')?.scrollTop||0;const pageTop=renderedRoute===state.route&&!opts.resetScroll?(document.querySelector('.page-scroll')?.scrollTop||0):0;
 closeMenu();renderNav();
 $('main').innerHTML=(views[state.route]||views.learn)();renderedRoute=state.route;const pageScroll=document.querySelector('.page-scroll');if(pageScroll)pageScroll.scrollTop=pageTop;if(opts.keep&&$('workspaceHomeScroll'))$('workspaceHomeScroll').scrollTop=homeTop;
 document.documentElement.classList.toggle('focus-mode',prefs.focus);syncSurfaceTheme();
 if(state.route==='learn'){
  const p=$('prompt');
  p.addEventListener('input',()=>{state.draft=p.value;$('sendButton').disabled=!p.value.trim()&&!state.attachments.length;resizePrompt()});
  p.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}});
  $('sendButton').disabled=!p.value.trim()&&!state.attachments.length;
  resizePrompt();
  bindDrop($('composer'),'attach');
  const box=$('conversationScroll');
  if(box){if(opts.bottom)box.scrollTop=box.scrollHeight;else if(opts.keep)box.scrollTop=lastScroll;else if(opts.latest){const last=box.querySelectorAll('.message.user');last[last.length-1]?.scrollIntoView?.({block:'start'})}}
  if(opts.focus)p.focus({preventScroll:true});
 }
 if(state.route==='history')$('historySearch').oninput=e=>$('historyList').innerHTML=historyList(e.target.value);
 if(state.route==='library'){$('librarySearch').oninput=e=>$('libraryList').innerHTML=libraryList(e.target.value);bindDrop($('libraryDrop'),'source')}
 if(state.route==='notes')$('notesEditor').oninput=e=>{state.notes=e.target.value;save()};
 if($('quickNotes'))$('quickNotes').oninput=e=>{state.notes=e.target.value;save()};
 if(state.route==='debate')$('debateText').oninput=e=>state.debate=e.target.value;
 if(state.route==='companion')$('companionText').oninput=e=>state.companion=e.target.value;
 if(state.route==='planner')$('taskForm').onsubmit=e=>{e.preventDefault();const val=$('taskText').value.trim();if(val){state.tasks.push({text:val,done:false});save();render();$('taskText').focus()}};
 syncExamTimer();if(state.route==='exam')updateTimer();
 syncWelcomeRibbon();
 invalidateMaterial();
}
function go(route,opts={}){
 if(!views[route])route='learn';
 if(state.route==='podcast'&&route!=='podcast')stopAudio(false);
 closeDialog(false);closeMenu();
 state.route=route;state.sidebarOpen=false;
 const destination=route==='learn'&&active().messages.length?'learn/'+encodeURIComponent(state.active):route;if(location.hash!=='#'+destination)historyPush(destination);
 render({...opts,resetScroll:true});
}
function historyPush(route){try{window.history.pushState(null,'','#'+route)}catch{location.hash=route}}
function locationRoute(){const [route,encoded]=location.hash.slice(1).split('/');let session='';try{session=decodeURIComponent(encoded||'')}catch{}return {route:views[route]?route:'learn',session:state.sessions.some(x=>x.id===session)?session:''}}
function restoreLocation(){const dest=locationRoute();state.route=dest.route;state.sidebarOpen=false;state.contextOpen=false;if(dest.route==='learn'){const blank=state.sessions.find(x=>!x.messages.length);if(dest.session)activateSession(dest.session);else if(blank)activateSession(blank.id);else{const fresh={id:id(),title:'New chat',when:'Now',messages:[]};state.sessions.unshift(fresh);activateSession(fresh.id)}}render({resetScroll:true,latest:dest.route==='learn'&&!!dest.session})}

function openSession(sessionId){if(!state.sessions.some(s=>s.id===sessionId))return;activateSession(sessionId);go('learn',{latest:true})}
function newSession(){
 stashDraft();
 const blank=state.sessions.find(x=>!x.messages.length);
 const s=blank||{id:id(),title:'New chat',when:'Now',messages:[]};
 state.sessions=[s,...state.sessions.filter(x=>x.id!==s.id&&x.messages.length)];activateSession(s.id);save();go('learn',{focus:window.innerWidth>740})
}
function kindFor(text){
 const q=text.toLowerCase();
 if(/geometry|molecular shape|vsepr|methane|ammonia|bond angle/.test(q))return'geometry';
 if(/newton|motion|force|acceleration/.test(q))return'motion';
 if(/organic|carbon compound|catenation|hydrocarbon/.test(q))return'organic';
 if(/bond|ionic|covalent|chloride|electron|electricity|chemistry/.test(q))return'bonding';
 return'fallback';
}
function send(){
 const val=state.draft.trim();
 if(!val&&!state.attachments.length)return;
 const s=active(),q=val||'Review the attached material';
 if(!s.messages.length)s.title=q.length>68?q.slice(0,65)+'…':q;
 s.messages.push({who:'user',text:q+(state.attachments.length?'\n\nAttached: '+state.attachments.join(', '):'')},{who:'assistant',kind:kindFor(q),mode:state.mode,length:state.length});
 s.when='Now';
 state.sessions=[s,...state.sessions.filter(x=>x.id!==s.id)];state.draft='';state.attachments=[];drafts.delete(s.id);save();const dest='learn/'+encodeURIComponent(s.id);if(location.hash!=='#'+dest)historyPush(dest);render({latest:true});
}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2300)}
function exportFile(filename,text){const a=document.createElement('a');const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function answerText(m){const t=document.createElement('div');t.innerHTML=answer(m.kind,m.mode,m.length);return t.innerText||t.textContent}
function addFiles(files,target){const all=Array.from(files);if(!all.length)return;if(target==='attach'){state.attachments.push(...all.map(f=>f.name));render({keep:true});toast(`${all.length} file${all.length===1?'':'s'} attached`)}else{
 for(const f of all)state.sources.unshift({id:id(),name:f.name,size:`${Math.max(1,Math.round(f.size/1024))} KB · Local file`});
 save();render({keep:true});toast(`${all.length} file${all.length===1?'':'s'} added to the demo library`)
 }}
function chooseFiles(target){uploadTarget=target;$('fileInput').click()}
function bindDrop(el,target){if(!el)return;el.ondragover=e=>{e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';el.classList.add('dragging')};el.ondragleave=e=>{if(!el.contains(e.relatedTarget))el.classList.remove('dragging')};el.ondrop=e=>{e.preventDefault();el.classList.remove('dragging');addFiles(e.dataTransfer.files,target)}}
function closeMenu(){if(menuNode){menuNode.remove();menuNode=null}if(menuTrigger){menuTrigger.setAttribute('aria-expanded','false');menuTrigger=null}}
function openMenu(trigger){
 const type=trigger.dataset.menu;if(menuTrigger===trigger){closeMenu();return}
 closeMenu();menuTrigger=trigger;trigger.setAttribute('aria-expanded','true');
 menuNode=document.createElement('div');menuNode.className='menu';menuNode.setAttribute('role','listbox');
 const option=(t,v)=>`<button role="option" data-menu-type="${t}" data-menu-value="${v}" aria-selected="${state[t]===v}"><span>${v}</span>${state[t]===v?icon('check',14):''}</button>`;
 if(type==='options'){
  menuNode.setAttribute('aria-label','Answer mode and length');
  menuNode.classList.add('menu-options');
  menuNode.innerHTML=`<div class="menu-group"><div class="menu-label">Mode</div>${['Chat','Explain','Summarize'].map(v=>option('mode',v)).join('')}</div><div class="menu-group"><div class="menu-label">Length</div>${['Short','Medium','Detailed'].map(v=>option('length',v)).join('')}</div>`;
 }else{
  const vals=type==='mode'?['Chat','Explain','Summarize']:['Short','Medium','Detailed'];
  menuNode.setAttribute('aria-label',type==='mode'?'Prompt mode':'Response length');
  menuNode.innerHTML=vals.map(v=>option(type,v)).join('');
 }
 document.body.append(menuNode);const b=trigger.getBoundingClientRect(),r=menuNode.getBoundingClientRect();
 const top=b.top-r.height-6;
 menuNode.style.left=Math.max(8,Math.min(b.left,innerWidth-r.width-8))+'px';
 menuNode.style.top=(top>=8?top:Math.min(innerHeight-r.height-8,b.bottom+6))+'px';
 menuNode.querySelector('[aria-selected=true]')?.focus();
}
const materialOptions=[['dither','Ordered dither'],['glass','Refracted glass'],['grain','Grain & light'],['hybrid','Hybrid']];
const colors={blue:[87,131,255],silver:[185,187,199],amber:[235,157,72],violet:[158,113,240]};
function dialogHead(title){return `<div class="dialog-head"><h2>${esc(title)}</h2>${ib('close-dialog','close','Close dialog')}</div>`}
// Optional locally supplied OPSans/One Sans font; never uploaded to a server.
const fontKey='pagelm-opsans-font-v1';
let importedFont=null,fontLabel='',fontSaved=false;
function fontStatus(){return fontLabel?fontLabel+(fontSaved?' · saved locally':' · this session'):'OPSans if installed; Inter fallback'}
function refreshFontStatus(){const node=$('fontStatus');if(node)node.textContent=fontStatus();const reset=$('fontReset');if(reset)reset.hidden=!importedFont}
async function loadFont(name,data,persist=false){
 const next=new FontFace('PageLM Imported',data,{style:'normal',weight:'400'});
 await next.load();
 if(importedFont)document.fonts.delete(importedFont);
 document.fonts.add(next);importedFont=next;fontLabel=name;
 fontSaved=!persist;
 if(persist){try{localStorage.setItem(fontKey,JSON.stringify({name,data}));fontSaved=true}catch{fontSaved=false}}
 refreshFontStatus();return fontSaved;
}
function resetFont(){if(importedFont)document.fonts.delete(importedFont);importedFont=null;fontLabel='';fontSaved=false;try{localStorage.removeItem(fontKey)}catch{}refreshFontStatus();toast('Using system OPSans or Inter')}
function readFont(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve('url('+JSON.stringify(reader.result)+')');reader.onerror=reject;reader.readAsDataURL(file)})}
async function importFont(file){if(!file)return;try{const saved=await loadFont(file.name,await readFont(file),true);toast(saved?'Font loaded':'Font loaded for this session')}catch{toast('Could not load this font. Try a valid TTF, OTF, WOFF or WOFF2 file.')}}
async function restoreFont(){try{const saved=JSON.parse(localStorage.getItem(fontKey)||'null');if(saved&&typeof saved.name==='string'&&typeof saved.data==='string'&&saved.data.startsWith('url("data:'))await loadFont(saved.name,saved.data)}catch{}}
function settingsMarkup(){return dialogHead('Appearance')+`<div class="setting-row"><span>Typeface<small id="fontStatus">${esc(fontStatus())}</small></span><span class="font-actions"><button class="action secondary" data-action="choose-font">Load OPSans</button><button class="action secondary" id="fontReset" data-action="reset-font" ${importedFont?'':'hidden'}>Reset</button></span></div><div class="settings-label">Navigation layout</div>${layoutChoices()}<div class="settings-label">Background material</div><div class="material-options">${materialOptions.map(([n,label])=>`<button class="material-option ${prefs.material===n?'active':''}" data-material="${n}" aria-pressed="${prefs.material===n}"><canvas data-preview="${n}" width="240" height="92" aria-hidden="true"></canvas><span>${label}<i></i></span></button>`).join('')}</div><div class="setting-row"><label for="intensity">Intensity</label><span id="intensityText" style="font:12px var(--mono)">${prefs.intensity}%</span></div><input class="slider" type="range" id="intensity" min="0" max="100" step="1" value="${prefs.intensity}"><div class="setting-row"><span>Material color</span><div class="swatches">${Object.entries(colors).map(([n,c])=>`<button class="swatch ${prefs.color===n?'active':''}" data-color="${n}" style="background:rgb(${c.join(',')})" title="${n}" aria-label="${n}" aria-pressed="${prefs.color===n}"></button>`).join('')}</div></div><div class="setting-row"><span>Ambient movement<small>Slow background and composer light</small></span><button class="switch" role="switch" aria-label="Ambient movement" aria-checked="${prefs.motion}" data-pref="motion"><span></span></button></div><div class="setting-row"><span>Performance<small>Lite mode trims effects on slower devices</small></span><div class="perf-options" role="group" aria-label="Performance mode">${perfOptions.map(([n,label])=>`<button type="button" class="perf-option ${perfMode()===n?'active':''}" data-performance="${n}" aria-pressed="${perfMode()===n}">${label}</button>`).join('')}</div></div><div class="setting-row"><span>Focus mode<small>Hide the session kit and background</small></span><button class="switch" role="switch" aria-label="Focus mode" aria-checked="${prefs.focus}" data-pref="focus"><span></span></button></div>`}
function previewTiles(){for(const c of $('dialog').querySelectorAll('[data-preview]'))paintMaterial(c,c.dataset.preview,0,.8,prefs.color,true)}
function searchResults(q=''){
 const s=q.trim().toLowerCase(),entries=[
 ...(prefs.layout==='workspace'?[{label:'Home',k:'home',desc:'Page',attr:'data-action="home"'},...nav.filter(([r])=>r!=='learn').map(([r,t,k])=>({label:({library:'Sources',history:'Sessions',practice:'Studio'})[r]||t,k,desc:'Page',attr:`data-route="${r}"`}))]:nav.map(([r,t,k])=>({label:t,k,desc:'Page',attr:`data-route="${r}"` }))),
 ...tools.map(([r,t,k,d])=>({label:t,k,desc:d,attr:`data-route="${r}"`})),
 {label:'Flashcards',k:'card',desc:'Active recall',attr:'data-route="cards"'},
 {label:'Practice quiz',k:'quiz',desc:'Practice questions',attr:'data-route="quiz"'},
 ...state.sessions.filter(x=>x.messages.length).map(x=>({label:x.title,k:'learn',desc:'Session',attr:`data-session="${esc(x.id)}"`})),
 ...state.sources.map(x=>({label:x.name,k:'file',desc:'Material',attr:`data-source="${esc(x.id)}"`}))
 ];
 return entries.filter(x=>(x.label+' '+x.desc).toLowerCase().includes(s)).slice(0,12).map(x=>`<button class="row" ${x.attr}><span class="row-icon">${icon(x.k,18)}</span><span class="grow"><h3>${esc(x.label)}</h3><p>${esc(x.desc)}</p></span>${icon('chevron',15)}</button>`).join('')||'<p style="color:#aaa;padding:13px">No results.</p>';
}
function openDialog(type,data){
 if(!$('overlay').hidden&&state.dialog!==type)closeDialog(false);
 if($('overlay').hidden)dialogReturn=document.activeElement;
 state.dialog=type;$('overlay').hidden=false;$('app').inert=true;
 const panel=$('dialog');panel.setAttribute('data-dialog',type);
 if(type==='layout'){panel.setAttribute('aria-label','Navigation layout');panel.innerHTML=dialogHead('Navigation layout')+layoutChoices()}
 else if(type==='settings'){panel.setAttribute('aria-label','Appearance');panel.innerHTML=settingsMarkup();$('intensity').oninput=e=>{prefs.intensity=+e.target.value;$('intensityText').textContent=prefs.intensity+'%';invalidateMaterial();syncSurfaceTheme();save()};previewTiles()}
 else if(type==='search'){panel.setAttribute('aria-label','Search');panel.innerHTML=dialogHead('Search')+searchField('globalSearch','Search sessions, materials, tools')+`<div id="globalResults">${searchResults()}</div>`;$('globalSearch').oninput=e=>$('globalResults').innerHTML=searchResults(e.target.value);$('globalSearch').onkeydown=e=>{if(e.key==='Enter'){$('globalResults').querySelector('button')?.click();e.preventDefault()}};$('globalSearch').focus();return}
 else if(type==='source'){panel.setAttribute('aria-label','Source details');panel.innerHTML=dialogHead(data.name)+`<div class="source"><span class="file-icon">${esc(data.name.split('.').pop().toUpperCase().slice(0,5))}</span><span class="file-text"><b>${esc(data.name)}</b><small>${esc(data.size)}</small></span></div><p style="color:#aaa;line-height:1.6">Source content is not indexed in the offline prototype.</p><button class="action primary" data-ask-source="${esc(data.id)}">${icon('learn',18)} Ask about this source</button>`}
 panel.querySelector('button')?.focus({preventScroll:true});
}
function closeDialog(restore=true){if($('overlay').hidden)return;$('overlay').hidden=true;$('app').inert=false;state.dialog=null;if(restore&&dialogReturn?.isConnected)dialogReturn.focus({preventScroll:true});dialogReturn=null}
function startAudio(i=0){if(!('speechSynthesis'in window)){toast('Speech playback is not available in this browser');return}speechSynthesis.cancel();state.chapter=i;state.playing=true;render();const u=new SpeechSynthesisUtterance(chapters.slice(i).join(' '));u.rate=.93;u.onend=u.onerror=()=>{state.playing=false;if(state.route==='podcast')render()};speechSynthesis.speak(u)}
function stopAudio(refresh=true){if('speechSynthesis'in window)speechSynthesis.cancel();state.playing=false;if(refresh&&state.route==='podcast')render()}
function updateTimer(){if(state.route!=='exam'||state.exam.finished||!state.exam.end)return;const sec=Math.max(0,Math.ceil((state.exam.end-Date.now())/1000));if(!sec){state.exam.finished=true;save();render({resetScroll:true});return}if($('examTimer'))$('examTimer').textContent=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')}
function quizAction(action){
 const exam=state.route==='exam',q=exam?state.exam:state.quiz;
 if(action==='quiz-prev'){q.index=Math.max(0,q.index-1);q.checked=false;q.hint=false}
 if(action==='quiz-hint')q.hint=!q.hint;
 if(action==='quiz-check'&&(q.index in q.answers))q.checked=true;
 if(action==='exam-mark')q.marked[q.index]=!q.marked[q.index];
 if(action==='quiz-next'){
   if(q.index===bank.length-1)q.finished=true;
   else q.index++;
   q.checked=false;q.hint=false
 }
 save();render();
 if(action==='quiz-check'||action==='quiz-hint'){document.querySelector('.feedback')?.scrollIntoView?.({block:'nearest'});document.querySelector('.practice-shell .bottom-actions')?.scrollIntoView?.({block:'nearest'})}
 else if(action==='quiz-next'||action==='quiz-prev'){if(q.finished)document.querySelector('.page-scroll')?.scrollTo?.({top:0});else document.querySelector('.quiz-question')?.scrollIntoView?.({block:'start'})}
}
function action(name){
 switch(name){
  case'new':newSession();return;
  case'home':if(!active().messages.length){state.contextOpen=false;go('learn',{keep:true})}else newSession();return;
  case'sidebar-toggle':if(isDrawer())state.sidebarOpen=!state.sidebarOpen;else state.railCompact=!state.railCompact;renderNav();if(state.sidebarOpen)$('rail').querySelector('.new-chat')?.focus({preventScroll:true});return;
  case'sidebar-close':state.sidebarOpen=false;renderNav();$('workspaceBar').querySelector('.mobile-menu')?.focus({preventScroll:true});return;
  case'send':send();return;
  case'search':openDialog('search');return;
  case'settings':openDialog('settings');return;
  case'choose-font':$('fontInput').click();return;
  case'reset-font':resetFont();return;
  case'layout':openDialog('layout');return;
  case'close-dialog':closeDialog();return;
  case'context-toggle':state.contextOpen=!state.contextOpen;render({keep:true});return;
  case'context-close':state.contextOpen=false;render({keep:true});return;
  case'attach':chooseFiles('attach');return;
  case'add-source':chooseFiles('source');return;
  case'save-notes':save();toast('Notes saved');return;
  
  case'restore-notes':state.notes=notesText;save();render();return;
  case'export-notes':exportFile('pagelm-notes.txt',state.notes);return;
  case'export-transcript':exportFile('pagelm-transcript.txt',chapters.join('\n\n'));return;
  case'flip':state.revealed=!state.revealed;render();return;
  case'card-prev':state.card=(state.card+deck.length-1)%deck.length;state.revealed=false;save();render();return;
  case'card-next':state.card=(state.card+1)%deck.length;state.revealed=false;save();render();return;
  case'quiz-prev':case'quiz-hint':case'quiz-check':case'quiz-next':case'exam-mark':quizAction(name);return;
  case'reset-quiz':state.quiz={index:0,answers:{},checked:false,finished:false,hint:false};save();render({resetScroll:true});return;
  case'reset-exam':state.exam={index:0,answers:{},marked:{},finished:false,end:0};save();render({resetScroll:true});return;
  case'play':state.playing?stopAudio():startAudio(state.chapter);return;
  case'save-debate':toast('Argument saved for this demo session');return;
  case'save-plan':toast('Study plan saved for this demo session');return;
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(e.target===$('overlay')){closeDialog();return}
 if(!b)return;
 const d=b.dataset;
 if(d.menu){openMenu(b);return}
 if(d.menuType){state[d.menuType]=d.menuValue;closeMenu();render({keep:true,focus:innerWidth>740});if(innerWidth<=740)document.querySelector(`[data-menu="${document.querySelector('[data-menu="options"]')?'options':d.menuType}"]`)?.focus({preventScroll:true});return}
 if(d.route){go(d.route);return}
 if(d.session){openSession(d.session);return}
 if(d.source){const source=state.sources.find(x=>x.id===d.source);if(source)openDialog('source',source);return}
 if(d.askSource){const source=state.sources.find(x=>x.id===d.askSource);if(source){newSession();if(!state.draft.trim())state.draft='Explain the key concepts from '+source.name;if(!state.attachments.includes(source.name))state.attachments.push(source.name);render({focus:innerWidth>740})}return}
 if(d.removeSource){state.sources=state.sources.filter(x=>x.id!==d.removeSource);save();render({keep:true});toast('Removed from library');return}
 if(d.removeAttachment!==undefined){state.attachments.splice(+d.removeAttachment,1);render({keep:true});return}
 if(d.context){state.contextTab=d.context;render({keep:true});return}
 if(d.prompt){if(state.draft.trim()||state.attachments.length){toast('Your draft is preserved. Send it first to try the sample.');return}state.draft=d.prompt;send();return}
 if(d.saveAnswer!==undefined){const m=active().messages[+d.saveAnswer];state.notes+='\n\n'+answerText(m);save();toast('Response added to SmartNotes');return}
 if(d.copyAnswer!==undefined){const m=active().messages[+d.copyAnswer];const value=answerText(m);if(navigator.clipboard?.writeText)navigator.clipboard.writeText(value).then(()=>toast('Response copied')).catch(()=>exportFile('pagelm-response.txt',value));else exportFile('pagelm-response.txt',value);return}
 if(d.pick!==undefined){const q=state.route==='exam'?state.exam:state.quiz;if(!q.checked){q.answers[q.index]=+d.pick;save();render()}return}
 if(d.jumpQ!==undefined){state.exam.index=+d.jumpQ;save();render();document.querySelector('.quiz-question')?.scrollIntoView?.({block:'start'});return}
 if(d.rate){if(!state.revealed)return;state.ratings[state.card]=d.rate;state.card=(state.card+1)%deck.length;state.revealed=false;save();render();return}
 if(d.checkTask!==undefined){const t=state.tasks[+d.checkTask];if(t)t.done=!t.done;save();render();return}
 if(d.deleteTask!==undefined){state.tasks.splice(+d.deleteTask,1);save();render();return}
 if(d.map!==undefined){state.map=+d.map;render();return}
 if(d.chapter!==undefined){startAudio(+d.chapter);return}
 if(d.layout){selectLayout(d.layout);return}
 if(d.material){prefs.material=d.material;invalidateMaterial();save();for(const el of $('dialog').querySelectorAll('[data-material]')){const selected=el.dataset.material===prefs.material;el.classList.toggle('active',selected);el.setAttribute('aria-pressed',String(selected))}return}
 if(d.color){prefs.color=d.color;invalidateMaterial();syncSurfaceTheme();save();for(const el of $('dialog').querySelectorAll('[data-color]')){const selected=el.dataset.color===prefs.color;el.classList.toggle('active',selected);el.setAttribute('aria-pressed',String(selected))}previewTiles();return}
 if(d.performance){const m=d.performance;if(['auto','full','lite'].includes(m))prefs.performance=m;syncSurfaceTheme();invalidateMaterial();save();for(const el of $('dialog').querySelectorAll('[data-performance]')){const selected=el.dataset.performance===perfMode();el.classList.toggle('active',selected);el.setAttribute('aria-pressed',String(selected))}return}
 if(d.pref){prefs[d.pref]=!prefs[d.pref];syncSurfaceTheme();b.setAttribute('aria-checked',String(prefs[d.pref]));if(d.pref==='focus'){state.contextOpen=false;render({keep:true})}invalidateMaterial();save();return}
 if(d.action)action(d.action);
});
document.addEventListener('pointerdown',e=>{if(menuNode&&!menuNode.contains(e.target)&&!menuTrigger?.contains(e.target))closeMenu()});
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openDialog('search');return}
 if(e.key==='Escape'){if(menuNode){const prior=menuTrigger;closeMenu();prior?.focus()}else if(!$('overlay').hidden)closeDialog();else if(state.sidebarOpen){state.sidebarOpen=false;renderNav()}else if(state.contextOpen&&innerWidth<=1050){state.contextOpen=false;render({keep:true})}}
 if(menuNode&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const opts=[...menuNode.querySelectorAll('[role=option]')],i=opts.indexOf(document.activeElement);opts[(i+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length]?.focus()}
 if(e.key==='Tab'&&!$('overlay').hidden){const list=[...$('dialog').querySelectorAll('button,input,textarea,select,[tabindex]')].filter(x=>!x.disabled);if(!list.length)return;const first=list[0],last=list[list.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}
 if(state.route==='cards'&&e.code==='Space'&&$('overlay').hidden&&!/BUTTON|INPUT|TEXTAREA/.test(e.target.tagName)){e.preventDefault();action('flip')}
});
$('fileInput').onchange=e=>{addFiles(e.target.files,uploadTarget);e.target.value=''};
$('fontInput').onchange=e=>{const file=e.target.files?.[0];e.target.value='';importFont(file)};
window.addEventListener('popstate',restoreLocation);
window.addEventListener('hashchange',()=>{const dest=locationRoute();if(state.route!==dest.route||(dest.session&&state.active!==dest.session))restoreLocation()});
let lastWidth=innerWidth,wasNarrow=innerWidth<=740,wasOverlay=innerWidth<=1050;
window.addEventListener('resize',()=>{const narrow=innerWidth<=740,overlay=innerWidth<=1050;if(innerWidth!==lastWidth){lastWidth=innerWidth;if(narrow!==wasNarrow){wasNarrow=narrow;state.sidebarOpen=false}if(overlay!==wasOverlay){wasOverlay=overlay;if(state.route==='learn')render({keep:true})}renderNav();resizePrompt()}invalidateMaterial()});
const vv=window.visualViewport;
let keyboardWidth=innerWidth, restingHeight=innerHeight;
function keyboard(){if(!vv)return;const app=$('app'),editing=/INPUT|TEXTAREA/.test(document.activeElement?.tagName||'');
 if(Math.abs(keyboardWidth-innerWidth)>35){keyboardWidth=innerWidth;restingHeight=innerHeight}
 if(!editing)restingHeight=Math.max(innerHeight,Math.round(vv.height));else restingHeight=Math.max(restingHeight,innerHeight);
 const visible=innerWidth<=740&&editing&&Math.max(restingHeight,innerHeight)-vv.height>100;
 app.classList.toggle('keyboard',visible);app.style.height=visible?Math.round(vv.height)+'px':'';resizePrompt();
}
vv?.addEventListener('resize',keyboard);document.addEventListener('focusin',keyboard);document.addEventListener('focusout',()=>requestAnimationFrame(keyboard));
let examTimer=0;
function syncExamTimer(){if(typeof clearInterval==='function'&&examTimer)clearInterval(examTimer);examTimer=0;if(typeof setInterval==='function'&&state.route==='exam'&&!state.exam.finished&&state.exam.end)examTimer=setInterval(updateTimer,1000)}
// Procedurally generated materials. The grid stays in screen space while its density field shifts.
const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let dirtyMaterial=true,lastPaint=0,materialTime=0,lastFrame=0,frameRequest=0;
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
// Slow, localized spectral fields. The soft illumination is composed first;
// the ordered texture is screen-aligned, so it never looks like a sliding image.
function paintMaterial(canvas,kind,time,strength,color,preview=false){
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d');if(!ctx||!w||!h)return;
 ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
 if(strength<=0)return;
 const col=colors[color]||colors.blue;
 const t=time*.001, drift=.043*Math.sin(t*.22),shift=.052*Math.cos(t*.18);
 const x1=.98+drift,y1=.10+shift,x2=.90-drift*.65,y2=.98-shift*.7;
 const pxScale=preview?.92:1,pxOffset=preview?.13:0;
 // A low-light bloom at the edges, never a filled nav panel or page-wide wash.
 function bloom(x,y,rx,ry,amount,shade){
  ctx.save();ctx.translate((x-pxOffset)/pxScale*w,y*h);ctx.scale(rx*w/pxScale,ry*h);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  const tint=shade||col,k=amount*strength;
  g.addColorStop(0,`rgba(${tint.join(',')},${k})`);
  g.addColorStop(.38,`rgba(${tint.join(',')},${k*.61})`);
  g.addColorStop(.74,`rgba(${tint.join(',')},${k*.15})`);
  g.addColorStop(1,`rgba(${tint.join(',')},0)`);
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
 bloom(x1,y1,.48,.61,.13);
 bloom(x2,y2,.34,.43,.065);
 const step=preview?2:(perfLite()?8:4), buckets=Array.from({length:13},()=>[]);
 for(let y=0,yi=0;y<h;y+=step,yi++){
  const ny=y/h, dy=(ny-y1)/.34,dy2=(ny-y2)/.28;
  const vertical=dy*dy,vertical2=dy2*dy2;
  for(let x=0,xi=0;x<w;x+=step,xi++){
   const px=x/w*pxScale+pxOffset;
   const dx=(px-x1)/.34,dx2=(px-x2)/.20;
   const d1=Math.exp(-(dx*dx+vertical)),d2=Math.exp(-(dx2*dx2+vertical2));
   // Slightly curved spreading illumination with multiple dimensions, not a
   // flat circular blob. The central reading column stays pitch black.
   const curve=ny-(.13+.58*(1-px)*(1-px)+shift*.65);
   const ridge=Math.exp(-curve*curve/.025);
   const density=clamp(d1*(.68+.24*ridge)+d2*.36);
   const threshold=(bayer[(yi%4)*4+(xi%4)]+.5)/16;
   let value=0;
   if(kind==='dither'){
    if(threshold<density*.72)value=density*(.31+.08*ridge);
   }else if(kind==='glass'){
    const stripe=Math.pow(.5+.5*Math.cos((px+ny*.37+drift)*96),7);
    value=(ridge*(.07+.38*stripe)*d1+d2*.065);
   }else if(kind==='grain'){
    const hash=((xi*73+yi*137+xi*yi*13)%101)/101;
    value=density*(.035+.19*hash);
   }else{
    const stripe=Math.pow(.5+.5*Math.cos((px+ny*.33+drift)*82),7);
    value=density*(.045+ridge*stripe*.24);
    if(threshold<density*.55)value+=density*.075;
   }
   const bucket=Math.min(12,Math.round(value*strength*30));if(bucket>0)buckets[bucket].push(x,y);
  }
 }
 for(let i=1;i<13;i++)if(buckets[i].length){
  // Color is added in the texture pass rather than overwriting the bloom.
  ctx.fillStyle=`rgba(${col.join(',')},${i/30})`;
  ctx.beginPath();
  const side=kind==='dither'?step*.62:kind==='grain'?step*.76:step;
  const inset=(step-side)*.5;
  for(let k=0;k<buckets[i].length;k+=2)ctx.rect(buckets[i][k]+inset,buckets[i][k+1]+inset,side,side);
  ctx.fill();
 }
}
function scheduleFrame(){if(frameRequest||document.hidden)return;frameRequest=requestAnimationFrame(animation)}
function invalidateMaterial(){dirtyMaterial=true;scheduleFrame()}
function animation(now){
 frameRequest=0;
 const dt=lastFrame?Math.min(50,now-lastFrame):0;lastFrame=now;
 const lite=perfLite(),moving=!lite&&prefs.motion&&!prefs.focus&&!reduced.matches&&!document.hidden;
 if(moving)materialTime+=dt;
 if(document.hidden)return;
 const c=$('atmosphere'),scale=lite?.55:1,w=Math.max(1,Math.round(innerWidth*scale)),h=Math.max(1,Math.round(innerHeight*scale));
 if(c.width!==w||c.height!==h){c.width=w;c.height=h;dirtyMaterial=true}
 const interval=lite?180:78;
 if(dirtyMaterial||(moving&&now-lastPaint>interval)){dirtyMaterial=false;lastPaint=now;paintMaterial(c,prefs.material,materialTime,prefs.focus?0:prefs.intensity/100,prefs.color)}
 if(moving)scheduleFrame();
}
reduced.addEventListener?.('change',()=>{syncSurfaceTheme();invalidateMaterial()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(frameRequest);frameRequest=0}else invalidateMaterial()});
// Initialize once, after all render and interaction functions have been defined.
{const dest=locationRoute();state.route=dest.route;if(dest.route==='learn'&&dest.session)state.active=dest.session;}
render();restoreFont();invalidateMaterial();
