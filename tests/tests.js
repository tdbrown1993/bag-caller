/* Tests for the combo list parser, timer logic, round script and workout files.
   Run in Terminal with tests/run.sh, or open tests/index.html in a browser. */
const results = [];
function test(name, fn){ try { fn(); results.push({name, ok:true}); } catch(e){ results.push({name, ok:false, error:String(e.message||e)}); } }
function eq(a, b){ const x = JSON.stringify(a), y = JSON.stringify(b); if (x!==y) throw new Error('expected '+y+' but got '+x); }
function throws(fn){ try { fn(); } catch(e){ return; } throw new Error('expected an error'); }
let n = 0; const id = () => 'n' + (++n);
const seqs = text => parseList(text).combos.map(c=>c.seq.join('-'));
const T = {...cleanSettings({}), rounds:3, roundSec:180, restSec:60, readySec:10};

/* parser */
test('reads dashes, spaces, commas and unicode dashes', ()=> eq(seqs('1-2-3-2\n1 2\n1,2,3\n1\u20132'), ['1-2-3-2','1-2','1-2-3','1-2']));
test('splits run-together digits', ()=> eq(seqs('1232'), ['1-2-3-2']));
test('reads body shots and defense words', ()=> eq(seqs('Slip-1-2b-Roll-3'), ['slip-1-2b-roll-3']));
test('uses headings as group names', ()=> eq(parseList('Jab work:\n1-1\n## Power\n2-3').combos.map(c=>c.group), ['Jab work','Power']));
test('ignores bracketed notes and bullets', ()=> eq(seqs('\u2022 1-2 (the classic)\n- 3-2 [finish low]'), ['1-2','3-2']));
test('takes the first CSV cell', ()=> eq(seqs('1-2,basic,easy'), ['1-2']));
test('reads a legend line', ()=> eq(parseList('1 = stiff jab, 2 = straight right').legend, {1:'stiff jab', 2:'straight right'}));
test('counts sentences as skipped', ()=> { const r = parseList('Keep your guard up.\n1-2'); eq([r.skipped, r.combos.length], [1,1]); });
test('rejects punches outside 1 to 6', ()=> eq(parseNotation('7-8'), null));
test('rejects more than 16 moves', ()=> eq(parseNotation(Array(17).fill('1').join('-')), null));
test('empty text gives nothing', ()=> eq(parseList('').combos, []));
test('starter list parses with no skipped lines', ()=> eq(parseList(STARTER).skipped, 0));

/* spoken words */
test('says names with body in the middle', ()=> eq(wordsFor(['1b','3b'],'names',DEFAULT_NAMES), ['body jab','lead body hook']));
test('says numbers and keeps defense words', ()=> eq(wordsFor(['1','slip','2b'],'numbers',DEFAULT_NAMES), ['one','slip','body two']));

/* timer */
test('formats and reads times', ()=> eq([fmt(180), fmt(5), parseTime('1:30'), parseTime('3'), parseTime('45','s'), parseTime('x')], ['3:00','0:05',90,180,45,null]));
test('total time leaves out rest after the last round', ()=> eq(totalSeconds(T), 660));
test('walks ready, rounds, rests, done', ()=> {
  const seen = []; let p = firstPhase(T);
  while (p.phase!=='done' && seen.length<20){ seen.push(p.phase+p.round); p = nextPhase(p, T); }
  eq(seen, ['ready1','round1','rest1','round2','rest2','round3']);
});
test('no get ready or rest when set to zero', ()=> {
  const s = {...T, readySec:0, restSec:0};
  eq([firstPhase(s), nextPhase({phase:'round', round:1}, s)], [{phase:'round',round:1},{phase:'round',round:2}]);
});
test('phase lengths follow the settings', ()=> eq(['ready','round','rest','done'].map(p=>phaseSeconds(p,T)), [10,180,60,0]));
test('warning clacks', ()=> eq([clacksFor('round',10,T), clacksFor('round',9,T), clacksFor('rest',3,T), clacksFor('ready',4,T), clacksFor('round',10,{...T,roundSec:15})], [2,0,1,0,0]));
test('pauses shrink in later rounds', ()=> {
  const s = {...T, paceMin:4, paceMax:4, ramp:25};
  eq([callGap(s,1,0.5), callGap(s,3,0.5), callGap({...s, rounds:1},1,0.5)], [4,3,4]);
});
test('pause never drops below 0.8s', ()=> eq(callGap({...T, paceMin:1, paceMax:1, ramp:40}, 3, 0), 0.8));

/* round script */
const SCRIPT = {on:true, lists:[{id:'a',name:'Warm-up',text:'1-2'},{id:'b',name:'Power',text:'3-2'}], rounds:['a','b','b','']};
test('each round gets its list and a list can repeat', ()=> eq([1,2,3,4,5].map(r=>(listForRound(SCRIPT,r)||{}).name || null), ['Warm-up','Power','Power',null,null]));
test('script switched off uses the main list', ()=> eq(listForRound({...SCRIPT, on:false}, 1), null));

/* export and import */
const workout = cleanWorkout({id:'w1', name:'Tuesday', S:{rounds:4}, combos:[{id:'c1', seq:['1','2'], group:'G', on:true}], script:SCRIPT}, id);
test('export then import keeps the workout', ()=> eq(readExport(exportData([workout],'now'), id), [workout]));
test('importing twice adds nothing', ()=> { const m = mergeWorkouts([workout], [workout], id); eq([m.added, m.same, m.workouts.length], [0,1,1]); });
test('a different workout with the same name is kept beside the old one', ()=> {
  const changed = {...workout, S:{...workout.S, rounds:9}};
  const m = mergeWorkouts([workout], [changed], id);
  eq(m.workouts.map(w=>[w.name, w.S.rounds]), [['Tuesday',4],['Tuesday 2',9]]);
  if (m.workouts[0].id===m.workouts[1].id) throw new Error('ids collide');
  eq(mergeWorkouts(m.workouts, [changed], id).added, 0);
});
test('rejects files that are not exports', ()=> { throws(()=>readExport('nope', id)); throws(()=>readExport('{"workouts":[]}', id)); });
test('cleans unsafe values from a file', ()=> {
  const w = cleanWorkout({id:'"><img>', name:'x', S:{rounds:999, mode:'??'}, combos:[{id:'"<', seq:['1','9']}, {id:'"<', seq:['2']}]}, id);
  eq([/^n\d+$/.test(w.id), w.S.rounds, w.S.mode, w.combos.length, /^n\d+$/.test(w.combos[0].id)], [true,30,'random',1,true]);
});

/* history */
const at = (d,h=12) => new Date(2026,11,d,h).getTime(); // 21 Dec 2026 is a Monday
test('week totals run Monday to Sunday', ()=> {
  const L = [{at:at(20),rounds:9,workSec:900,calls:50}, {at:at(21),rounds:3,workSec:540,calls:40}, {at:at(21,18),rounds:1,workSec:60,calls:5}, {at:at(27),rounds:2,workSec:360,calls:20}, {at:at(28),rounds:9,workSec:900,calls:9}];
  const w = weekStats(L, new Date(2026,11,23), 4);
  eq([w.count, w.rounds, w.workSec, w.calls, w.pct, w.today, w.days], [3,6,960,65,75,2,[true,false,false,false,false,false,true]]);
});
test('weekly progress stops at 100%', ()=> eq(weekStats([{at:at(21)},{at:at(22)}], new Date(2026,11,22), 1).pct, 100));
