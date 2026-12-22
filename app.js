/* ---------- pure logic ---------- */
// <pure>
const DEF = ['slip','roll','pull','pivot','duck','weave','block','parry','circle','step'];
const NUMW = {1:'one',2:'two',3:'three',4:'four',5:'five',6:'six'};
const DEFAULT_NAMES = {1:'jab',2:'cross',3:'lead hook',4:'rear hook',5:'lead uppercut',6:'rear uppercut'};
const STARTER = [
 'Foundation','1-2','1-1-2','1-2-3','1-2-3-2','1-2-1','1-3','3-2','3-2-3','2-3-2',
 'Body work','1-1b-2','1-2-3b','1-2b-3','1-2-3b-4b','1-5-3b',
 'Uppercuts and inside','1-5-2','1-2-6-3','3-6-3-2','1-2-5-2',
 'Defense and counters','Slip-1-2','1-2-Slip-2','1-2-Roll-2-3-2','Pull-2-3','1-2-3-Pivot-3',
 '16 fast combos','1-2-3-2','1-2-3-4','1-2-3-6','1-2-5-2','1-2-5-6','1-4-1-2','1-4-1-6','1-4-3-2','1-4-3-6','1-4-5-2','1-6-1-2','1-6-1-4','1-6-3-2','1-6-3-4','1-6-3-6','1-6-5-2'
].join('\n');

const NORM = s => s.replace(/[\u2010-\u2015\u2212]/g,'-');

function parseNotation(str){
  let toks = NORM(str).toLowerCase().split(/[\s\-,>+\/|\u2192]+/).filter(Boolean);
  const out = [];
  for (const t of toks){
    if (/^[1-6]b?$/.test(t) || DEF.includes(t)) out.push(t);
    else if (/^[1-6]{2,}$/.test(t)) out.push(...t.split(''));
    else return null;
  }
  return out.length && out.length <= 16 ? out : null;
}

function parseList(text){
  const out = []; const legend = {}; let group = 'Imported', skipped = 0;
  for (const raw of String(text).split(/\r?\n/)){
    let line = raw.trim(); if (!line) continue;
    line = line.replace(/^[\u2022\u00b7*\u25aa\u25cf\u25e6]\s*/,'').replace(/^[-\u2013\u2014]\s+/,'').replace(/^#+\s*/,'');
    if (!line) continue;
    if (line.includes('=')){
      line.replace(/(?:^|[\s,;(])([1-6])\s*=\s*([a-z][a-z ]*?)(?=\s*[,;)]|\s*$)/gi,(m,k,v)=>{ legend[k] = v.trim().toLowerCase(); return m; });
      continue;
    }
    let seq = parseNotation(line.split(/[(\[:]/)[0]);
    if (!seq){ const cell = line.split(/[,;\t]/)[0]; seq = parseNotation(cell); }
    if (seq) out.push({seq, group});
    else if (line.length <= 60 && !/[.!?]$/.test(line)) group = line.replace(/:$/,'').trim();
    else skipped++;
  }
  return {combos: out, legend, skipped};
}

function wordsFor(seq, style, names){
  return seq.map(t=>{
    if (DEF.includes(t)) return t;
    const body = t.endsWith('b'), n = t[0];
    let name = style === 'names' ? (names[n] || DEFAULT_NAMES[n]) : NUMW[n];
    if (body){
      const p = name.split(' ');
      name = (style === 'names' && p.length > 1) ? p[0] + ' body ' + p.slice(1).join(' ') : 'body ' + name;
    }
    return name;
  });
}
const fmt = s => Math.floor(s/60) + ':' + String(Math.round(s%60)).padStart(2,'0');
function parseTime(str, plain){
  const s = String(str).trim();
  let m = s.match(/^(\d+):(\d{1,2})$/); if (m) return (+m[1])*60 + (+m[2]);
  m = s.match(/^(\d+(?:\.\d+)?)$/); if (m) return Math.round(parseFloat(m[1]) * (plain === 's' ? 1 : 60));
  return null;
}

/* timer */
function phaseSeconds(phase, s){ return phase==='ready' ? s.readySec : phase==='round' ? s.roundSec : phase==='rest' ? s.restSec : 0; }
function totalSeconds(s){ return s.rounds*s.roundSec + (s.rounds-1)*s.restSec; }
function firstPhase(s){ return {phase: s.readySec>0 ? 'ready' : 'round', round:1}; }
function nextPhase(cur, s){
  if (cur.phase==='ready') return {phase:'round', round:1};
  if (cur.phase==='rest') return {phase:'round', round:cur.round+1};
  if (cur.phase==='round' && cur.round<s.rounds) return s.restSec>0 ? {phase:'rest', round:cur.round} : {phase:'round', round:cur.round+1};
  return {phase:'done', round:cur.round};
}
/* how many warning clacks to play when `sec` whole seconds are left */
function clacksFor(phase, sec, s){
  if (phase==='round') return s.roundSec>15 && sec===10 ? 2 : 0;
  if (phase==='rest' || phase==='ready') return sec>=1 && sec<=3 ? 1 : 0;
  return 0;
}
/* seconds of quiet before the next call; shrinks by up to `ramp` percent across the rounds */
function callGap(s, round, rnd){
  const prog = s.rounds>1 ? (round-1)/(s.rounds-1) : 0;
  const pause = s.paceMin + rnd*(Math.max(s.paceMin, s.paceMax)-s.paceMin);
  return Math.max(0.8, pause * (1 - s.ramp/100*prog));
}

/* round script: {on, lists:[{id,name,text}], rounds:[listId or '']} */
const emptyScript = () => ({on:false, lists:[], rounds:[]});
function listForRound(script, round){
  if (!script || !script.on) return null;
  return script.lists.find(l=>l.id===script.rounds[round-1]) || null;
}

/* workout files */
const APP_ID = 'heavy-bag-caller';
const safeId = v => typeof v==='string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : null;
const clampNum = (v, lo, hi, dflt) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt;
function cleanSettings(s){
  s = s && typeof s==='object' ? s : {};
  const bool = (v,d) => typeof v==='boolean' ? v : d;
  return {
    rounds: Math.round(clampNum(s.rounds,1,30,6)), roundSec: clampNum(s.roundSec,10,900,180),
    restSec: clampNum(s.restSec,0,600,60), readySec: clampNum(s.readySec,0,60,10),
    mode: s.mode==='order' ? 'order' : 'random', style: s.style==='numbers' ? 'numbers' : 'names',
    restart: bool(s.restart,false), paceMin: clampNum(s.paceMin,1,10,2.5), paceMax: clampNum(s.paceMax,1,12,4.5),
    ramp: clampNum(s.ramp,0,40,15), announce: bool(s.announce,true)
  };
}
function cleanCombos(list, makeId){
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(c => c && Array.isArray(c.seq) && c.seq.length && c.seq.length<=16
      && c.seq.every(t => typeof t==='string' && (/^[1-6]b?$/.test(t) || DEF.includes(t))))
    .map(c => { let id = safeId(c.id); if (!id || seen.has(id)) id = makeId(); seen.add(id);
      return {id, seq:[...c.seq], group:String(c.group || 'Imported').slice(0,60), on:c.on!==false}; });
}
function cleanScript(sc, makeId){
  if (!sc || typeof sc!=='object') return emptyScript();
  const ids = new Map();
  const lists = (Array.isArray(sc.lists) ? sc.lists : []).filter(l=>l && typeof l==='object').map(l => {
    const id = safeId(l.id) || makeId(); ids.set(l.id, id);
    return {id, name:String(l.name || 'List').slice(0,40), text:String(l.text || '').slice(0,20000)};
  });
  const rounds = Array.from((Array.isArray(sc.rounds) ? sc.rounds : []).slice(0,30), r => ids.get(r) || '');
  return {on: sc.on===true, lists, rounds};
}
function cleanWorkout(w, makeId){
  if (!w || typeof w!=='object' || typeof w.name!=='string' || !w.name.trim()) return null;
  const names = {...DEFAULT_NAMES};
  Object.keys(names).forEach(k => { if (w.names && typeof w.names[k]==='string' && w.names[k].trim()) names[k] = w.names[k].slice(0,40); });
  return {id: safeId(w.id) || makeId(), name: w.name.trim().slice(0,40), S: cleanSettings(w.S),
    combos: cleanCombos(w.combos, makeId), names, script: cleanScript(w.script, makeId)};
}
function exportData(workouts, when){ return JSON.stringify({app:APP_ID, version:1, exportedAt:when, workouts}, null, 2); }
/* returns the workouts in a file, or throws an Error with a message for the user */
function readExport(text, makeId){
  let d; try { d = JSON.parse(text); } catch(e){ throw new Error('That file is not a workout export.'); }
  if (!d || d.app!==APP_ID || !Array.isArray(d.workouts)) throw new Error('That file is not a workout export.');
  return d.workouts.map(w=>cleanWorkout(w, makeId)).filter(Boolean);
}
/* adds incoming workouts without ever overwriting one that is already here */
function mergeWorkouts(have, incoming, makeId){
  const body = w => JSON.stringify([w.S, w.combos.map(c=>[c.seq,c.group,c.on]), w.names, w.script || emptyScript()]);
  const out = [...have]; let added = 0, same = 0;
  for (const w of incoming){
    if (out.some(x=>x.name.toLowerCase().startsWith(w.name.toLowerCase()) && body(x)===body(w))){ same++; continue; }
    let name = w.name, i = 2;
    while (out.some(x=>x.name.toLowerCase()===name.toLowerCase())) name = w.name + ' ' + (i++);
    const id = out.some(x=>x.id===w.id) ? makeId() : w.id;
    out.push({...w, id, name}); added++;
  }
  return {workouts: out, added, same};
}

/* history */
const dayKey = d => `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
/* totals for the Monday-to-Sunday week containing `now` */
function weekStats(log, now, goal){
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay()+6)%7);
  const days = Array.from({length:7}, (_,i)=>dayKey(new Date(start.getFullYear(), start.getMonth(), start.getDate()+i)));
  const mine = log.filter(e => days.includes(dayKey(new Date(e.at))));
  const sum = k => mine.reduce((a,e)=>a+(e[k]||0), 0);
  return {count: mine.length, rounds: sum('rounds'), workSec: sum('workSec'), calls: sum('calls'),
    pct: Math.min(100, Math.round(100*mine.length/goal)), today: (now.getDay()+6)%7,
    days: days.map(k => mine.some(e=>dayKey(new Date(e.at))===k))};
}
// </pure>

/* ---------- state ---------- */
const KEY = 'heavybag.v1';
const $ = id => document.getElementById(id);
const DEFAULTS = {rounds:6, roundSec:180, restSec:60, readySec:10, mode:'random', style:'names', restart:false,
  paceMin:2.5, paceMax:4.5, ramp:15, announce:true, voice:'', rate:1.1, voiceVol:1, bellVol:0.8, mix:false, goal:4};
let S = {...DEFAULTS}, names = {...DEFAULT_NAMES}, combos = [], openGroups = new Set(['Foundation']);
let script = emptyScript(), workouts = [], activeId = null, lastFile = '', armedDel = null, armedT, log = [];
const WKEYS = ['rounds','roundSec','restSec','readySec','mode','style','restart','paceMin','paceMax','ramp','announce'];
let uid = 0; const newId = () => 'c' + Date.now().toString(36) + (uid++);

function loadState(){
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d){ S = {...DEFAULTS, ...d.S}; names = {...DEFAULT_NAMES, ...d.names}; combos = Array.isArray(d.combos) ? d.combos : [];
      script = cleanScript(d.script, newId);
      log = Array.isArray(d.log) ? d.log.filter(e=>e && Number.isFinite(e.at)) : [];
      workouts = Array.isArray(d.workouts) ? d.workouts : []; activeId = workouts.some(w=>w.id===d.activeId) ? d.activeId : null; }
  } catch(e){}
  if (!combos.length) combos = starterCombos();
}
let saveWarned = false;
function save(){
  try { localStorage.setItem(KEY, JSON.stringify({S, names, combos, script, workouts, activeId, log})); }
  catch(e){ if (!saveWarned){ saveWarned = true; toast('This browser is not saving your changes. Export your workouts to keep them.'); } }
}
function starterCombos(){ return parseList(STARTER).combos.map(c=>({id:newId(), seq:c.seq, group:c.group, on:true})).filter(dedupe()); }
function dedupe(seen = new Set()){ return c => { const k = c.seq.join('-'); if (seen.has(k)) return false; seen.add(k); return true; }; }

let toastT;
function toast(msg){ const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(()=>t.classList.remove('on'), 3200); }
const esc = s => String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- setup screen ---------- */
const FIELDS = [
  {k:'rounds',  label:'Rounds',               type:'n', min:1, max:30,  step:1},
  {k:'roundSec',label:'Round length',         type:'t', min:10, max:900, step:15, plain:'m'},
  {k:'restSec', label:'Rest between rounds',  type:'t', min:0,  max:600, step:15, plain:'m'},
  {k:'readySec',label:'Get ready',            type:'t', min:0,  max:60,  step:5,  plain:'s'}
];
function buildSteppers(){
  $('steppers').innerHTML = FIELDS.map(f=>`<div class="row"><label for="f-${f.k}">${f.label}</label>
    <div class="step"><button type="button" data-k="${f.k}" data-d="-1" aria-label="${f.label} less">\u2212</button>
    <input id="f-${f.k}" data-k="${f.k}" inputmode="${f.type==='n'?'numeric':'text'}" autocomplete="off" aria-label="${f.label}">
    <button type="button" data-k="${f.k}" data-d="1" aria-label="${f.label} more">+</button></div></div>`).join('');
}
function setField(k, v){
  const f = FIELDS.find(x=>x.k===k); S[k] = Math.max(f.min, Math.min(f.max, v)); save(); paintSetup();
}
function paintSetup(){
  FIELDS.forEach(f=>{ const el = $('f-'+f.k); if (document.activeElement !== el) el.value = f.type==='n' ? S[f.k] : fmt(S[f.k]); });
  const total = totalSeconds(S);
  $('bigline').innerHTML = `${S.rounds} \u00d7 ${fmt(S.roundSec)}<small> rest ${fmt(S.restSec)}</small>`;
  const on = combos.filter(c=>c.on).length;
  paintSummary(total, on);
  $('mix').checked = S.mix; $('scripton').checked = script.on; $('scriptbody').hidden = !script.on;
  document.querySelectorAll('[data-seg]').forEach(b=>b.setAttribute('aria-pressed', String(S[b.dataset.seg]===b.dataset.v)));
  $('restartwrap').style.display = S.mode==='order' ? '' : 'none';
  $('restart').checked = S.restart; $('announce').checked = S.announce;
  ['paceMin','paceMax','ramp','rate','voiceVol','bellVol'].forEach(k=>{
    $(k).value = S[k];
    $('o-'+k).textContent = k.startsWith('pace') ? S[k].toFixed(1)+' s' : k==='ramp' ? S[k]+'%' : k==='rate' ? S[k].toFixed(2)+'\u00d7' : Math.round(S[k]*100)+'%';
  });
  $('map').innerHTML = [1,2,3,4,5,6].map(n=>`<b>${n}</b><input data-n="${n}" aria-label="Spoken name for punch ${n}" value="${esc(names[n])}">`).join('');
  paintCombos(); paintScript(); renderWorkouts(); paintProgress();
}

/* ---------- progress ---------- */
function paintProgress(){
  const now = new Date(), w = weekStats(log, now, S.goal);
  $('hello').textContent = now.getHours()<12 ? 'Good morning' : now.getHours()<18 ? 'Good afternoon' : 'Good evening';
  $('weekpct').textContent = w.pct + '%'; $('ring').style.setProperty('--p', w.pct);
  $('weeknote').textContent = !w.count ? 'No workouts yet' : w.count>=S.goal ? 'Goal reached' : `${S.goal-w.count} to go`;
  $('weekcount').textContent = `${w.count} of ${S.goal} workouts`;
  $('days').innerHTML = ['M','T','W','T','F','S','S'].map((d,i)=>
    `<li class="${w.days[i]?'on':''} ${i===w.today?'today':''}" aria-label="${w.days[i]?'trained':'no workout'}">${d}</li>`).join('');
  $('goal').value = S.goal;
  $('st-rounds').textContent = w.rounds; $('st-time').textContent = fmt(w.workSec); $('st-calls').textContent = w.calls;
  $('history').innerHTML = log.length ? log.slice(-20).reverse().map(e=>`<li><div class="wi"><b>${esc(e.name)}</b><span>${
    esc(new Date(e.at).toLocaleDateString(undefined,{weekday:'short', month:'short', day:'numeric'}))} \u00b7 ${+e.rounds} round${e.rounds===1?'':'s'} \u00b7 ${fmt(e.workSec)} \u00b7 ${+e.calls} calls</span></div></li>`).join('')
    : '<p class="empty">Finished workouts show up here.</p>';
}
/* bank the time spent in the current round before leaving it */
function bankRound(){
  const r = run; if (!r || r.phase!=='round') return;
  const done = r.total - Math.max(0, r.paused ? r.remain : r.phaseEnd-Date.now());
  r.workMs += Math.max(0, done); if (done>=10000) r.done++;
}
function record(){
  const r = run; if (!r || r.logged || r.workMs<30000) return;
  r.logged = true;
  const w = workouts.find(x=>x.id===activeId);
  log.push({at:Date.now(), name: w ? w.name : 'Quick workout', rounds:r.done, workSec:Math.round(r.workMs/1000), calls:r.calls});
  log = log.slice(-500); save(); paintProgress();
}

/* ---------- tabs ---------- */
function show(view){
  document.querySelectorAll('[data-view]').forEach(el=>{ el.hidden = el.dataset.view!==view; });
  document.querySelectorAll('.tabs button').forEach(b=> b.dataset.go===view ? b.setAttribute('aria-current','page') : b.removeAttribute('aria-current'));
  scrollTo(0,0); paintProgress();
}
function bindTabs(){
  document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.go)));
  document.querySelectorAll('[data-start]').forEach(b=>b.addEventListener('click', begin));
  $('goal').addEventListener('change', e=>{ S.goal = +e.target.value; save(); paintProgress(); });
}
function paintSummary(total = totalSeconds(S), on = combos.filter(c=>c.on).length){
  const what = script.on ? 'Round script on' : `${on} combo${on===1?'':'s'} in the mix`;
  $('subline').textContent = `${fmt(total)} of work and rest. ${what}, ${S.mode==='random'?'called at random':'called in list order'}.`;
}

/* ---------- round script ---------- */
const listInfo = l => { const r = parseList(l.text); const n = r.combos.length;
  return `${n} combo${n===1?'':'s'}` + (r.skipped ? `, ${r.skipped} line${r.skipped===1?'':'s'} not read` : ''); };
function paintScript(){
  $('scriptlists').innerHTML = script.lists.map(l=>`<div class="sl" data-l="${l.id}">
    <div class="sl-head"><input class="txt" data-f="name" maxlength="40" value="${esc(l.name)}" aria-label="List name">
    <button class="btn warn" type="button" data-rm>Remove</button></div>
    <textarea data-f="text" spellcheck="false" aria-label="Combos for ${esc(l.name)}" placeholder="1-2&#10;1-2-3-2">${esc(l.text)}</textarea>
    <p class="note" data-info>${listInfo(l)}</p></div>`).join('');
  paintRoundMap();
}
function paintRoundMap(){
  $('roundmap').innerHTML = Array.from({length:S.rounds},(_,i)=>`<div class="row"><label for="rm-${i}">Round ${i+1}</label>
    <select id="rm-${i}" data-r="${i}"><option value="">Main combo list</option>${script.lists.map(l=>
      `<option value="${l.id}" ${script.rounds[i]===l.id?'selected':''}>${esc(l.name)}</option>`).join('')}</select></div>`).join('');
}
function bindScript(){
  $('scripton').addEventListener('change', e=>{ script.on=e.target.checked; save(); paintSetup(); });
  $('addlist').addEventListener('click', ()=>{
    script.lists.push({id:newId(), name:`List ${script.lists.length+1}`, text:''}); save(); paintScript(); renderWorkouts();
  });
  $('scriptlists').addEventListener('input', e=>{
    const box = e.target.closest('[data-l]'), f = e.target.dataset.f; if(!box || !f) return;
    const l = script.lists.find(x=>x.id===box.dataset.l); if(!l) return;
    l[f] = e.target.value;
    box.querySelector('[data-info]').textContent = listInfo(l);
    if (f==='name') paintRoundMap();
    save(); renderWorkouts();
  });
  $('scriptlists').addEventListener('click', e=>{
    const b = e.target.closest('[data-rm]'); if(!b) return;
    if (b.dataset.armed!=='1'){ b.dataset.armed='1'; b.textContent='Sure?'; setTimeout(()=>{ b.dataset.armed='0'; b.textContent='Remove'; },3000); return; }
    const id = b.closest('[data-l]').dataset.l;
    script.lists = script.lists.filter(l=>l.id!==id);
    script.rounds = Array.from(script.rounds, r => r===id ? '' : (r||''));
    save(); paintScript(); renderWorkouts();
  });
  $('roundmap').addEventListener('change', e=>{
    const i = e.target.dataset.r; if(i===undefined) return;
    script.rounds[+i] = e.target.value; script.rounds = Array.from(script.rounds, r => r||'');
    save(); renderWorkouts();
  });
}
function paintCombos(){
  const groups = new Map();
  combos.forEach(c=>{ if(!groups.has(c.group)) groups.set(c.group,[]); groups.get(c.group).push(c); });
  const on = combos.filter(c=>c.on).length;
  $('comboinfo').textContent = combos.length ? `${on} of ${combos.length} on. Tick or untick whole groups or single combos.` : '';
  if (!combos.length){ $('combos').innerHTML = '<p class="empty">No combos yet. Add a list below.</p>'; return; }
  $('combos').innerHTML = [...groups].map(([g,list])=>{
    const n = list.filter(c=>c.on).length;
    return `<details class="grp" data-g="${esc(g)}" ${openGroups.has(g)?'open':''}><summary>
      <input type="checkbox" class="gon" aria-label="Use group ${esc(g)}" ${n===list.length?'checked':''} data-partial="${n>0&&n<list.length?1:0}">
      <span class="gname">${esc(g)}</span><span class="cnt">${n}/${list.length}</span></summary><ul>
      ${list.map(c=>`<li><label><input type="checkbox" data-id="${c.id}" ${c.on?'checked':''}>
        <span class="nt">${c.seq.map(t=>t.toUpperCase()).join('-')}</span>
        <span class="wd">${esc(wordsFor(c.seq,'names',names).join(', '))}</span></label>
        <button class="x" type="button" data-del="${c.id}" aria-label="Remove combo">\u00d7</button></li>`).join('')}
      </ul></details>`;
  }).join('');
  document.querySelectorAll('.gon').forEach(el=>{ el.indeterminate = el.dataset.partial === '1'; });
}

function bindSetup(){
  $('steppers').addEventListener('click', e=>{
    const b = e.target.closest('button[data-k]'); if(!b) return;
    const f = FIELDS.find(x=>x.k===b.dataset.k);
    setField(f.k, S[f.k] + f.step*(+b.dataset.d));
  });
  $('steppers').addEventListener('change', e=>{
    const k = e.target.dataset.k; if(!k) return;
    const f = FIELDS.find(x=>x.k===k);
    const v = f.type==='n' ? parseInt(e.target.value,10) : parseTime(e.target.value, f.plain);
    if (v==null || isNaN(v)){ toast('Enter a time like 3:00 or 1:30.'); paintSetup(); return; }
    setField(k, v);
  });
  $('steppers').addEventListener('focusin', e=>{ if(e.target.matches('input')) e.target.select(); });
  document.querySelectorAll('[data-seg]').forEach(b=>b.addEventListener('click',()=>{ S[b.dataset.seg]=b.dataset.v; save(); paintSetup(); }));
  $('restart').addEventListener('change',e=>{ S.restart=e.target.checked; save(); });
  $('announce').addEventListener('change',e=>{ S.announce=e.target.checked; save(); });
  ['paceMin','paceMax','ramp','rate','voiceVol','bellVol'].forEach(k=>$(k).addEventListener('input',e=>{
    S[k]=parseFloat(e.target.value);
    if(k==='paceMin' && S.paceMax<S.paceMin) S.paceMax=S.paceMin;
    if(k==='paceMax' && S.paceMin>S.paceMax) S.paceMin=S.paceMax;
    save(); paintSetup();
  }));
  $('voice').addEventListener('change',e=>{ S.voice=e.target.value; save(); });
  $('mix').addEventListener('change',e=>{ S.mix=e.target.checked; save(); setAudioSession(); });
  $('map').addEventListener('change',e=>{
    const n=e.target.dataset.n; if(!n) return;
    names[n] = e.target.value.trim().toLowerCase() || DEFAULT_NAMES[n]; save(); paintSetup();
  });
  $('resetnames').addEventListener('click',()=>{ names={...DEFAULT_NAMES}; save(); paintSetup(); });
  const cb = $('combos');
  cb.addEventListener('toggle', e=>{ const g=e.target.dataset.g; if(g===undefined) return; e.target.open ? openGroups.add(g) : openGroups.delete(g); }, true);
  cb.addEventListener('change', e=>{
    const t = e.target;
    if (t.dataset.id){ const c=combos.find(x=>x.id===t.dataset.id); if(c) c.on=t.checked; }
    else if (t.classList.contains('gon')){ const g=t.closest('details').dataset.g; combos.forEach(c=>{ if(c.group===g) c.on=t.checked; }); }
    else return;
    save(); paintSetup();
  });
  cb.addEventListener('click', e=>{
    const d = e.target.closest('[data-del]'); if(!d) return;
    combos = combos.filter(c=>c.id!==d.dataset.del); save(); paintSetup();
  });
  $('file').addEventListener('change', e=>{
    const f = e.target.files[0]; if(!f) return;
    lastFile = f.name.replace(/\.[^.]+$/,'').slice(0,40);
    const r = new FileReader();
    r.onload = ()=>{ $('paste').value = String(r.result||''); const n = parseList($('paste').value).combos.length; toast(`Loaded ${f.name}: ${n} combo${n===1?'':'s'} found. Tap Add or Replace.`); };
    r.onerror = ()=>toast('That file could not be read.');
    r.readAsText(f); e.target.value='';
  });
  $('add').addEventListener('click',()=>importList(false));
  $('replace').addEventListener('click',()=>importList(true));
  armable($('reset'),'Tap again to reset',()=>{ combos=starterCombos(); names={...DEFAULT_NAMES}; save(); paintSetup(); toast('Starter list restored.'); });
  $('testvoice').addEventListener('click',()=>{
    initAudio(); bell(1);
    const p = combos.filter(c=>c.on); const c = p.length ? p[Math.floor(Math.random()*p.length)] : {seq:['1','2']};
    setTimeout(()=>speak(wordsFor(c.seq,S.style,names).join(', ')), 900);
  });
  $('start').addEventListener('click', begin);
}
function armable(btn, armedText, fn){
  const base = btn.textContent; let t;
  btn.addEventListener('click',()=>{
    if (btn.dataset.armed==='1'){ clearTimeout(t); btn.dataset.armed='0'; btn.textContent=base; fn(); return; }
    btn.dataset.armed='1'; btn.textContent=armedText; t=setTimeout(()=>{ btn.dataset.armed='0'; btn.textContent=base; },3000);
  });
}
function importList(replace){
  const txt = $('paste').value;
  if (!txt.trim()){ toast('Paste a list or choose a file first.'); return; }
  const r = parseList(txt);
  Object.keys(r.legend).forEach(k=>{ names[k]=r.legend[k]; });
  if (!r.combos.length && !Object.keys(r.legend).length){ toast('No combos found. Write them like 1-2-3-2, one per line.'); return; }
  const fresh = r.combos.map(c=>({id:newId(), seq:c.seq, group:c.group, on:true}));
  if (replace){ combos = fresh.filter(dedupe()); }
  else {
    const seen = new Set(combos.map(c=>c.seq.join('-'))); const keep = fresh.filter(dedupe(seen));
    combos = combos.concat(keep);
  }
  if (replace && fresh.length) openGroups = new Set([fresh[0].group]);
  save(); paintSetup(); $('paste').value='';
  toast(`${replace?'Replaced with':'Added'} ${r.combos.length} combo${r.combos.length===1?'':'s'}.` + (r.skipped?` Skipped ${r.skipped} line${r.skipped===1?'':'s'} I could not read.`:''));
}

/* ---------- saved workouts ---------- */
const pickS = src => Object.fromEntries(WKEYS.map(k=>[k, src[k]]));
const copyCombos = list => list.map(c=>({id:c.id, seq:[...c.seq], group:c.group, on:c.on}));
const copyScript = sc => cleanScript(sc, newId);
const snapOf = (s, list, n, sc) => JSON.stringify({s:WKEYS.map(k=>s[k]), c:list.map(c=>[c.seq.join('-'),c.group,c.on]), n:[1,2,3,4,5,6].map(i=>n[i]), sc:copyScript(sc)});
function uniqueName(base){
  let name = base, i = 2; const has = n => workouts.some(w=>w.name.toLowerCase()===n.toLowerCase());
  while (has(name)) name = base + ' ' + (i++);
  return name;
}
function loadWorkout(id){
  const w = workouts.find(x=>x.id===id); if(!w) return;
  S = {...S, ...w.S}; combos = copyCombos(w.combos); names = {...DEFAULT_NAMES, ...w.names}; script = copyScript(w.script); activeId = w.id;
  openGroups = new Set(combos.length ? [combos[0].group] : []);
  save(); paintSetup(); toast(`Loaded ${w.name}.`);
}
function renderWorkouts(){
  const act = workouts.find(w=>w.id===activeId);
  const dirty = !!act && snapOf(act.S, act.combos, act.names, act.script) !== snapOf(S, combos, names, script);
  $('wstatus').textContent = !workouts.length ? 'Nothing saved yet. Set things up, name it here, and save.'
    : !act ? 'Current setup is not saved to a workout.'
    : dirty ? `Working on ${act.name} with unsaved changes.` : `Loaded: ${act.name}.`;
  $('wupdate').hidden = !dirty; if (act) $('wupdate').textContent = 'Update ' + act.name;
  $('wlist').innerHTML = workouts.map(w=>{
    const meta = `${w.S.rounds} \u00d7 ${fmt(w.S.roundSec)} \u00b7 rest ${fmt(w.S.restSec)} \u00b7 ${w.combos.filter(c=>c.on).length} combos \u00b7 ${w.S.mode==='order'?'in order':'random'}${w.script&&w.script.on?' \u00b7 round script':''}`;
    return `<li class="${w.id===activeId?'cur':''}"><div class="wi"><b>${esc(w.name)}</b><span>${esc(meta)}</span></div>
      <button class="btn" type="button" data-load="${w.id}">Load</button>
      <button class="btn del" type="button" data-wdel="${w.id}" ${armedDel===w.id?'data-armed="1"':''} aria-label="Delete ${esc(w.name)}">${armedDel===w.id?'Delete?':'\u00d7'}</button></li>`;
  }).join('');
}
function bindWorkouts(){
  $('wlist').addEventListener('click', e=>{
    const l = e.target.closest('[data-load]'); if (l){ loadWorkout(l.dataset.load); return; }
    const d = e.target.closest('[data-wdel]'); if(!d) return;
    const id = d.dataset.wdel;
    if (armedDel === id){
      clearTimeout(armedT); armedDel = null; const w = workouts.find(x=>x.id===id);
      workouts = workouts.filter(x=>x.id!==id); if (activeId===id) activeId = null;
      save(); renderWorkouts(); toast(`Deleted ${w ? w.name : 'workout'}.`);
    } else {
      armedDel = id; renderWorkouts(); clearTimeout(armedT); armedT = setTimeout(()=>{ armedDel=null; renderWorkouts(); }, 3000);
    }
  });
  $('wsave').addEventListener('click', ()=>{
    const name = $('wname').value.trim();
    if (!name){ toast('Type a name for this workout first.'); $('wname').focus(); return; }
    if (workouts.some(w=>w.name.toLowerCase()===name.toLowerCase())){ toast('That name is taken. Pick another, or load it and use Update.'); return; }
    const w = {id:newId(), name, S:pickS(S), combos:copyCombos(combos), names:{...names}, script:copyScript(script)};
    workouts.push(w); activeId = w.id; $('wname').value=''; save(); renderWorkouts(); toast(`Saved ${name}.`);
  });
  $('wupdate').addEventListener('click', ()=>{
    const w = workouts.find(x=>x.id===activeId); if(!w) return;
    w.S = pickS(S); w.combos = copyCombos(combos); w.names = {...names}; w.script = copyScript(script); save(); renderWorkouts(); toast(`Updated ${w.name}.`);
  });
  $('importnew').addEventListener('click', ()=>{
    const txt = $('paste').value;
    if (!txt.trim()){ toast('Paste a list or choose a file first.'); return; }
    const r = parseList(txt);
    if (!r.combos.length){ toast('No combos found. Write them like 1-2-3-2, one per line.'); return; }
    const n2 = {...DEFAULT_NAMES, ...r.legend};
    const list = r.combos.map(c=>({id:newId(), seq:c.seq, group:c.group, on:true})).filter(dedupe());
    const name = uniqueName($('wname').value.trim() || lastFile || 'Imported workout');
    const w = {id:newId(), name, S:pickS(S), combos:list, names:n2, script:emptyScript()};
    workouts.push(w); $('wname').value=''; $('paste').value=''; lastFile='';
    loadWorkout(w.id); toast(`Saved ${name} with ${list.length} combo${list.length===1?'':'s'}.` + (r.skipped?` Skipped ${r.skipped} line${r.skipped===1?'':'s'} I could not read.`:''));
  });
  $('export').addEventListener('click', exportAll);
  $('importfile').addEventListener('change', async e=>{
    const f = e.target.files[0]; e.target.value=''; if(!f) return;
    try {
      const m = mergeWorkouts(workouts, readExport(await f.text(), newId), newId);
      workouts = m.workouts; save(); renderWorkouts();
      toast(`Imported ${m.added} workout${m.added===1?'':'s'}.` + (m.same?` ${m.same} already here.`:''));
    } catch(err){ toast(err.message); }
  });
  $('copylist').addEventListener('click', async ()=>{
    const g = new Map(); combos.forEach(c=>{ if(!g.has(c.group)) g.set(c.group,[]); g.get(c.group).push(c.seq.map(t=>t.toUpperCase()).join('-')); });
    const text = [...g].map(([n,l])=>n+'\n'+l.join('\n')).join('\n\n');
    try { await navigator.clipboard.writeText(text); toast('List copied. Paste it anywhere to keep or share it.'); }
    catch(e){ $('paste').value = text; toast('Could not copy. The list is in the text box below instead.'); }
  });
}

async function exportAll(){
  if (!workouts.length){ toast('Save a workout first, then export.'); return; }
  const day = new Date().toISOString().slice(0,10);
  const file = new File([exportData(workouts, new Date().toISOString())], `bag-workouts-${day}.json`, {type:'application/json'});
  // the share sheet is the reliable way to save a file from a home screen app on iPhone
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({files:[file]})){
    try { await navigator.share({files:[file]}); return; }
    catch(e){ if (e.name==='AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 10000);
  toast(`Exported ${workouts.length} workout${workouts.length===1?'':'s'}.`);
}

/* ---------- audio ---------- */
let ctx = null, voices = [], staleAudio = false;
/* iPhone: 'playback' sounds with the silent switch on; 'ambient' mixes with music playing on the phone */
function setAudioSession(){ try { if (navigator.audioSession) navigator.audioSession.type = S.mix ? 'ambient' : 'playback'; } catch(e){} }
function initAudio(){
  try {
    setAudioSession();
    // after headphones are plugged or pulled, or an interruption, iOS can leave a context silent: start a fresh one
    if (ctx && (ctx.state==='closed' || staleAudio)){ ctx.close().catch(()=>{}); ctx = null; }
    staleAudio = false;
    if (!ctx) ctx = new (window.AudioContext||window.webkitAudioContext)();
    if (ctx.state!=='running') ctx.resume().catch(()=>{});
  } catch(e){}
}
/* run fn once the context is running; a bell that could not start within 1.5s is dropped, not played late */
function withAudio(fn){
  if (!ctx) return;
  if (ctx.state==='running'){ fn(); return; }
  const asked = Date.now();
  ctx.resume().then(()=>{ if (Date.now()-asked<1500) fn(); }).catch(()=>{});
}
let speechUnlocked = false, unlocking = false;
/* iOS only allows sound and speech that start from a tap */
function unlockAll(){
  initAudio();
  try { const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1,1,22050); b.connect(ctx.destination); b.start(0); } catch(e){}
  if (speechUnlocked || unlocking || speaking || !('speechSynthesis' in window)) return;
  unlocking = true;
  try {
    const u = new SpeechSynthesisUtterance(' '); u.volume = 0;
    u.onstart = ()=>{ speechUnlocked = true; };
    u.onend = ()=>{ speechUnlocked = true; unlocking = false; };
    u.onerror = ()=>{ unlocking = false; };
    speechSynthesis.speak(u); setTimeout(()=>{ unlocking = false; }, 600);
    if (!voices.length) loadVoices();
  } catch(e){ unlocking = false; }
}
function tone(freq, t0, dur, vol, type){
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type||'sine'; o.frequency.value = freq; o.connect(g); g.connect(ctx.destination);
  g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(Math.max(vol,0.0002),t0+0.006);
  g.gain.exponentialRampToValueAtTime(0.0001,t0+dur); o.start(t0); o.stop(t0+dur+0.05);
}
function bell(times){
  if(S.bellVol<=0) return;
  withAudio(()=>{
    const base = 700;
    for (let i=0;i<times;i++){
      const t = ctx.currentTime + 0.02 + i*0.42;
      [[1,1],[2.76,.5],[5.4,.28],[8.93,.14]].forEach(([m,a])=>tone(base*m, t, i===times-1 ? 2.2/m**0.3 : 0.9, 0.5*a*S.bellVol));
    }
  });
}
function clack(n){
  if(S.bellVol<=0) return;
  withAudio(()=>{ for (let i=0;i<n;i++) tone(1500, ctx.currentTime+0.02+i*0.16, 0.07, 0.35*S.bellVol, 'square'); });
}
function loadVoices(){
  if (!('speechSynthesis' in window)) return;
  const all = speechSynthesis.getVoices();
  voices = all.filter(v=>/^en/i.test(v.lang)); if(!voices.length) voices = all;
  $('voice').innerHTML = '<option value="">Phone default</option>' + voices.map(v=>`<option value="${esc(v.voiceURI)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('');
  $('voice').value = voices.some(v=>v.voiceURI===S.voice) ? S.voice : '';
}
/* One utterance at a time, with a watchdog: Safari can stall its queue and never report the end. */
let cancelledAt = 0;
let speaking = null; // holding the utterance also stops Safari discarding it before its events fire
function dropJob(){
  if (!speaking) return false;
  clearTimeout(speaking.delay); clearTimeout(speaking.retry); clearTimeout(speaking.guard);
  speaking = null; return true;
}
function stopSpeech(){
  const had = dropJob();
  // leave the silent unlock utterance alone: cancelling it can undo the unlock
  try { if (had || (!unlocking && (speechSynthesis.speaking || speechSynthesis.pending))) { speechSynthesis.cancel(); cancelledAt = Date.now(); } } catch(e){}
}
function speak(text, onend){
  if (!('speechSynthesis' in window)){ if(onend) setTimeout(onend,1200); return; }
  const synth = speechSynthesis;
  // Safari drops a speak() that follows cancel() straight away, so wait a moment after clearing the queue
  if (speaking || (!unlocking && (synth.speaking || synth.pending))) stopSpeech();
  const busy = Date.now() - cancelledAt < 120;
  const job = speaking = {};
  const done = ()=>{ if (speaking!==job) return; dropJob(); if (onend) onend(); };
  const say = ()=>{
    const u = job.u = new SpeechSynthesisUtterance(text);
    const v = voices.find(x=>x.voiceURI===S.voice); if (v){ u.voice=v; u.lang=v.lang; }
    u.rate = S.rate; u.volume = S.voiceVol;
    u.onstart = ()=>{ job.started = true; speechUnlocked = true; };
    u.onend = u.onerror = ()=>{ if (job.u===u) done(); };
    try { if (synth.paused) synth.resume(); synth.speak(u); } catch(e){ done(); }
  };
  const lasts = 1500 + text.length*100/S.rate;
  job.guard = setTimeout(()=>{ try { synth.cancel(); } catch(e){} done(); }, lasts + 3000);
  job.retry = setTimeout(()=>{ // never started: clear the stuck queue and try once more
    if (speaking!==job || job.started || synth.speaking) return;
    job.u = null; try { synth.cancel(); } catch(e){}
    job.delay = setTimeout(say, 120);
  }, 2000);
  if (busy) job.delay = setTimeout(say, 120); else say();
}

/* ---------- workout ---------- */
let run = null, ticker = null, wake = null, decks = {};
const rand = (a,b) => a + Math.random()*(b-a);
const pool = () => combos.filter(c=>c.on);

/* the combos for one round: its script list if it has one, otherwise the ticked main list */
function roundPool(round){
  const l = listForRound(script, round);
  if (!l) return {key:'main', name:'', combos:pool()};
  return {key:l.id, name:l.name, combos:parseList(l.text).combos.map((c,i)=>({id:l.id+':'+i, seq:c.seq}))};
}
const deck = key => decks[key] || (decks[key] = {bag:[], idx:0, last:null});
function nextCombo(){
  const {key, combos:p} = roundPool(run.round); if(!p.length) return null;
  const d = deck(key);
  if (S.mode==='order') return p[d.idx++ % p.length];
  if (!d.bag.length){
    d.bag = p.map(c=>c.id);
    for (let i=d.bag.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [d.bag[i],d.bag[j]]=[d.bag[j],d.bag[i]]; }
    if (d.bag.length>1 && d.bag[0]===d.last){ [d.bag[0],d.bag[d.bag.length-1]]=[d.bag[d.bag.length-1],d.bag[0]]; }
  }
  d.last = d.bag.shift(); return p.find(c=>c.id===d.last);
}
async function getWake(){
  try { if ('wakeLock' in navigator){ wake = await navigator.wakeLock.request('screen'); } } catch(e){}
}

function begin(){
  for (let n=1; n<=S.rounds; n++){
    const p = roundPool(n);
    if (!p.combos.length){ toast(p.name ? `Round ${n} uses "${p.name}", which has no combos.` : 'Turn on at least one combo first.'); return; }
  }
  initAudio();
  decks = {};
  run = {phase:'ready', round:1, phaseEnd:0, total:0, paused:false, remain:0, nextCallAt:0, callBusy:false, tok:0, lastSec:null, cur:null, workMs:0, done:0, calls:0, logged:false};
  $('run').hidden = false; document.body.style.overflow='hidden';
  getWake();
  const first = firstPhase(S);
  enter(first.phase, first.round);
  clearInterval(ticker); ticker = setInterval(tick, 150);
}
function enter(phase, round){
  const r = run; r.tok++; r.callBusy=false; stopSpeech();
  r.phase=phase; r.round=round; r.lastSec=null; r.cur=null;
  r.total = phaseSeconds(phase, S)*1000; r.phaseEnd = Date.now()+r.total;
  const tok = r.tok, guard = fn => () => { if (run && run.tok===tok && !run.paused) fn(); };
  if (phase==='ready'){ if(S.announce) speak('Get ready'); }
  if (phase==='round'){
    bell(1);
    const p = roundPool(round);
    if (S.mode==='order' && S.restart) deck(p.key).idx = 0;
    const title = round===S.rounds && S.rounds>1 ? 'Final round' : 'Round '+round;
    if (S.announce) setTimeout(guard(()=>speak(p.name ? `${title}. ${p.name}.` : title)), 700);
    r.nextCallAt = Date.now() + (S.announce ? 2800 : 1500);
  }
  if (phase==='rest'){ bell(3); if(S.announce) setTimeout(guard(()=>speak('Rest. Round '+(round+1)+' next.')), 1500); }
  paint(); paintTime(r.total);
}
function advance(){
  bankRound();
  const n = nextPhase(run, S);
  if (n.phase==='done') finish(); else enter(n.phase, n.round);
}
function finish(){
  const r = run; r.tok++; stopSpeech(); r.phase='done'; r.cur=null;
  clearInterval(ticker); bell(3); record();
  setTimeout(()=>{ if(run && run.phase==='done') speak('Workout complete. Nice work.'); }, 1500);
  try { wake && wake.release(); } catch(e){}
  paint();
}
function tick(){
  const r = run; if(!r || r.paused || r.phase==='done') return;
  const now = Date.now(), left = r.phaseEnd-now;
  if (left<=0){ advance(); return; }
  const sec = Math.ceil(left/1000);
  if (sec!==r.lastSec){ r.lastSec=sec; const n = clacksFor(r.phase, sec, S); if (n) clack(n); }
  if (r.phase==='round') maybeCall(now,left);
  paintTime(left);
}
function maybeCall(now,left){
  const r = run;
  if (r.callBusy || speaking || now<r.nextCallAt || left<2500) return;
  const c = nextCombo(); if(!c) return;
  r.cur=c; r.callBusy=true; r.calls++; paintCall();
  const tok = r.tok;
  speak(wordsFor(c.seq,S.style,names).join(', '), ()=>{
    if (!run || run.tok!==tok) return;
    run.callBusy=false; run.nextCallAt = Date.now() + callGap(S, run.round, Math.random())*1000;
  });
}
function togglePause(){
  const r = run; if(!r || r.phase==='done') return;
  r.tok++; r.callBusy=false;
  if (r.paused){ initAudio(); r.paused=false; r.phaseEnd=Date.now()+r.remain; r.nextCallAt=Date.now()+1500; }
  else { r.paused=true; r.remain=r.phaseEnd-Date.now(); stopSpeech(); }
  paint();
}
function endWorkout(){
  if (run && run.phase!=='done'){ bankRound(); record(); }
  clearInterval(ticker); stopSpeech();
  try { wake && wake.release(); } catch(e){}
  run=null; $('run').hidden=true; document.body.style.overflow='';
}

/* ---------- run screen painting ---------- */
function paint(){
  const r = run, el = $('run'); el.dataset.phase = r.phase;
  const label = {ready:'Get ready', round:'Fight', rest:'Rest', done:'Done'}[r.phase];
  $('r-phase').textContent = r.paused ? 'Paused' : label;
  $('r-round').textContent = r.phase==='done' ? '' : (r.phase==='ready' ? `${S.rounds} rounds` : `Round ${r.round} of ${S.rounds}`);
  $('r-dots').innerHTML = Array.from({length:S.rounds},(_,i)=>{
    const n=i+1, cls = r.phase==='done'||n<r.round||(r.phase==='rest'&&n===r.round) ? 'd' : (n===r.round&&r.phase==='round' ? 'n' : '');
    return `<i class="${cls}"></i>`;
  }).join('');
  $('r-pause').textContent = r.phase==='done' ? 'Close' : (r.paused ? 'Resume' : 'Pause');
  $('r-skip').style.visibility = r.phase==='done' ? 'hidden' : 'visible';
  $('r-end').style.visibility = r.phase==='done' ? 'hidden' : 'visible';
  $('r-time').style.display = r.phase==='done' ? 'none' : '';
  document.querySelector('.r-bar').style.visibility = r.phase==='done' ? 'hidden' : 'visible';
  paintCall();
}
function paintCall(){
  const r = run, box = $('r-call');
  if (r.phase==='done'){ box.innerHTML = `<div class="r-msg">${S.rounds} round${S.rounds===1?'':'s'} done</div>`; return; }
  if (r.phase==='ready'){ box.innerHTML = '<div class="r-msg">Gloves on</div>'; return; }
  const listLine = n => { const l = listForRound(script, n); return l ? `<div class="r-list">${esc(l.name)}</div>` : ''; };
  if (r.phase==='rest'){ box.innerHTML = `<div class="r-msg">Round ${r.round+1} next</div>${listLine(r.round+1)}`; return; }
  if (!r.cur){ box.innerHTML = `<div class="r-msg">Stay loose</div>${listLine(r.round)}`; return; }
  const seq = r.cur.seq, units = seq.reduce((a,t)=>a+(DEF.includes(t)?2.4:1),0);
  const size = `min(150px, 24vw, ${Math.floor(880/units)/10}vw)`;
  box.innerHTML = `<div class="seqs" style="font-size:${size}">${seq.map(t=> DEF.includes(t) ? `<span class="df">${t}</span>` : `<span class="${t.endsWith('b')?'bd':''}">${t[0]}</span>`).join('')}</div>
    <div class="words">${esc(wordsFor(seq,'names',names).join(' \u00b7 '))}</div>${listLine(r.round)}`;
}
function paintTime(left){
  const r = run; if(!r) return;
  $('r-time').textContent = fmt(Math.max(0, Math.ceil(left/1000)));
  $('r-fill').style.width = r.total ? (100*(1-Math.max(0,left)/r.total)).toFixed(1)+'%' : '0%';
}

/* everything above is definitions; the app only starts in a browser page (tests load this file without one) */
if (typeof document !== 'undefined' && document.getElementById('run')){
/* ---------- boot ---------- */
buildSteppers(); loadState(); bindSetup(); bindWorkouts(); bindScript(); bindTabs(); paintSetup(); loadVoices();
// Safari can load voices late without saying so
[250, 1000, 3000].forEach(ms=>setTimeout(()=>{ if(!voices.length) loadVoices(); }, ms));
// 'click' only: a scroll also ends in touchend, but iPhone does not count it as a tap
['click','keydown'].forEach(type=>document.addEventListener(type, ()=>{
  if (!speechUnlocked || !ctx || ctx.state!=='running' || staleAudio) unlockAll();
}, true));
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener){
  navigator.mediaDevices.addEventListener('devicechange', ()=>{ staleAudio = true; });
}
document.addEventListener('visibilitychange',()=>{
  if (document.visibilityState!=='visible') return;
  if (ctx && ctx.state!=='running'){ staleAudio = true; ctx.resume().catch(()=>{}); }
  try { if ('speechSynthesis' in window && speechSynthesis.paused) speechSynthesis.resume(); } catch(e){}
  if (run && run.phase!=='done') getWake();
});
if ('serviceWorker' in navigator && window.isSecureContext){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }
if (navigator.storage && navigator.storage.persist){ navigator.storage.persist().catch(()=>{}); }
if ('speechSynthesis' in window){ speechSynthesis.onvoiceschanged = loadVoices; } else { $('nospeech').hidden = false; }
$('r-pause').addEventListener('click',()=>{ if(run && run.phase==='done') endWorkout(); else togglePause(); });
$('r-skip').addEventListener('click',()=>{ if(run && !run.paused && run.phase!=='done') advance(); });
(function(){ const b=$('r-end'); let t; b.addEventListener('click',()=>{
  if (b.dataset.armed==='1'){ clearTimeout(t); b.dataset.armed='0'; b.textContent='End'; endWorkout(); return; }
  b.dataset.armed='1'; b.textContent='Sure?'; t=setTimeout(()=>{ b.dataset.armed='0'; b.textContent='End'; },2500);
}); })();
}
