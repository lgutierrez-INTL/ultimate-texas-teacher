import { chips, MAX_BANK, DEFAULT_BANK, stages, types, blindOdds, tripsOdds, actionSets, actionName, fullDeck, suit, bit, pip, cardName, visible, dealNine, UNIT, category, score, masks, evaluate, handName, bestFive, settle, advancedDecision, practiceCopy } from './rules.mjs';
import { correct, recommended, gradedSteps, stats, career, trainingSet } from './training.mjs';
import { homeView, trainingView, handReward } from './training-view.js';
import { icon, spade, money, signed, tone, pct, pad, timeFmt, exactFmt, chip, back, face, miniature, idButton, topButton, escapeText } from './ui.js';
import { accountRequest, accountError, usePasskey } from './passkeys.js';

const $ = id => document.getElementById(id);
const unseen=known=>fullDeck.filter(c=>!known.includes(c));
// Compare both Play sizes against every possible dealer pair on a completed board.
function dealerOutcomes(p,board,free){
  const pv=evaluate(p.concat(board)), s=masks(board), odds=blindOdds[category(pv)];
  let w=0,l=0,q=0;
  for(let i=0;i<free.length-1;i++){
    const a=free[i];
    s[suit[a]]|=bit[a];
    for(let j=i+1;j<free.length;j++){
      const b=free[j];
      s[suit[b]]|=bit[b];
      const dv=score(s);
      s[suit[b]]^=bit[b];
      if(pv>dv){w++; if(dv>=UNIT) q++;}
      if(pv<dv){l++; if(dv>=UNIT) q--;}
    }
    s[suit[a]]^=bit[a];
  }
  const n=free.length*(free.length-1)/2, one=w*(1+odds)-2*l+q;
  return {one,two:one+w-l,n,w,l};
}
function riverEV(p,board){
  const v=dealerOutcomes(p,board,unseen(p.concat(board)));
  return {ev:[-2,v.one/v.n],n:v.n,w:v.w,l:v.l};
}
async function flopEV(p,flop){
  const free=unseen(p.concat(flop));
  let check=0, raise=0, n=0, w=0, l=0, last=performance.now();
  for(let i=0;i<free.length-1;i++) for(let j=i+1;j<free.length;j++){
    const v=dealerOutcomes(p,flop.concat(free[i],free[j]),free.filter((_,k)=>k!==i && k!==j));
    // After checking, the player can decide again with both remaining community cards visible.
    check+=Math.max(-2*v.n,v.one);
    raise+=v.two; n+=v.n; w+=v.w; l+=v.l;
    if(performance.now()-last>14){
      await new Promise(resolve=>setTimeout(resolve,0));
      last=performance.now();
    }
  }
  return {ev:[check/n,raise/n],n,w,l};
}
function regradedNote(hands){
  return hands.some(h=>h.steps.some(d=>!d.rule_id))?
    '<small class="regraded">Las decisiones anteriores se recalificaron con la estrategia avanzada. Tus jugadas, pagos y saldo no cambian.</small>':'';
}
const amount=h=>h.ante*2+h.trips;
const invested=h=>amount(h)+(h.result?Math.max(h.result.play,0)*h.ante:0);
const STORE='mesanorte.uth.v1';
const fresh=(initial=DEFAULT_BANK)=>({initial,created:Date.now(),ante:100,trips:0,sound:false,showLast:false,refills:[],hands:[],active:null});
let sessions=[fresh()], db=sessions[0], cache=null, blocked=false, volatile=false;
let account=null;
const sessionNo=()=>sessions.indexOf(db)+1;
const validBank=n=>Number.isInteger(n)&&n>=1&&n<=MAX_BANK;
function warn(text){$('warning').hidden=false;$('warning').textContent=text;}
try {
  cache=localStorage.getItem(STORE);
  if(cache!==null){
    const read=JSON.parse(cache);
    // The original single-table save becomes session 1, including any hand in progress.
    const saved=read.sessions===undefined?[{...read,initial:10000,created:read.hands?.[0]?.time||read.refills?.[0]?.time||Date.now()}]:read.sessions;
    const selected=read.sessions===undefined?0:read.selected;
    if(!Array.isArray(saved)||!Number.isInteger(selected)||!saved[selected]||!saved.every(s=>s&&validBank(s.initial)&&Number.isFinite(s.created)&&Array.isArray(s.hands)&&Array.isArray(s.refills)&&chips.includes(s.ante)&&[0,...chips].includes(s.trips))) throw Error('Datos de mesa no válidos.');
    sessions=saved;db=sessions[selected];
  }
} catch(e){
  volatile=true;
  warn('No se pudo cargar el guardado local. Esta sesión es temporal; exporta tu historial antes de cerrar. '+e.message);
}
function save(){
  if(account){queueSync();return;}
  if(volatile||blocked)return;
  try{
    if(localStorage.getItem(STORE)!==cache){
      blocked=true;warn('La mesa cambió en otra pestaña. Recarga la página para continuar con ese guardado.');return;
    }
    const raw=JSON.stringify({sessions,selected:sessions.indexOf(db)});
    localStorage.setItem(STORE,raw);cache=raw;
  }catch(e){
    volatile=true;warn('El navegador no pudo guardar el progreso. Exporta el historial antes de salir. '+e.message);
  }
}
window.addEventListener('storage',e=>{
  if(!account&&e.key===STORE&&!volatile&&e.newValue!==cache){blocked=true;warn('La mesa cambió en otra pestaña. Recarga esta página para continuar.');}
});
let tab='inicio', target='ante', advice=null, analyzing=false, anim=null, timer, ctx, attempt=null;
let analysisOpen=false;
let historyMode='all',street='all',page=0,range=0,showMotion=false;
const prefersStill=matchMedia('(prefers-reduced-motion: reduce)');
const sum=(arr,f)=>arr.reduce((n,v)=>n+f(v),0);
const net=hands=>sum(hands,h=>h.result.net);
const reloads=(session=db)=>sum(session.refills,x=>x.value);
const lastHand=()=>db.hands[db.hands.length-1];
const current=()=>db.active||(db.showLast?lastHand():null);
const balance=s=>s.initial+reloads(s)+net(s.hands)-(s.active?amount(s.active):0);
const available=()=>balance(db)-(anim?invested(lastHand())+lastHand().result.net:0);
const stage=()=>db.active?db.active.steps.length:-1;
const flash=text=>{
  $('notice').textContent=text;$('notice').classList.add('show');clearTimeout(timer);
  timer=setTimeout(()=>$('notice').classList.remove('show'),2600);
};
function beep(type){
  if(!db.sound)return;
  try{
    ctx=ctx||new AudioContext();
    if(ctx.state==='suspended')ctx.resume().catch(e=>flash('Audio no disponible: '+e.message));
    const t=ctx.currentTime;
    const notes=type==='deal'?[330,410,490]:type==='win'?[523,659,784]:type==='chip'?[850,1120]:[320];
    notes.forEach((freq,i)=>{
      const o=ctx.createOscillator(),g=ctx.createGain(),at=t+i*(type==='chip'?.038:.085);
      o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(.045,at);g.gain.exponentialRampToValueAtTime(.0001,at+.15);
      o.connect(g);g.connect(ctx.destination);o.start(at);o.stop(at+.17);
    });
  }catch(e){db.sound=false;save();flash('Audio no disponible: '+e.message);}
}
function header(){
  if(tab==='amigos'&&connection){
    $('sync-warning').textContent='';
    $('header').innerHTML=`<div class="head-inner room-head">
      <div class="brand"><span>Ultimate Texas <i>Teacher</i></span></div>
      <div class="tools">${idButton('room-exit','Salir<span> de la mesa</span>','quiet','aria-label="Salir de la mesa"')}</div>
      ${room?`<div class="wallet"><div><small>Tu saldo en línea</small><strong>${money(room.me.funds)} <em>MXN</em></strong></div>
      ${room.closed?'':idButton('room-refill',icon('plus',17)+'<span>Recargar</span>','reload','aria-label="Recargar en línea"')}</div>`:''}</div>`;
    return;
  }
  $('header').innerHTML=`<div class="head-inner">
    <button class="brand" data-cmd="tab:inicio" aria-label="Ultimate Texas Teacher · Inicio">${spade}<span>Ultimate Texas <i>Teacher</i></span></button>
    <nav aria-label="Navegación principal">${[['inicio','home','Inicio'],['mesa','cards','Mesa'],['amigos','friends','En línea'],['progreso','stats','Progreso'],['historial','history','Historial']].map(([k,img,t])=>idButton('tab:'+k,icon(img)+t,tab===k?'active':'',tab===k?'aria-current="page"':'')).join('')}
    ${idButton('account',icon('user')+'Cuenta','','id="account-open" aria-haspopup="dialog"')}</nav>
    <div class="tools">${topButton('sound',db.sound?'sound':'mute',db.sound?'Silenciar':'Activar sonido')}${topButton('guide','guide','Guía y reglas')}</div>
    <div class="wallet">${icon('wallet',21)}<button class="balance-btn" data-cmd="wallet" title="Ver saldo o iniciar una sesión"><small>${tab==='amigos'?'Saldo individual':'Saldo ficticio'}</small><strong>${money(available())} <em>MXN</em></strong></button>
    ${idButton('reload',icon('plus',17)+'<span>Recargar</span>','reload','aria-label="Recargar saldo ficticio"')}</div></div>`;
  syncStatus();
}
function bettingSpot(k,name,value,enabled){
  const inside=`<span class="spot-name">${name}</span><span class="spot-ring">${value?chip(value,'stack'):k==='trips'?icon('plus',23):spade}</span>
    <b>${value?money(value):k==='trips'?'Opcional':'—'}</b>`;
  return enabled?idButton('target:'+k,inside,`spot ${target===k?'selected':''}`,`aria-label="Elegir ${name}" aria-pressed="${target===k}"`):`<div class="spot">${inside}</div>`;
}
function welcome(){
  return `<div class="fan" aria-hidden="true">${Array.from({length:15},(_,i)=>`<div style="--i:${i-7}">${back}</div>`).join('')}</div>
    <div class="monogram"><div class="eyeline"><i></i>ULTIMATE<i></i></div><strong>Texas Teacher</strong><div class="ruletext">El crupier califica con pareja o mejor</div></div>
    <div class="spots">${bettingSpot('trips','Trips',db.trips,true)}${bettingSpot('ante','Ante',db.ante,true)}${bettingSpot('blind','Blind',db.ante,false)}${bettingSpot('play','Play',0,false)}</div>`;
}
function wagerRail(h){
  const selected=db[target];
  if(!h){
    return `<div class="wager-bar">
      <div class="selector">${['ante','trips'].map(k=>idButton('target:'+k,k==='ante'?'Ante':'Trips',target===k?'chosen':'',`aria-pressed="${target===k}"`)).join('')}</div>
      <div class="rack" role="group" aria-label="Importe de ${target}">${(target==='trips'?[0,...chips]:chips).map(v=>idButton('chip:'+v,v?chip(v):'Sin','chipbtn '+(selected===v?'on':''),`aria-label="${v?money(v):'Sin Trips'}" title="${v?money(v):'Sin Trips'}" aria-pressed="${selected===v}"`)).join('')}</div>
      ${idButton('deal',`<span>Repartir ${icon('arrow',18)}</span><small>${money(amount(db))} MXN</small>`,'primary deal')}
    </div>`;
  }
  if(anim)return `<div class="turn reveal">${icon('cards')} Revelando cartas…</div>`;
  if(h.result){
    const x=h.result;
    return `<div class="turn result"><div class="turn-info"><strong class="${tone(x.net)}">${outcome(h)} · Neto ${signed(x.net)}</strong>${handReward(h,career(sessions))}<small>${x.play<0?'Ante y Blind perdidos':x.cmp===0?'Apuestas principales devueltas':x.qualified?'El crupier califica':'El crupier no califica · se devuelve el Ante'}${h.trips?' · Trips '+signed(x.trips):''}</small></div>
    ${idButton('detail:'+h.id,'Desglose','secondary')}${idButton('again','Siguiente mano '+icon('arrow'),'primary')}</div>`;
  }
  const s=h.steps.length;
  return `<div class="turn"><div class="turn-info"><strong>Tu turno</strong><small>${money(amount(h))} en juego</small></div>
    <div class="actions">${actionSets[s].map(a=>idButton('act:'+a,`<span>${actionName(a)}</span><small>${a===0?'Pasar':a===-1?'Retirarte':money(h.ante*a)}</small>`,a===-1?'fold':a===0?'secondary':a===3?'mid':'primary',analyzing?'disabled':'')).join('')}</div></div>`;
}
function activeTable(h){
  const end=!!h.result&&!anim,fold=end&&h.result.play<0;
  const num=end?5:anim?anim.cards:[0,3,5][h.steps.length], reveal=end&&!fold;
  const cards=h.p.concat(h.board.slice(0,num));
  const best=end?bestFive(h.p.concat(h.board)):[];
  const dealer=reveal?h.d.map(c=>face(c,'flip')).join(''):back+back;
  function smallWager(label,v){
    const coin=label==='Play'?chip(h.ante,'stack',`${v/h.ante}×`):chip(v,'stack');
    return `<div class="livebet">${v?coin:''}<span>${label}<b>${v?money(v):'—'}</b></span></div>`;
  }
  const play=h.result?Math.max(0,h.result.play)*h.ante:0;
  return `<div class="inplay">
    <div class="dealer-zone"><div class="seat-label">Crupier${reveal?` <span>· ${handName(h.d.concat(h.board))}</span>`:fold?' · sin mostrar':''}</div><div class="pair">${dealer}</div></div>
    <div class="board">${h.board.map((c,i)=>i<num?face(c,(best.includes(c)?'lit ':'')+((anim&&i>=anim.from)||(showMotion&&!end&&i>=(num===5?3:0))?'flip':'')):`<div class="empty-card">${spade}</div>`).join('')}</div>
    <div class="player-zone"><div class="pair">${h.p.map(c=>face(c,(best.includes(c)?'lit ':'')+(showMotion&&!num?'flip':''))).join('')}</div>
    <div class="seat-label">Tú <span>· ${handName(cards)}</span></div></div>
    <div class="stakes left">${smallWager('Ante',h.ante)}${smallWager('Blind',h.ante)}</div>
    <div class="stakes right">${smallWager('Play',play)}${h.trips?smallWager('Trips',h.trips):''}</div></div>`;
}
function outcome(h){
  return h.result.play<0?'Fold':h.result.cmp===0?'Empate':h.result.cmp===1?'Ganaste':'Ganó el crupier';
}
function tiebreak(h){
  if(h.result.play<0)return '';
  const p=evaluate(h.p.concat(h.board)),d=evaluate(h.d.concat(h.board));
  if(category(p)!==category(d))return '';
  for(let shift=16;shift>=0;shift-=4){
    const a=(p>>>shift)&15,b=(d>>>shift)&15;
    if(a!==b)return `Desempate: ${pip(a)} para ti frente a ${pip(b)} del crupier. `;
  }
  return '';
}
function stageBar(h){
  const i=!h?0:anim?4:h.result?4:1+h.steps.length;
  return `<div class="stagebar"><span class="serial">Mano #${pad(h?h.id:db.hands.length+1)}</span>
  <div class="steps">${['Apuestas',...stages,'Cierre'].map((t,k)=>`<span class="${k===i?'now':k<i?'past':''}">${t}</span>`).join('')}</div>
  ${idButton('payout',icon('list',16)+' Pagos','quiet')}</div>`;
}
function table(){
  const h=current();
  return `<section class="table-panel">${stageBar(h)}
  <div class="table-holder"><div class="rim"><div class="felt">
  <svg class="noise" width="100%" height="100%" aria-hidden="true"><rect width="100%" height="100%" filter="url(#grain)" opacity=".32"/></svg>
  <div class="trim"></div>${h?activeTable(h):welcome()}</div></div></div>
  ${wagerRail(h)}<div class="table-foot">${h?!h.result?'Solo una apuesta Play por mano. Los importes son múltiplos del Ante.':anim?'':'Las cartas resaltadas forman tu mejor mano de cinco cartas.':`Selecciona el importe de ${target==='ante'?'Ante. El Blind se iguala automáticamente.':'Trips. Es una apuesta independiente y opcional.'}`}</div></section>`;
}
function evText(h,d){
  if(!d.ev)return '';
  return `<details class="analysis"><summary>Valor esperado · no afecta tu acierto</summary>
    <div class="ev">${d.ev.map((v,i)=>`<div><span>${actionName(actionSets[d.s][i])}</span><b>${exactFmt.format(v*h.ante)}</b></div>`).join('')}</div>
    <small>Promedio teórico sin Trips. Puede diferir de la guía. ${pct(d.w,d.n)} de victoria y ${pct(d.n-d.w-d.l,d.n)} de empate al mostrar cartas.</small></details>`;
}
function why(d){
  return d.why+(d.a===3?' Play 3× es legal, pero la guía solo elige Play 4× o Check antes del flop.':'');
}
function lesson(d){
  const label=d.a===undefined?'Pista':correct(d)?'Jugada correcta':'Debías elegir';
  return `<p class="lesson">${label}: <b class="good">${recommended(d)}</b> <span class="rule-id">Regla ${d.rule_id}</span><br>${why(d)}</p>`;
}
function priorNote(steps){
  const miss=steps.find(d=>!correct(d));
  return miss?`<small>La guía supone que seguiste las etapas anteriores. En ${stages[miss.s]} indicaba ${recommended(miss)} (${miss.rule_id}).</small>`:'';
}
const badge=d=>`<span class="badge ${correct(d)?'yes':'no'}">${icon(correct(d)?'ok':'x',14)}${correct(d)?'Acierto':'Error'}${d.hint?' · con pista':''}</span>`;
const reviewLine=d=>`<div class="reviewline"><span>${stages[d.s]} · ${actionName(d.a)}</span>${badge(d)}</div>`;
function bars(st){
  return st.by.map(b=>`<div class="barrow"><div><span>${b.name}</span><b>${b.n?`${b.good}/${b.n}`:'—'}</b></div>
    <div class="track"><i style="width:${b.n?100*b.good/b.n:0}%"></i></div></div>`).join('');
}
function coach(h){
  const ready=!h,done=h&&h.result,steps=h?gradedSteps(h):[],prev=steps[steps.length-1];
  let text='',hint='';
  if(ready){
    text=`<h3>Prepara tu apuesta</h3><p>Elige el Ante y, si quieres, añade Trips. Al repartir se descuentan ambas apuestas y el Blind.</p>
    <div class="receipt"><div>Ante + Blind<b>${money(db.ante*2)}</b></div><div>Trips<b>${money(db.trips)}</b></div><div>Total inicial<b>${money(amount(db))}</b></div></div>`;
  }else if(anim) text='<p>Se cerraron las apuestas. El crupier completa la mesa.</p>';
  else if(done){
    const correctN=steps.filter(correct).length,perfect=correctN===steps.length;
    text=`<h3>${perfect?'Decisiones correctas':`${correctN} de ${steps.length} aciertos`}</h3>
      ${steps.map(d=>reviewLine(d)+(!correct(d)||perfect&&d===prev?lesson(d):'')).join('')}
      ${idButton('detail:'+h.id,`Analizar mano ${icon('arrow',16)}`,'soft full')}`;
  }else if(h.hint&&advice){
    text=`<h3>${stages[stage()]}</h3>${lesson(advice)}${priorNote(steps)}
      <small>Se registrará como decisión con pista.</small>`;
  }else{
    if(prev)text=reviewLine(prev)+lesson(prev);
    else text=`<h3>Primera decisión</h3><p>Con tus dos cartas puedes pasar para ver el flop sin costo o apostar 3× o 4× el Ante. Si apuestas, ya no podrás subir otra vez.</p>`;
    hint=idButton('hint',icon('bulb',17)+(analyzing?'Calculando…':'Pista · '+stages[stage()]),'soft full',analyzing?'disabled':'');
  }
  return `<section class="panel coach${analysisOpen?' expanded':''}">
    <div class="paneltitle">${icon('spark',20)}Entrenador · Avanzada</div>
    <div id="analysis-body" aria-live="polite">${text}</div>
    <div class="coach-tools">${hint}${idButton('analysis',icon('spark',16)+(analysisOpen?'Ocultar análisis':'Ver análisis'),'plain','aria-controls="analysis-body" aria-expanded="'+analysisOpen+'"')}</div>
  </section>`;
}
function dashboard(){
  const closed=anim?db.hands.slice(0,-1):db.hands;
  const st=stats(closed,db.active),result=net(closed);
  return `<aside>${coach(current())}<section class="panel summary">
    <div class="paneltitle">${icon('stats',20)}Tu progreso${topButton('tab:progreso','arrow','Ver estadísticas','plain')}</div>
    <div class="metrics"><div><small>Precisión</small><strong>${pct(st.ok,st.all.length)}</strong></div><div><small>Neto de juego</small><strong class="${tone(result)}">${signed(result)}</strong></div></div>
    <div class="linehead"><small>Aciertos por etapa</small><small>${closed.length} ${closed.length===1?'mano':'manos'}</small></div>
    ${bars(st)}${idButton('tab:historial',icon('history',16)+' Historial de manos','quiet historylink')}</section></aside>`;
}
function sessionPicker(){
  return idButton('sessions',`<i></i>Sesión ${sessionNo()} ${icon('next',14)}`,'mode',`title="Ver y retomar sesiones" ${anim?'disabled':''}`);
}
function render(){
  header();
  if(tab==='amigos'){renderRoom();return;}
  $('main').innerHTML=tab==='inicio'?homeView(career(sessions),account?.user,db,sessionNo()):
    tab==='mesa'?`<div class="title session-title"><h1>Ultimate Texas Hold’em</h1>${sessionPicker()}
    ${idButton('guide',icon('guide',17)+' Cómo jugar','quiet help')}
    ${idButton('new-session',icon('plus',16)+' Nueva sesión','soft new-session',anim?'disabled':'')}</div>
    <div class="layout solo">${table()}${dashboard()}</div>`:tab==='progreso'?progressView():historyView();
  showMotion=false;
}
function graph(hands){
  if(!hands.length)return '<p>Cuando cierres una mano, aquí verás el resultado acumulado sin contar las recargas.</p>';
  const series=[0];
  let lo=0,hi=0;
  for(const h of hands){
    const v=series[series.length-1]+h.result.net;
    lo=Math.min(lo,v);hi=Math.max(hi,v);series.push(v);
  }
  const y=v=>10+(hi-v)/(hi-lo||1)*116;
  const line=series.map((v,i)=>`${i*580/hands.length},${y(v)}`).join(' ');
  return `<div class="chart"><div><small>${money(hi)}</small><small>${money(lo)}</small></div>
    <svg viewBox="-4 0 588 136" preserveAspectRatio="none" role="img" aria-label="Neto acumulado de ${money(0)} a ${money(net(hands))}">
    <path d="M0 ${y(0)}H580" stroke="#637583" stroke-dasharray="4 5"/>
    <polyline fill="none" points="${line}" stroke="#5ce5bb" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" vector-effect="non-scaling-stroke"/></svg></div>
    <div class="linehead"><small>Inicio del periodo</small><small>Mano #${pad(hands[hands.length-1].id)}</small></div>`;
}
function focusHands(){return range?db.hands.slice(-range):db.hands;}
function misses(){
  return focusHands().flatMap(h=>gradedSteps(h).filter(d=>!correct(d)).map(d=>({h,d}))).reverse();
}
function progressView(){
  const hands=focusHands(),st=stats(hands),f=st.focus,profit=net(hands),side=sum(hands,h=>h.result.trips);
  const wins=hands.filter(h=>h.result.cmp>0).length, draw=hands.filter(h=>h.result.cmp===0).length,folds=hands.filter(h=>h.result.play<0).length;
  const errors=st.all.filter(d=>!correct(d));
  const patterns=new Map();
  for(const d of errors){
    const key=`${d.rule_id}:${d.a}`;
    patterns.set(key,{d,n:(patterns.get(key)?.n||0)+1});
  }
  const ordered=[...patterns.values()].sort((a,b)=>b.n-a.n);
  return `<div class="title"><h1>Tu progreso</h1></div>${trainingView(career(sessions))}
    <div class="title session-stats"><h2>Estadísticas</h2>${sessionPicker()}<div class="segment">${[0,10,20,100].map(n=>idButton('range:'+n,n?'Últimas '+n:'Todo',range===n?'chosen':'')).join('')}</div></div>
    ${regradedNote(hands)}
    <div class="kpis">${[
      ['Manos cerradas',hands.length,`${wins} ganadas · ${draw} empates · ${folds} folds`],
      ['Precisión total',pct(st.ok,st.all.length),`${st.ok} aciertos de ${st.all.length} decisiones`],
      ['Sin pistas',pct(st.solo.filter(correct).length,st.solo.length),`${st.solo.length} decisiones sin ayuda`],
      ['Neto de juego',signed(profit),`Trips: ${signed(side)} · Principal: ${signed(profit-side)}`,tone(profit)]
    ].map(([label,v,hint,color])=>`<section class="panel kpi"><small>${label}</small><strong class="${color||''}">${v}</strong><small>${hint}</small></section>`).join('')}</div>
    <div class="grid2">
    <section class="panel"><div class="paneltitle">${icon('target')}Dónde mejorar</div>
      <h3>${f?f.name+' · '+f.miss+(f.miss===1?' error':' errores'):hands.length?'Sin errores en este periodo':'Aún no hay decisiones'}</h3>
      ${ordered.length?ordered.slice(0,3).map(({d,n})=>`<details class="pattern"><summary><span class="rule-id">${d.rule_id}</span> · ${stages[d.s]}: ${actionName(d.a)} → <b>${recommended(d)}</b> (${n})</summary><p>Último ejemplo: ${why(d)}</p></details>`).join(''):'<p>Cuenta si elegiste la jugada de la estrategia avanzada, no si ganaste la mano.</p>'}
      ${ordered.length?idButton('practice',icon('redo',17)+' Volver a jugar los errores','soft space'):idButton('tab:mesa','Ir a la mesa '+icon('arrow',16),'soft space')}
    </section>
    <section class="panel"><div class="paneltitle">${icon('stats')}Aciertos por etapa</div>
    ${bars(st)}<p>${st.all.length-st.solo.length} decisiones con pista. Aquí solo se incluyen manos cerradas.</p></section>
    <section class="panel"><div class="paneltitle">${icon('history')}Neto acumulado · MXN</div>${graph(hands)}</section>
    <section class="panel"><div class="paneltitle">${icon('wallet')}Banca de la sesión ${idButton('movements','Recargas '+icon('next',14),'plain')}</div>
    <div class="receipt"><div>Saldo inicial<b>${money(db.initial)}</b></div><div>Recargas (${db.refills.length})<b>${money(reloads())}</b></div>
    <div>Resultado de la sesión<b>${signed(net(db.hands))}</b></div>${db.active?`<div>En juego<b>−${money(amount(db.active))}</b></div>`:''}<div>Disponible<b>${money(available())} MXN</b></div></div>
    ${idButton('edit-bank','Editar saldo inicial '+icon('next',14),'plain bank-edit')}</section></div>
    <div class="bottomline"><small>El saldo es ficticio. ${account?'Tu práctica se sincroniza con tu cuenta.':'Como invitado, tu progreso se guarda solo en este navegador.'}</small>${idButton('export',icon('down',16)+' Exportar CSV','secondary',db.hands.length?'':'disabled')}</div>`;
}
function filtered(){
  return db.hands.filter(h=>gradedSteps(h).some(d=>(street==='all'||d.s===Number(street))&&
    (historyMode==='all'||historyMode==='errors'&&!correct(d)||historyMode==='right'&&correct(d)||historyMode==='hint'&&d.hint))).reverse();
}
function historyView(){
  const rows=filtered(),pages=Math.max(1,Math.ceil(rows.length/12));
  page=Math.min(page,pages-1);
  return `<div class="title"><h1>Historial de manos</h1>${sessionPicker()}${idButton('export',icon('down',17)+' Exportar CSV','secondary push',db.hands.length?'':'disabled')}</div>
    ${regradedNote(db.hands)}
    <section class="panel records"><div class="filters"><div class="segment">
    ${[['all','Todas'],['errors','Con errores'],['right','Con aciertos'],['hint','Con pista']].map(([k,label])=>idButton('mode:'+k,label,historyMode===k?'chosen':'')).join('')}</div>
    <select id="street" aria-label="Filtrar por etapa"><option value="all">Todas las etapas</option>${stages.map((s,i)=>`<option value="${i}" ${street===String(i)?'selected':''}>${s}</option>`).join('')}</select></div>
    ${rows.length?`<div class="record headrow"><span>Mano</span><span>Tus cartas</span><span>Mesa</span><span>Decisiones</span><span>Neto</span><span></span></div>
    ${rows.slice(page*12,page*12+12).map(h=>idButton('detail:'+h.id,`<span><b>#${pad(h.id)}</b><small>${timeFmt.format(h.time)}</small></span>${miniature(h.p)}${miniature(h.board)}
      <span class="decisions">${gradedSteps(h).map(d=>`<i title="${stages[d.s]} · ${actionName(d.a)}${d.hint?' · con pista':''} · Regla ${d.rule_id}: ${recommended(d)}. ${why(d)}" class="badge ${correct(d)?'yes':'no'}">${icon(correct(d)?'ok':'x',14)}${d.hint?icon('bulb',12):''}</i>`).join('')}</span>
      <span><b class="${tone(h.result.net)}">${signed(h.result.net)}</b><small>${outcome(h)}</small></span>${icon('next',15)}`,'record',`aria-label="Analizar mano ${h.id}"`)).join('')}
      <div class="bottomline"><small>${rows.length} manos · Página ${page+1} de ${pages}</small><div>${idButton('page:-1','Anterior','quiet',page===0?'disabled':'')}${idButton('page:1','Siguiente','quiet',page===pages-1?'disabled':'')}</div></div>`:
    `<div class="empty">${icon('cards',42)}<h3>${db.hands.length?'Sin coincidencias':'Todavía no hay manos cerradas'}</h3><p>${db.hands.length?'Cambia el filtro de decisiones o de etapa.':'Después de jugar podrás consultar aquí los pagos y revisar cada decisión.'}</p>${idButton('tab:mesa','Ir a la mesa','primary')}</div>`}</section>`;
}
function modal(title,body){
  const el=$('modal');
  el.innerHTML=`<div class="dialoghead"><h2 id="dialogTitle">${title}</h2>${topButton('close','x','Cerrar')}</div><div class="dialogbody">${body}</div>`;
  if(!el.open)el.showModal();
  el.scrollTop=0;
}
function payout(){
  modal('Tabla de pagos',`<p>Ganancia por cada peso apostado, además de la devolución de la apuesta ganadora. El Blind solo paga premio cuando ganas al crupier.</p>
    <table><thead><tr><th>Tu mejor mano</th><th>Blind</th><th>Trips</th></tr></thead>
    <tbody>${[9,8,7,6,5,4,3,2].map(i=>`<tr><td>${i===2?'Dos pares o menos':types[i]}</td><td>${blindOdds[i]?i===5?'3:2':blindOdds[i]+':1':'Devuelto'}</td><td>${tripsOdds[i]<0?'Pierde':tripsOdds[i]+':1'}</td></tr>`).join('')}</tbody></table>
    <h3>Apuestas principales</h3><p>El Play paga 1:1 al ganar. El Ante paga 1:1 al ganar si el crupier califica con pareja o mejor. Si no califica, el Ante se devuelve incluso si pierdes. Al empatar se devuelven Ante, Blind y Play.</p>
    <p>Si pierdes contra el crupier pierdes Blind y Play, además del Ante si califica. Si haces Fold pierdes Ante y Blind.</p>
    <h3>Trips · opcional</h3><p>Se liquida solo por tu mano final de cinco cartas, incluso si te retiraste, perdiste o empataste. Usamos la tabla 3 de Wizard of Odds (ventaja de la casa ≈ 3.50%). Los pagos de Trips pueden variar en otras mesas.</p>`);
}
function guide(){
  modal('Cómo jugar',`<p>Práctica individual contra el crupier con una baraja de 52 cartas que se vuelve a mezclar en cada mano. Sin dinero real.</p>
    <h3>Experiencia y rachas</h3><p>Cada acierto de estrategia al cerrar una mano individual vale 10 XP, con o sin pista. Cada 100 XP subes de nivel. Un error reinicia la racha de aciertos, no tu nivel. Se suman todas tus sesiones individuales, sin importar si ganaste o perdiste fichas.</p>
    <p>En Inicio puedes practicar cinco manos de la etapa en la que más fallaste en tus últimas 100 manos. Si no tienes errores, el reto combina las tres etapas. Los retos y repasos no cambian tus estadísticas, XP ni fichas.</p>
    <h3>Jugar con amigos</h3><p>En <b>En línea</b>, crea una mesa privada y comparte el enlace o código. Elige tus fichas y confirma con <b>Estoy listo</b>. El reparto es automático cuando todos los conectados están listos (mínimo dos). Si llegas a media mano podrás entrar en la siguiente.</p>
    <p><b>Repetir apuesta</b> confirma tu último Ante, Blind y Trips, sin Play. <b>Cambiar</b> quita tu estado de listo y te permite elegir otro importe. No se descuenta nada hasta el reparto.</p>
    <p>En <b>Marcador</b>, junto a Pagos, puedes comparar los aciertos y la ganancia neta de las manos cerradas. Recargar reinicia solo tu fila y la marca como <b>Recargó</b>. La clasificación final conserva toda la sesión.</p>
    <p>Deciden al mismo tiempo. Al vencer el reloj se aplica Check en preflop y flop, o Fold en river, solo si te toca decidir. Puedes mostrar tus dos cartas en cualquier momento, incluso después de Fold. Vuelven a estar ocultas en la siguiente mano. Conserva la pestaña para reconectar: tras 2 minutos seguidos sin conexión se libera tu asiento.</p>
    <h3>1 · Antes del reparto</h3><p>Selecciona Ante y una ficha. El Blind será igual. Para añadir la apuesta lateral, elige Trips y su importe. Las fichas fijan el monto, no lo suman. Repartir confirma las apuestas.</p>
    <h3>2 · Solo puedes apostar Play una vez</h3>
    <p><b>Preflop:</b> recibes dos cartas. Check o Play por 3× o 4× el Ante.<br>
    <b>Flop:</b> se abren tres cartas comunitarias. Si pasaste, Check o Play 2×.<br>
    <b>River:</b> se abren juntas las dos últimas. Si pasaste dos veces, Play 1× o Fold. Retirarte cuesta Ante y Blind.</p>
    <h3>3 · Resolución</h3><p>Se comparan las mejores cinco cartas de cada lado usando cero, una o dos cartas privadas. El crupier califica con pareja o mejor, aun si la pareja está en la mesa. Un empate devuelve las apuestas principales. Trips se evalúa por separado.</p>
    ${idButton('payout',icon('list',16)+' Ver pagos de la mesa','soft')}
    <h3>Entrenador · Estrategia avanzada</h3><p>Solo cuenta la primera regla que se cumple con tus cartas y la mesa visible en ese momento. P identifica preflop, F el flop y R el river. No influyen el crupier, las cartas futuras ni el resultado. Play 3× es legal, pero la guía elige 4× o Check.</p>
    <p>Las tablas de flop y river suponen que seguiste la guía en las etapas anteriores. Si pasaste cuando tocaba subir, el entrenador sigue evaluando cada decisión por separado. En <b>Progreso → Dónde mejorar</b> puedes abrir cada regla frecuente y volver a jugar tus errores sin gastar fichas.</p>
    <p>El <b>valor esperado</b> es solo una referencia matemática en el desglose. Incluye Ante, Blind y Play, sin Trips. En el flop compara 1,070,190 repartos suponiendo que al pasar elegirás el mayor valor esperado en el river. En el river considera las 990 parejas posibles del crupier. No determina tus aciertos.</p>
    <p>Los importes y las recargas no afectan tu precisión. Se marcan las pistas y se separa el resultado de Trips. La casa conserva ventaja incluso con la mejor estrategia.</p>
    <h3>Sesiones y saldo</h3><p>Con <b>Nueva sesión</b> eliges el saldo inicial y empiezas sin manos, decisiones ni recargas. Toca el número de sesión para retomar otra, incluso a media mano. Cada sesión conserva su historial, estadísticas y exportación.</p>
    <p>Para empezar con una cantidad exacta, toca <b>Saldo ficticio → Nueva sesión</b>. El botón <b>+</b> abre Recargar, que suma dinero al disponible. En <b>Progreso → Editar saldo inicial</b> cambias solo la base: las recargas, el resultado y las apuestas en curso siguen contando.</p>
    <p>Como invitado, tu progreso se guarda en este navegador. En <b>Cuenta</b> puedes crear una llave de acceso y sincronizar tu práctica, incluso una mano a medias. En otro dispositivo entra con el mismo usuario y cualquiera de tus llaves. Si ya tenías la cuenta abierta, pulsa <b>Traer de la nube</b>. No se sincronizan los chats ni los accesos a mesas privadas.</p>
    <div class="links"><a href="https://wizardofodds.com/games/ultimate-texas-hold-em/" target="_blank" rel="noopener noreferrer">Reglas y pagos ↗</a><a href="https://wizardofodds.com/games/ultimate-texas-hold-em/strategy/" target="_blank" rel="noopener noreferrer">Estrategia avanzada ↗</a></div>`);
}
function reloadModal(required=0){
  bankForm('recharge',DEFAULT_BANK,required);
}
function sessionList(){
  modal('Mis sesiones',`<p>Cada sesión guarda su saldo y sus decisiones por separado. Puedes cambiar de mesa sin perder una mano en curso.</p>
    ${idButton('new-session',icon('plus',17)+' Nueva sesión','primary full')}
    <div class="session-list">${sessions.map((s,i)=>{
      const st=stats(s.hands,s.active);
      return `<div class="session-row ${s===db?'current':''}">
        <div class="linehead"><b>Sesión ${i+1}${s===db?' · Actual':''}</b><small>${timeFmt.format(s.created)}</small></div>
        <small>${s.hands.length} ${s.hands.length===1?'mano cerrada':'manos cerradas'}${s.active?' · Mano en curso':''} · Aciertos: ${st.ok}/${st.all.length}${st.all.length?' ('+pct(st.ok,st.all.length)+')':''}</small>
        <small>Inicial: ${money(s.initial)} · Recargas: ${money(reloads(s))} · Neto: ${signed(net(s.hands))}${s.active?' · En juego: '+money(amount(s.active)):''}</small>
        <div class="linehead"><b>${money(balance(s))} MXN</b>${s===db?idButton('edit-bank','Editar saldo inicial'):idButton('resume:'+i,'Retomar '+icon('arrow',15))}</div></div>`;
    }).reverse().join('')}</div>`);
}
function bankForm(mode,value=db.initial,required=0){
  const isNew=mode==='start-session',edit=mode==='adjust-bank';
  const min=edit?Math.max(1,Math.ceil(db.initial-available())):1;
  const help=isNew?`Empieza con el monto exacto y <b>0 manos, aciertos y errores</b>. Conservas la sesión ${sessionNo()} por separado.`:
    edit?'Solo cambia el saldo inicial. Las recargas y los resultados de la sesión se mantienen. Para empezar desde cero, elige <b>Nueva sesión</b>.':
    `El importe <b>se suma</b> al saldo de la sesión ${sessionNo()}. No reinicia tus estadísticas.`;
  modal(edit?'Editar saldo inicial':'Saldo ficticio',`
    <div class="segment bank-modes">
      ${idButton('bank-mode:start-session','Nueva sesión',isNew?'chosen':'',anim?'disabled':'')}
      ${idButton('bank-mode:recharge','Recargar',mode==='recharge'?'chosen':'')}
    </div>
    ${required?`<p class="bad">Te faltan ${money(required-available())} MXN para esa apuesta. Recarga y vuelve a seleccionarla.</p>`:''}
    <p>${help}</p>
    <form class="bank-form" id="${mode}">
      <label for="initial">${mode==='recharge'?'Cantidad a sumar':'Saldo inicial'} · MXN ficticios</label>
      <input id="initial" type="number" required step="1" inputmode="numeric" min="${min}" max="${MAX_BANK}" value="${value}">
      <div class="quick">${[1000,5000,10000].map(v=>idButton('preset:'+v,money(v),'secondary')).join('')}</div>
      <div class="receipt" id="bank-preview" aria-live="polite"></div>
      <button class="primary full" type="submit"></button>
    </form>
    ${mode==='recharge'&&!anim?idButton('edit-bank','Editar saldo inicial '+icon('next',14),'plain full'):''}
    ${idButton('close','Cancelar','quiet full space')}`);
  $('initial').addEventListener('input',previewBank);
  previewBank();
}
function previewBank(){
  const field=$('initial'),v=field.valueAsNumber,mode=field.form.id;
  const isNew=mode==='start-session',edit=mode==='adjust-bank';
  const valid=field.validity.valid,submit=field.form.querySelector('[type=submit]');
  const funds=isNew?v:available()+v-(edit?db.initial:0);
  let lines='';
  if(edit){
    lines=`<div>Saldo inicial propuesto<b>${money(v)}</b></div><div>Recargas anteriores<b>${signed(reloads())}</b></div>
      <div>Resultado de juego<b>${signed(net(db.hands))}</b></div>${db.active?`<div>En juego<b>−${money(amount(db.active))}</b></div>`:''}`;
  }else if(!isNew){
    lines=`<div>Disponible ahora<b>${money(available())}</b></div><div>Recarga<b>${signed(v)}</b></div>`;
  }
  $('bank-preview').innerHTML=valid?`${lines}<div>${isNew?'Saldo de la nueva sesión':'Disponible después'}<b>${money(funds)} MXN</b></div>${funds<20?'<small>La apuesta mínima de Ante y Blind suma $20.</small>':''}`:
    `<small>Ingresa pesos enteros entre ${money(Number(field.min))} y ${money(MAX_BANK)}. El saldo disponible no puede ser negativo.</small>`;
  submit.textContent=edit?'Guardar saldo inicial':isNew?'Empezar con '+(valid?money(v):'…'):'Sumar '+(valid?money(v):'…')+' al saldo';
  submit.disabled=!valid;
  field.form.querySelectorAll('[data-cmd]').forEach(b=>b.classList.toggle('chosen',b.dataset.cmd==='preset:'+v));
}
function switchSession(session){
  if(anim||blocked||!sessions.includes(session))return;
  db=session;tab='mesa';target='ante';historyMode=street='all';page=range=0;
  attempt=null;analyzing=false;showMotion=false;
  save();$('modal').close();prepare();window.scrollTo(0,0);
  flash(`Sesión ${sessionNo()} · ${money(available())} MXN disponibles`);
}
function setBank(isNew){
  const v=$('initial').valueAsNumber;
  if(anim||blocked||!validBank(v)||(!isNew&&available()+v-db.initial<0)){previewBank();return;}
  if(isNew){
    const session=fresh(v);
    session.sound=db.sound;
    session.ante=db.ante*2<=v?db.ante:chips[0];
    sessions.push(session);
    switchSession(session);
  }else{
    db.initial=v;
    save();$('modal').close();render();flash(`Saldo inicial: ${money(v)} · Disponible: ${money(available())} MXN`);
  }
}
function detail(h){
  const x=h.result,steps=gradedSteps(h);
  const items=[['Ante',h.ante,x.ante],['Blind',h.ante,x.blind],['Play',Math.max(0,x.play)*h.ante,x.mainPlay],['Trips',h.trips,x.trips]];
  modal('Mano #'+pad(h.id),`<div class="linehead"><h3>${outcome(h)}</h3><h3 class="${tone(x.net)}">${signed(x.net)} MXN</h3></div>
    <div class="cardsline">Mesa ${miniature(h.board)}</div><div class="cardsline">Tú ${miniature(h.p)}<span>${handName(h.p.concat(h.board))}</span></div>
    <div class="cardsline">Crupier ${x.play<0?'<span>No se mostraron sus cartas</span>':miniature(h.d)+`<span>${handName(h.d.concat(h.board))}</span>`}</div>
    <p>${tiebreak(h)}${x.play<0?'El Fold entrega el Ante y el Blind.':x.cmp===0?'Empate en las mejores cinco cartas.':x.qualified?'El crupier calificó.':'El crupier no calificó. Se devuelve el Ante.'}</p>
    <table><thead><tr><th>Apuesta</th><th>Importe</th><th>Neto</th></tr></thead><tbody>
    ${items.filter(([,v])=>v).map(([name,v,win])=>`<tr><td>${name}</td><td>${money(v)}</td><td class="${tone(win)}">${win?signed(win):'Devuelto'}</td></tr>`).join('')}</tbody></table>
    <h3>Análisis de decisiones</h3>${regradedNote([h])}
    ${steps.map(d=>`<div class="decision"><div class="linehead"><b>${stages[d.s]} · ${actionName(d.a)}</b>${badge(d)}</div>
      ${miniature(h.p.concat(visible(h,d.s)))}${lesson(d)}${evText(h,d)}</div>`).join('')}
    ${priorNote(steps.slice(0,-1))}`);
}
function startReview(challenge){
  const items=challenge?trainingSet(career(sessions)):misses();
  if(!items.length){flash('No hay errores para repasar en este periodo.');return;}
  attempt={items,challenge,index:0,score:0,answered:false};
  practice();
}
function practice(a){
  if(!attempt)return;
  const {items,index,challenge}=attempt;
  const {h,d}=items[index],s=d.s,answer={...d,a},tried=a!==undefined;
  if(tried){
    if(attempt.answered||!actionSets[s].includes(a))return;
    attempt.answered=true;
    if(correct(answer))attempt.score++;
  }
  const last=index===items.length-1;
  modal(`${challenge?'Reto':'Repaso'} · ${index+1} de ${items.length}`,`
    <div class="linehead"><b>${stages[s]}</b><span class="good">${attempt.score} de ${items.length} aciertos</span></div>
    <div class="drill">${h.p.map(c=>face(c)).join('')}</div>
    ${s?`<div class="drill board-drill">${visible(h,s).map(c=>face(c)).join('')}</div>`:''}
    ${tried?`<h3 class="${correct(answer)?'good':'bad'}">${correct(answer)?'¡Correcto!':'Error'} · Elegiste ${actionName(a)}</h3>
      ${lesson(answer)}${h.id?`<small>En la mano #${pad(h.id)} elegiste ${actionName(d.a)}.</small>${priorNote(gradedSteps(h).slice(0,s))}`:''}
      ${last?`<div class="review-final" role="status">${challenge?'Reto completado':'Repaso completado'} · ${attempt.score}/${items.length} aciertos</div>`:''}
      ${idButton(last?'close':'next-review',last?'Terminar':'Siguiente mano '+icon('arrow',15),'primary full space')}`:
    `<div class="actions">${actionSets[s].map(v=>idButton('try:'+v,actionName(v),'secondary')).join('')}</div>
    <small class="space">Elige tu jugada. No afecta saldo, rachas ni XP.</small>`}`);
}
function exportCSV(){
  const rows=[['Mano','Fecha ISO','Cartas propias','Mesa visible','Etapa','Jugada','Recomendación','Acierto','Pista','Ante MXN','Blind MXN','Trips MXN','Play final MXN','VE alternativa pasiva MXN','VE Play MXN','Neto Trips MXN','Neto mano MXN (una vez)','Regla avanzada','Explicación','Recalificada']];
  for(const h of db.hands)for(const d of gradedSteps(h))rows.push([h.id,new Date(h.time).toISOString(),h.p.map(cardName).join(' '),visible(h,d.s).map(cardName).join(' '),stages[d.s],actionName(d.a),recommended(d),+correct(d),+d.hint,h.ante,h.ante,h.trips,h.ante*Math.max(0,h.result.play),...(d.ev?d.ev.map(v=>(v*h.ante).toFixed(4)):['','']),d.s===0?h.result.trips:'',d.s===0?h.result.net:'',d.rule_id,why(d),+d.regraded]);
  const csv=rows.map(row=>row.map(v=>`"${String(v).replaceAll('"','""')}"`).join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  a.download=`Ultimate-Texas-Teacher-Sesion-${sessionNo()}-${new Date().toISOString().slice(0,10)}.csv`;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function prepare(){
  const h=db.active,s=stage();
  analysisOpen=!!h?.hint;
  advice=null;
  if(!h){render();return;}
  analyzing=s===1;
  if(analyzing)render();
  try{
    const board=visible(h,s),decision=advancedDecision(h.p,board);
    const metrics=s===0?{}:s===1?await flopEV(h.p,board):riverEV(h.p,board);
    if(h!==db.active||s!==stage())return;
    advice={...decision,metrics};
    analyzing=false;render();
  }catch(e){
    if(h!==db.active||s!==stage())return;
    analyzing=true;render();warn('No se pudo calcular la jugada. La mano sigue guardada. Recarga la página para reintentar. '+e.message);
  }
}
function begin(){
  if(current()||blocked)return;
  if(amount(db)>available()){reloadModal(amount(db));return;}
  db.active={id:db.hands.length+1,...dealNine(),ante:db.ante,trips:db.trips,steps:[],hint:false};
  db.showLast=false;save();beep('deal');showMotion=true;prepare();
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function choose(a){
  const h=db.active,s=stage();
  if(!h||!advice||analyzing||blocked||!actionSets[s].includes(a))return;
  if(a>0&&h.ante*a>available()){reloadModal(h.ante*a);return;}
  h.steps.push({a,s,hint:h.hint,rule_id:advice.rule_id,...advice.metrics});h.hint=false;advice=null;
  if(a===0){save();beep('deal');showMotion=true;prepare();return;}
  h.result=settle(h,a);h.time=Date.now();
  db.active=null;db.showLast=true;db.hands.push(h);analysisOpen=false;save();
  if(a>0&&!prefersStill.matches){
    const from=[0,3,5][s];
    anim={from,cards:from};beep('chip');render();
    for(const next of [3,5]){
      if(next<=anim.cards)continue;
      await pause(410);
      anim={from:anim.cards,cards:next};beep('deal');render();
    }
    await pause(460);
  }
  anim=null;render();beep(h.result.net>0?'win':'tap');
  if($('modal').open&&$('recharge')){
    $('recharge').closest('.dialogbody').querySelector('[data-cmd="bank-mode:start-session"]').disabled=false;
    previewBank();
  }
}
function addFunds(v){
  if(!validBank(v)||!Number.isSafeInteger(2*(db.initial+reloads()+v))){
    flash('Ingresa de 1 a 10,000,000 de pesos enteros.');return;
  }
  db.refills.push({time:Date.now(),value:v});save();$('modal').close();render();beep('chip');
  flash(`Se añadieron ${money(v)} MXN de práctica.`);
}
function command(raw){
  const [key,v]=raw.split(':'),n=Number(v);
  if(key.startsWith('room-')){roomCommand(key,n);return;}
  if(key==='account'){accountCommand(v);return;}
  if(blocked&&!['guide','payout','close','export','detail','tab','movements'].includes(key)){
    flash('Actualiza la página para sincronizar el saldo.');return;
  }
  switch(key){
    case 'continue':command('tab:mesa');break;
    case 'friends':command('tab:amigos');break;
    case 'tab':
      if(anim)return;
      tab=v;render();window.scrollTo(0,0);break;
    case 'guide':guide();break;
    case 'payout':payout();break;
    case 'sound':db.sound=!db.sound;save();beep('chip');header();break;
    case 'close':$('modal').close();break;
    case 'reload':reloadModal();break;
    case 'wallet':if(anim)reloadModal();else bankForm('start-session',DEFAULT_BANK);break;
    case 'sessions':sessionList();break;
    case 'new-session':bankForm('start-session');break;
    case 'edit-bank':bankForm('adjust-bank');break;
    case 'bank-mode':{
      const value=$('initial').valueAsNumber;
      bankForm(v,validBank(value)?value:DEFAULT_BANK);break;
    }
    case 'preset':$('initial').value=n;previewBank();break;
    case 'resume':switchSession(sessions[n]);break;
    case 'movements':modal('Recargas de práctica',`<div class="receipt">${db.refills.slice().reverse().map(x=>`<div>${timeFmt.format(x.time)}<b class="good">+${money(x.value)}</b></div>`).join('')||'<p>No has hecho recargas.</p>'}<div>Total recargado<b>${money(reloads())}</b></div></div>`);break;
    case 'target':if(!current()){target=v;render();}break;
    case 'chip':if(!current()){db[target]=n;save();beep('chip');render();}break;
    case 'deal':begin();break;
    case 'analysis':
      analysisOpen=!analysisOpen;render();
      document.querySelector('[data-cmd="analysis"]').focus({preventScroll:true});break;
    case 'hint':if(db.active&&advice){db.active.hint=true;analysisOpen=true;save();render();}break;
    case 'act':choose(n);break;
    case 'again':if(db.showLast&&!anim){db.showLast=false;analysisOpen=false;target='ante';save();render();}break;
    case 'detail':detail(db.hands[n-1]);break;
    case 'range':range=n;render();break;
    case 'mode':historyMode=v;page=0;render();break;
    case 'page':page+=n;render();break;
    case 'challenge':case 'practice':startReview(key==='challenge');break;
    case 'try':practice(n);break;
    case 'next-review':
      if(attempt?.answered&&attempt.index+1<attempt.items.length){
        attempt.index++;attempt.answered=false;practice();
      }
      break;
    case 'export':exportCSV();break;
  }
}
$('modal').addEventListener('close',()=>{attempt=null;});
document.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if($('room-scoreboard')?.hidden===false&&!e.target.closest('#room-scoreboard,#score-toggle'))setScoreboard(false);
  if(connection&&btn&&e.detail){
    // A second tap on the same spot can land on Play or Show after an automatic deal.
    const prev=connection.tap;
    if(e.detail>1||(prev&&e.timeStamp-prev.time<400&&Math.hypot(e.clientX-prev.x,e.clientY-prev.y)<12)){
      e.preventDefault();return;
    }
    connection.tap={time:e.timeStamp,x:e.clientX,y:e.clientY};
  }
  if(btn?.dataset.cmd&&!btn.disabled)command(btn.dataset.cmd);
  if(e.target===$('modal')){
    const r=$('modal').getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('modal').close();
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('room-scoreboard')?.hidden===false){
    setScoreboard(false);$('score-toggle').focus();
  }
});
document.addEventListener('change',e=>{if(e.target.id==='street'){street=e.target.value;page=0;render();}});
document.addEventListener('submit',e=>{
  e.preventDefault();
  if(e.target.id==='account-form'){authenticate(e.target);return;}
  if(e.target.id.startsWith('room-')){roomSubmit(e.target);return;}
  if(blocked){$('modal').close();return;}
  if(e.target.id==='recharge')addFunds($('initial').valueAsNumber);
  if(e.target.id==='start-session'||e.target.id==='adjust-bank')setBank(e.target.id==='start-session');
});
function syncStatus(){
  const btn=$('account-open'),a=account;
  const text=!a?'Invitado':a.error|| (a.dirty?'Cambios pendientes':'Sincronizado');
  if(btn){
    btn.className=!a?'':a.error?'bad':a.dirty?'pending':'good';
    btn.title=a?`${a.user} · ${text}`:'Inicia sesión o crea una cuenta';
  }
  if($('sync-status')){
    $('sync-status').textContent=text;
    $('sync-status').classList.toggle('bad',!!a?.error);
  }
  $('sync-warning').textContent=a?.error&&!connection?`${a.error} Abre Cuenta para resolverlo.`:'';
}
function queueSync(){
  const a=account;
  if(a.pending)a.changedWhileSaving=true;
  a.dirty=true;
  clearTimeout(a.timer);
  if(!a.error)a.timer=setTimeout(()=>syncPractice(a),400);
  syncStatus();
}
async function syncPractice(a){
  if(!a||a!==account||!a.dirty||a.saving)return;
  clearTimeout(a.timer);
  a.saving=true;a.error='';a.failure=0;
  syncStatus();
  try{
    do{
      // Keep exactly the same write on a retry if the previous acknowledgement was lost.
      if(!a.pending)a.pending={revision:a.revision,writeId:crypto.randomUUID(),progress:practiceCopy({sessions,selected:sessions.indexOf(db)})};
      if(!a.pending.progress)throw Error('No se pudo preparar la copia. Exporta tu historial antes de salir.');
      const result=await accountRequest('save',a.user,a.pending,a.token);
      if(a!==account)return;
      a.revision=result.revision;
      a.pending=null;
      a.dirty=!!a.changedWhileSaving;
      a.changedWhileSaving=false;
    }while(a.dirty);
  }catch(err){
    a.error=accountError(err);a.failure=err.status;
  }finally{
    a.saving=false;
    if(a===account)syncStatus();
  }
}
function showPractice(data){
  sessions=data.sessions;db=sessions[data.selected];
  target='ante';historyMode=street='all';page=range=0;attempt=null;analyzing=false;showMotion=false;
  $('modal').close();$('modal').replaceChildren();
  prepare();syncStatus();
}
function loadedPractice(data){
  if(data.progress===null&&data.revision===0)return {sessions:[fresh()],selected:0};
  const progress=practiceCopy(data.progress);
  if(!progress)throw Error('No se pudo leer la copia de la nube. No se modificó tu progreso.');
  return progress;
}
function accountModal(title,body){
  modal(title,`<div id="account-panel">${body}<p class="bad" role="alert" id="account-message"></p></div>`);
}
function openAccount(mode='login'){
  if(account){
    const a=account;
    delete a.backupOptions;
    accountModal('Mi cuenta',`<div class="receipt"><div>Usuario<b>${escapeText(a.user)}</b></div>
      <div>Práctica<b id="sync-status" role="status"></b></div></div>
      <p>Tu práctica se guarda automáticamente. Antes de cambiar de dispositivo, espera a que diga «Sincronizado».</p>
      <p>Si jugaste en otro dispositivo, trae la copia más reciente. Al cerrar o recargar esta página tendrás que volver a usar tu llave.</p>
      ${idButton('account:sync',a.failure===401?'Verificar mi llave':'Guardar ahora','primary full')}
      ${idButton('account:load','Traer de la nube','secondary full space')}
      ${a.hasBackup?`<p class="good space">${icon('shield',16)} Llave de respaldo registrada. Puedes entrar con cualquiera de tus dos llaves.</p>`:
        idButton('account:backup',icon('shield',17)+' Añadir llave de respaldo','soft full space')}
      ${idButton('account:logout','Cerrar sesión','quiet full space')}`);
    syncStatus();return;
  }
  if(!TABLE_ENDPOINT||!['https:','http:'].includes(location.protocol)||!isSecureContext||
    !window.PublicKeyCredential?.parseCreationOptionsFromJSON||!PublicKeyCredential.parseRequestOptionsFromJSON||
    !PublicKeyCredential.prototype.toJSON||window.top!==window){
    accountModal('Cuenta',`<p>Para usar una llave de acceso, abre el sitio web en una ventana propia con un navegador actualizado. Puedes seguir practicando como invitado sin conexión.</p>`);return;
  }
  const register=mode==='register';
  accountModal('Tu cuenta',`<div class="segment">
    ${idButton('account:login','Iniciar sesión',register?'':'chosen',`aria-pressed="${!register}"`)}
    ${idButton('account:register','Crear cuenta',register?'chosen':'',`aria-pressed="${register}"`)}</div>
    <p>${register?'Crea una llave de acceso con el PIN, la huella o el rostro de tu dispositivo. No recibimos esos datos.':'Usa tu llave de acceso para retomar tu práctica. El guardado de invitado no se reemplaza.'}</p>
    <form id="account-form" data-mode="${mode}">
      <label for="account-user">Usuario</label>
      <input id="account-user" name="user" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="20" pattern="[a-zA-Z0-9][a-zA-Z0-9_\\-]{2,19}" aria-describedby="user-help">
      <small id="user-help">De 3 a 20 letras sin acentos, números, guion o guion bajo. Empieza con una letra o número.</small>
      ${register?`<label class="consent"><input type="checkbox" name="copy">Copiar a mi cuenta las sesiones de práctica de este navegador. El original seguirá disponible como invitado.</label>
        <p>Guarda tu llave en un gestor sincronizado. Después puedes añadir otra de respaldo. Si pierdes todas tus llaves, no podrás recuperar tu cuenta.</p>`:''}
      <button class="primary full space" type="submit">${register?'Crear cuenta con llave':'Entrar con mi llave'}</button></form>
    ${idButton('close','Seguir como invitado','quiet full space')}`);
  $('account-user').focus();
}
async function accountTask(work){
  const panel=$('account-panel');
  if(!panel||panel.inert)return;
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  $('modal').addEventListener('close',cancel,{once:true});
  panel.inert=true;
  $('account-message').textContent='Un momento…';
  try{await work(controller.signal);}
  catch(err){
    if(!controller.signal.aborted&&panel.isConnected)$('account-message').textContent=accountError(err);
  }finally{
    $('modal').removeEventListener('close',cancel);
    panel.inert=false;
  }
}
function authenticate(form){
  const user=form?form.elements.user.value.toLowerCase():account.user;
  const mode=form?form.dataset.mode:'login';
  accountTask(async signal=>{
    const copy=form?.elements.copy?.checked?practiceCopy({sessions,selected:sessions.indexOf(db)}):null;
    if(form?.elements.copy?.checked&&!copy)throw Error('No se pudo copiar el progreso. El guardado de invitado no cambió.');
    const data=await usePasskey(mode,user,signal);
    if(account){
      account.token=data.token;
      account.hasBackup=data.hasBackup;
      account.error='';account.failure=0;
      await syncPractice(account);
      if(!signal.aborted)openAccount();
      return;
    }
    const practice=copy||loadedPractice(data);
    account={user,token:data.token,hasBackup:data.hasBackup,revision:data.revision,dirty:false,guest:{sessions,selected:sessions.indexOf(db),blocked,volatile,warning:$('warning').textContent}};
    blocked=volatile=false;$('warning').hidden=true;
    showPractice(practice);
    if(!data.progress){queueSync();await syncPractice(account);}
    if(account&&!account.error)flash('Sesión iniciada · '+user);
  });
}
function accountCommand(action){
  if(anim||connection){flash('Espera a que termine la jugada.');return;}
  if(!account||!action){openAccount(action);return;}
  const a=account;
  if(a.saving){$('account-message').textContent='Se está guardando la práctica. Espera un momento.';return;}
  if(action==='backup'){
    if(a.failure===401){authenticate();return;}
    accountModal('Llave de respaldo',`<p>Para proteger tu cuenta, primero verifica tu llave actual. Después guarda una segunda llave en otro gestor o en una llave física. Ambas servirán para entrar.</p>
      ${idButton('account:confirm','Verificar mi llave actual','primary full')}
      ${idButton('account','Cancelar','quiet full space')}`);
    return;
  }
  if(action==='confirm'||action==='enroll'){
    const creating=action==='enroll';
    const options=a.backupOptions;
    delete a.backupOptions;
    if(creating&&!options){openAccount();return;}
    accountTask(async signal=>{
      try{
        const data=await usePasskey(creating?'backup':'confirm',a.user,signal,a.token,options);
        if(creating){
          a.hasBackup=data.hasBackup;
          openAccount();
        }else{
          a.backupOptions=data;
          accountModal('Crear llave de respaldo',`<p>Llave actual verificada. Elige un gestor diferente o una llave física. Tienes dos minutos para completar este paso.</p>
            ${idButton('account:enroll','Crear llave de respaldo','primary full')}
            ${idButton('account','Cancelar','quiet full space')}`);
        }
      }catch(err){
        if(!signal.aborted){
          if(err.status===409)a.hasBackup=true;
          if(err.status===401)a.failure=401;
          openAccount();
          $('account-message').textContent=accountError(err);
        }
      }
    });
    return;
  }
  if(action==='sync'){
    if(a.failure===401){authenticate();return;}
    if(!a.dirty){$('modal').close();flash('Tu práctica ya está guardada.');return;}
    accountTask(async signal=>{
      await syncPractice(a);
      if(!signal.aborted)openAccount();
    });
    return;
  }
  if(action==='load'&&a.failure===401){authenticate();return;}
  accountTask(async signal=>{
    if(a.dirty&&(action==='logout'||action==='load')){
      if(!a.error)await syncPractice(a);
      signal.throwIfAborted();
      if(a.dirty){
        accountModal('Hay cambios sin guardar',`<p>Al continuar perderás los cambios de esta pestaña que no se han sincronizado. Tu copia en la nube no se modificará. Puedes cancelar y exportar tu historial en formato CSV.</p>
          ${idButton('account:discard-'+action,action==='load'?'Descartar y traer de la nube':'Descartar y cerrar sesión','fold full')}
          ${idButton('account','Cancelar','secondary full space')}`);
        return;
      }
    }
    if(action==='load'||action==='discard-load'){
      try{
        const data=await accountRequest('load',a.user,{},a.token);
        signal.throwIfAborted();
        const practice=loadedPractice(data);
        clearTimeout(a.timer);
        Object.assign(a,{revision:data.revision,hasBackup:data.hasBackup,dirty:false,pending:null,error:'',failure:0,changedWhileSaving:false});
        showPractice(practice);flash('Progreso actualizado desde la nube.');
      }catch(err){
        if(err.status===401){a.failure=401;a.error=err.message;syncStatus();}
        throw err;
      }
    }else if(action==='logout'||action==='discard-logout'){
      clearTimeout(a.timer);
      account=null;
      blocked=a.guest.blocked;volatile=a.guest.volatile;
      if(a.guest.warning)warn(a.guest.warning);
      showPractice(a.guest);
      try{await accountRequest('logout',a.user,{},a.token);flash('Sesión cerrada. Estás jugando como invitado.');}
      catch(err){flash(err.status===401?'Sesión cerrada.':'Sesión cerrada aquí. No se pudo confirmar el cierre en el servidor.');}
    }
  });
}
window.addEventListener('beforeunload',e=>{
  if(account?.dirty){e.preventDefault();e.returnValue=true;}
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&account?.dirty&&!account.error)syncPractice(account);
});
window.addEventListener('online',()=>{if(account?.dirty&&!account.failure)syncPractice(account);});
const validCode=code=>/^[A-HJ-NP-Z2-9]{10}$/.test(code);
const inviteCode=()=>new URLSearchParams(location.hash.slice(1)).get('mesa')?.toUpperCase()||'';
const seatStore=code=>'uth.seat.'+code;
let connection=null,room=null,roomError='',lastCode='',draftBet;
function roomNotice(message){
  roomError=message;
  if($('room-error'))$('room-error').textContent=message;
}
function roomLobby(){
  const code=inviteCode()||lastCode;
  return `<div class="room-intro"><div class="title"><h1>Mesas privadas</h1><span class="mode">2 a 6 jugadores</span></div>
    <p>Comparte el crupier y las comunitarias con tus amigos. Cada quien juega contra la casa con ${money(DEFAULT_BANK)} MXN ficticios, sin tocar su saldo individual.</p>
    <p id="room-error" role="alert" class="bad"></p>
    ${!TABLE_ENDPOINT?'<div class="panel space"><h3>El juego en línea aún no está configurado</h3><p>Falta conectar esta página con el servidor de mesas. Puedes seguir practicando sin conexión.</p></div>':
    `<div class="grid2 space"><section class="panel"><h2>Crear mesa</h2>
      <form id="room-create"><label>Tu nombre<input name="player" required maxlength="20" autocomplete="nickname"></label>
      <label>Segundos por decisión<input type="number" name="seconds" required min="5" max="180" value="30"></label>
      <button class="primary">Crear mesa privada</button></form></section>
      <section class="panel"><h2>Unirme a una mesa</h2>
      <form id="room-join"><label>Tu nombre<input name="player" required maxlength="20" autocomplete="nickname"></label>
      <label>Código de invitación<input name="code" required maxlength="10" autocomplete="off" autocapitalize="characters" value="${validCode(code)?code:''}"></label>
      <button class="soft">Unirme</button></form>
      ${lastCode?idButton('room-return','Retomar '+lastCode,'secondary full space'):''}</section></div>
    <p class="muted">El reloj es común. Si se acaba tu tiempo, haces Check en preflop y flop o Fold en river. Si ya hiciste Play no necesitas volver a decidir. Las cartas solo se muestran si su dueño lo elige. Tras 2 minutos seguidos sin conexión, tu lugar queda libre.</p>`}</div>`;
}
const roomPlaces=[[],[],['north'],['west','east'],['west','north','east'],['sw','nw','ne','se'],['sw','nw','north','ne','se']];
function roomSeats(best){
  const {seats,me,hand}=room,index=seats.findIndex(s=>s.id===me.id);
  const ordered=seats.slice(index).concat(seats.slice(0,index));
  return ordered.map((s,i)=>{
    const h=s.hand,self=i===0,position=self?'self':roomPlaces[seats.length][i-1];
    const label=!s.online?'Sin conexión':s.ready?'Listo':!h?(hand&&hand.stage<3?'Próxima mano':'Eligiendo'):
      h.pending?(self?'Tu turno':'Decidiendo'):actionName(h.play??0)+(h.auto?' · reloj':'');
    const stake=s.stake??(h?amount(h)+Math.max(0,h.play)*h.ante:0);
    const pair=!h?'':!h.cards?back+back:self?h.cards.map(c=>face(c,best.includes(c)?'lit':'')).join(''):miniature(h.cards);
    const name=escapeText(s.name);
    return `<div class="room-seat ${position}${s.ready?' ready':''}${s.online?'':' offline'}">
      ${pair?`<div class="pair">${pair}</div>`:''}
      <div class="seat-plate"><span class="seat-avatar" style="--hue:${[222,201,272,18,153,340][s.id%6]}" aria-hidden="true">${escapeText([...s.name][0].toUpperCase())}</span>
      <div class="seat-info"><div class="seat-name"><b title="${name}">${name}</b>${self?'<i>Tú</i>':''}${s.id===room.host?`<span title="Anfitrión" aria-label="Anfitrión">${icon('shield',12)}</span>`:''}</div>
      <div class="seat-status"><span>${label}</span>${stake?`<b>${money(stake)}</b>`:''}</div></div></div></div>`;
  }).join('');
}
function roomBets(){
  const {me}=room,online=room.seats.filter(s=>s.online),ready=online.filter(s=>s.ready).length;
  const last=me.lastBet,short=last&&amount(last)>me.funds;
  return `<div class="room-bets" id="room-bets">
    ${me.bet?`<span class="ready-sum">${icon('ok',15)} Listo · ${money(amount(me.bet))}</span>`:
      last?idButton('room-repeat',`Repetir apuesta · ${money(amount(last))}`,'primary',short?'disabled':''):''}
    ${idButton('room-change',last||me.bet?'Cambiar':'Elegir fichas',last||me.bet?'secondary':'primary')}</div>
    ${short&&!me.bet?'<small class="bad">Saldo insuficiente para repetir. Cambia la apuesta o recarga.</small>':''}
    <div class="room-row"><small>${ready}/${online.length} listos · ${online.length<2?'Se necesitan dos jugadores conectados.':'Reparto automático al estar todos listos.'}</small>
    ${room.host===me.id?idButton('room-finish','Finalizar sesión','quiet'):''}</div>`;
}
function openRoomBet(){
  const {me,round}=room;
  draftBet={...(me.bet||me.lastBet||{ante:100,trips:0})};
  if(me.bet&&!sendRoom('unready'))return;
  function rack(key,label,note,list){
    return `<fieldset><legend>${label}<small>${note}</small></legend><div class="rack">${list.map(v=>
      idButton(`room-${key}:${v}`,v?chip(v):'Sin',`chipbtn${v?'':' no-trips'}`,`aria-label="${v?money(v):'Sin Trips'}"`)
    ).join('')}</div></fieldset>`;
  }
  modal(`Tu apuesta · Mano #${pad(round+1)}`,`<form class="room-stakes" id="room-stakes" data-round="${round}">
    ${rack('ante','Ante','El Blind se iguala automáticamente.',chips)}
    ${rack('trips','Trips','Opcional',[0,...chips])}
    <div class="receipt" id="bet-summary" aria-live="polite"></div><small class="bad" id="bet-warning" role="alert"></small>
    <div class="room-row">${idButton('close','Cancelar','secondary')}<button class="primary" type="submit">Estoy listo</button></div>
    </form>`);
  updateRoomBet();
}
function updateRoomBet(){
  const form=$('room-stakes');
  if(!$('modal').open||!form)return;
  if(+form.dataset.round!==room.round||room.closed){$('modal').close();return;}
  for(const btn of form.querySelectorAll('.chipbtn')){
    const [key,v]=btn.dataset.cmd.slice(5).split(':'),on=draftBet[key]===+v;
    btn.classList.toggle('on',on);btn.setAttribute('aria-pressed',on);
  }
  const total=amount(draftBet),missing=total-room.me.funds;
  $('bet-summary').innerHTML=`<div>Ante + Blind<b>${money(draftBet.ante)} + ${money(draftBet.ante)}</b></div>
    <div>Trips<b>${money(draftBet.trips)}</b></div><div>Total inicial<b>${money(total)} MXN</b></div>`;
  $('bet-warning').textContent=!connection.live?'Reconectando…':missing>0?`Te faltan ${money(missing)}. Elige menos fichas o recarga.`:'';
  form.querySelector('[type=submit]').disabled=!connection.live||missing>0||!!room.me.bet;
}
function setScoreboard(open){
  $('room-scoreboard').hidden=!open;
  $('score-toggle').setAttribute('aria-expanded',open);
  if(open)updateScoreboard();
}
function updateScoreboard(){
  if($('room-scoreboard').hidden)return;
  const rows=room.scoreboard.map(s=>`<tr>
    <td>${escapeText(s.name)}${s.id===room.me.id?' <span class="good">· tú</span>':''}${s.refilled?' <span class="badge">Recargó</span>':''}</td>
    <td>${pct(s.good,s.count)}</td><td class="${tone(s.net)}">${signed(s.net)}</td></tr>`).join('');
  const body=$('score-rows');
  if(body.innerHTML!==rows)body.innerHTML=rows;
}
function renderRoomHand(){
  const h=room.hand,{me}=room,own=room.seats.find(s=>s.id===me.id).hand;
  const x=me.result,done=h?.stage===3,best=x?bestFive(own.cards.concat(h.board)):[];
  if(!$('room-arena')){
    $('room-game').innerHTML=`<section class="table-panel"><div class="stagebar">
      <span class="serial" id="room-serial"></span><span id="room-clock" role="timer"></span>
      ${idButton('room-score',icon('stats',16)+' Marcador','quiet','id="score-toggle" aria-controls="room-scoreboard" aria-expanded="false"')}
      ${idButton('payout',icon('list',16)+' Pagos','quiet')}</div>
      <div class="room-surface"><div class="room-arena" id="room-arena"></div>
        <section id="room-scoreboard" aria-labelledby="score-toggle" tabindex="0" hidden>
          <table aria-label="Marcador de manos cerradas"><thead><tr><th scope="col">Nombre</th><th scope="col">% de aciertos</th><th scope="col">Ganancia neta (MXN)</th></tr></thead>
          <tbody id="score-rows" aria-live="polite"></tbody></table>
          <small>Aciertos por decisión en manos cerradas. Cada recarga reinicia tu fila, no tu total de sesión.</small>
        </section></div>
      <div id="room-actions"></div></section>
      <div class="bottomline"><small>Solo fichas ficticias · MXN</small><b id="room-net"></b></div>`;
  }
  $('room-serial').textContent=`#${pad(room.round||1)} · ${!h?'Apuestas':done?'Cierre':stages[h.stage]}`;
  $('room-net').textContent='Neto de sesión '+signed(me.net);
  updateScoreboard();
  const dealer=done?h.dealer.map(c=>face(c)).join(''):back+back;
  const board=h?`<div class="board">${Array.from({length:5},(_,i)=>i<h.board.length?face(h.board[i],best.includes(h.board[i])?'lit':''):`<div class="empty-card">${spade}</div>`).join('')}</div>`:
    `<div class="arena-intro"><h2>${room.seats.length===1?'Invita a tus amigos':'Preparen sus apuestas'}</h2><small>${room.seats.length===1?'Comparte el enlace o el código de la mesa.':'Cada quien juega contra el crupier.'}</small></div>`;
  const decision=me.pending?`<div class="turn"><div class="turn-info"><strong>Tu turno</strong><small>Al vencer: ${h.stage===2?'Fold':'Check'}</small></div>
    <div class="actions">${actionSets[h.stage].map(a=>idButton('room-act:'+a,`<span>${actionName(a)}</span><small>${a>0?money(a*own.ante):a===0?'Pasar':'Retirarte'}</small>`,a===-1?'fold':a===0?'secondary':a===3?'mid':'primary')).join('')}</div></div>`:
    !h||done?'':`<p class="room-note">${!own?'Entras en la siguiente mano.':own.play>0?'Tu Play ya está cerrado.':'Esperando al resto de la mesa.'}</p>`;
  const result=own?`<div class="room-result"><div>${x?`<b class="${tone(x.net)}">${outcome({result:x})} · ${signed(x.net)}</b>
    <details><summary>${handName(own.cards.concat(h.board))} · Desglose</summary>Crupier: ${handName(h.dealer.concat(h.board))}<br>Ante ${signed(x.ante)} · Blind ${signed(x.blind)} · Play ${signed(x.mainPlay)} · Trips ${signed(x.trips)}</details>`:
    `<b>${handName(own.cards.concat(h.board))}</b><small>Ante y Blind ${money(own.ante)} c/u${own.trips?' · Trips '+money(own.trips):''}</small>`}</div>
    ${own.shown?'<small class="good">Cartas visibles</small>':idButton('room-show','Mostrar mis dos cartas','soft','title="Visibles para todos hasta la próxima mano"')}</div>`:'';
  $('room-arena').innerHTML=`<div class="rim"><div class="felt"><div class="trim"></div></div></div>
    <div class="dealer-zone"><div class="seat-label">Crupier</div><div class="pair">${dealer}</div></div>
    ${board}${roomSeats(best)}`;
  $('room-actions').innerHTML=decision+result+(!h||done?roomBets():'');
}
function roomCoach(){
  const {me}=room,prev=me.steps?.at(-1);
  return `<div class="paneltitle">${icon('spark')}Entrenador${idButton('room-coach',me.coach?'Desactivar':'Activar','quiet',`aria-pressed="${me.coach}"`)}</div>
    ${!me.coach?'<small>Desactivado. Tus decisiones siguen contando para la clasificación.</small>':
    `${me.hint?lesson(me.hint):prev?reviewLine(prev)+lesson(prev):'<p>Estrategia avanzada · Solo tú ves tus pistas.</p>'}
    ${me.pending&&!me.hint?idButton('room-hint',icon('bulb')+' Ver pista','soft full'):''}
    ${me.steps?.some(d=>d.auto)?'<small>El reloj tomó al menos una decisión por ti.</small>':''}`}`;
}
function roomRanking(){
  return `<section class="panel"><h2>Clasificación final</h2><table class="room-report">
    <thead><tr><th>Jugador</th><th>Precisión</th><th>Manos</th><th>Neto MXN</th></tr></thead>
    <tbody>${room.ranking.map((s,i)=>`<tr><td>${i+1}. ${escapeText(s.name)}${s.id===room.me.id?' · tú':room.seats.some(a=>a.id===s.id)?'':` · salió (#${s.id})`}</td>
      <td>${pct(s.good,s.count)}<small>${s.good}/${s.count}</small></td><td>${s.hands}</td><td class="${tone(s.net)}">${signed(s.net)}</td></tr>`).join('')}</tbody>
    </table><p>Se cuentan todas las manos de la sesión, incluso las anteriores a una recarga. Gana la mayor precisión estratégica. En empate cuentan más decisiones y después el orden de llegada. Las recargas no son ganancias.</p>
    ${idButton('room-leave','Volver a individual','primary space')}</section>`;
}
function tickRoom(){
  const clock=$('room-clock');
  if(clock){
    const deadline=room.hand?.deadline;
    const left=deadline?Math.max(0,Math.ceil((deadline-Date.now()-connection.offset)/1000)):null;
    clock.textContent=left===null?'':left+' s';
    clock.classList.toggle('bad',left!==null&&left<=5);
  }
}
function renderRoom(){
  if(!connection){
    $('main').innerHTML=roomLobby();roomNotice(roomError);
    if(validCode(inviteCode()))$('room-join')?.elements.player.focus();
    return;
  }
  if(!room){
    $('main').innerHTML='<div class="empty"><h2>Conectando con la mesa…</h2></div>';
    return;
  }
  if(!$('room-game')){
    $('main').innerHTML=`<div class="room-title" id="room-title"></div><p class="bad" id="room-error" role="alert"></p>
      <div class="layout"><div class="room-play" id="room-game"></div><aside>
        <section class="panel coach room-coach" id="room-coach"></section>
        <section class="panel room-chat"><div class="paneltitle">Chat de mesa</div><div id="messages" role="log"></div>
        <form id="room-chat"><input name="text" maxlength="240" placeholder="Mensaje para todos" aria-label="Mensaje para todos" autocomplete="off" required>
        <button class="soft">Enviar</button></form></section></aside></div>`;
  }
  $('room-title').innerHTML=`<h1>Mesa <code>${room.code}</code></h1>
    ${room.closed?'':idButton('room-copy','Copiar enlace','secondary')}<small>${room.seats.length}/6 · ${room.seconds} s por etapa</small>
    <span class="push ${connection.live?'good':'bad'}" role="status">${connection.live?room.closed?'Sesión terminada':'En línea':'Reconectando…'}</span>`;
  if(room.closed)$('room-game').innerHTML=roomRanking();
  else renderRoomHand();
  $('room-coach').hidden=room.closed;
  $('room-coach').innerHTML=room.closed?'':roomCoach();
  const log=$('messages'),atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<24;
  const last=room.chat.at(-1),latest=last?`${last.id}:${last.time}:${room.seats.map(s=>s.id)}`:'empty';
  if(log.dataset.latest!==latest){
    log.innerHTML=room.chat.map(m=>{
      const author=m.name?`${m.name} · salió (#${m.id})`:room.seats.find(s=>s.id===m.id).name;
      return `<p><b>${escapeText(author)}:</b> ${escapeText(m.text)}</p>`;
    }).join('')||'<small>Los mensajes son visibles para toda la mesa, incluso para quienes entren después.</small>';
    log.dataset.latest=latest;
    if(atBottom)log.scrollTop=log.scrollHeight;
  }
  $('room-chat').hidden=room.closed;
  roomNotice(roomError);tickRoom();updateRoomBet();
}
function setInvite(code){
  history.replaceState(null,'',location.pathname+location.search+(code?'#mesa='+code:''));
}
function disconnectRoom(){
  const c=connection;
  connection=null;room=null;roomError='';
  if(c){
    clearTimeout(c.retry);clearInterval(c.clock);clearTimeout(c.watch);
    c.ws?.close();
  }
  $('modal').close();
}
function connectRoom(code,name,seconds){
  if(!TABLE_ENDPOINT||connection)return;
  if(code&&!validCode(code)){roomNotice('El código debe tener 10 letras o números.');return;}
  let saved;
  try{saved=code&&sessionStorage.getItem(seatStore(code));}
  catch(e){roomNotice('Activa el almacenamiento de la pestaña para poder reconectar.');return;}
  const secret=saved||Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  roomError='';
  const c=connection={code,name,seconds,secret,resume:!!saved,live:false,delay:700,offset:0};
  c.clock=setInterval(tickRoom,250);
  render();openRoom(c);
}
function openRoom(c){
  clearTimeout(c.retry);clearTimeout(c.watch);
  const ws=c.ws=new WebSocket(TABLE_ENDPOINT+(c.code?'/mesa/'+c.code:'/nueva'));
  const current=()=>connection===c&&c.ws===ws;
  function lost(message){
    if(!current())return;
    clearTimeout(c.watch);c.ws=null;ws.close();
    if(message||!room){
      disconnectRoom();roomError=message||'No se pudo conectar. Revisa tu conexión y vuelve a intentarlo.';render();
      return;
    }
    c.live=false;render();
    c.retry=setTimeout(()=>openRoom(c),c.delay);
    c.delay=Math.min(c.delay*2,10000);
  }
  c.drop=()=>lost();
  function heartbeat(){
    clearTimeout(c.watch);
    c.watch=setTimeout(()=>{
      if(!current())return;
      if(ws.readyState!==WebSocket.OPEN){lost();return;}
      ws.send('ping');c.watch=setTimeout(()=>lost(),8000);
    },15000);
  }
  c.watch=setTimeout(()=>lost(),15000);
  ws.onopen=()=>{
    if(current())ws.send(JSON.stringify({type:'hello',name:c.name,seconds:c.seconds,secret:c.secret,resume:c.resume}));
  };
  ws.onclose=e=>{
    if(!current())return;
    if(e.code===4004){
      try{sessionStorage.removeItem(seatStore(c.code));}
      catch(err){warn('No se pudo borrar la reserva vencida. Abre la invitación en otra pestaña.');}
      if(lastCode===c.code)lastCode='';
      setInvite(c.code);
    }
    lost([4001,4003,4004].includes(e.code)?e.reason||'Acceso no disponible.':'');
  };
  ws.onmessage=e=>{
    if(!current())return;
    heartbeat();
    if(e.data==='pong')return;
    const data=JSON.parse(e.data);
    if(data.type==='error'){roomNotice(data.message);flash(data.message);return;}
    if(!room){
      lastCode=c.code=data.code;c.resume=true;setInvite(c.code);
      try{sessionStorage.setItem(seatStore(c.code),c.secret);}
      catch(err){warn('No se pudo guardar el asiento. No recargues esta pestaña. '+err.message);}
    }
    const dealt=room&&data.round>room.round&&data.me.pending;
    const gone=room?.seats.filter(s=>!data.seats.some(a=>a.id===s.id));
    if(dealt||data.closed&&!room?.closed)$('modal').close();
    if(room&&data.me.pending&&(dealt||data.hand.stage!==room.hand?.stage))setScoreboard(false);
    c.live=true;c.delay=700;c.offset=data.now-Date.now();room=data;
    render();
    if(gone?.length)flash(`Se liberó el lugar de ${gone.map(s=>s.name).join(', ')} tras 2 minutos sin conexión.`);
    if(dealt&&$('room-clock').getBoundingClientRect().top<0)$('room-game').scrollIntoView();
  };
}
function sendRoom(type,fields={}){
  if(!connection?.live||connection.ws?.readyState!==WebSocket.OPEN){
    roomNotice('Sin conexión. Espera a reconectar antes de jugar.');return false;
  }
  roomNotice('');
  connection.ws.send(JSON.stringify({type,round:room.round,stage:room.hand?.stage,...fields}));
  return true;
}
function roomCommand(key,n){
  if(key==='room-exit'&&room&&!room.closed){
    modal('Salir de la mesa',`<p>Puedes volver desde esta pestaña antes de que pasen 2 minutos sin conexión. Después se libera tu lugar y tendrás que entrar como jugador nuevo. El reloj sigue corriendo aunque salgas.</p>${idButton('room-leave','Volver a individual','secondary')}`);
    return;
  }
  if(key==='room-leave'||key==='room-exit'){
    disconnectRoom();setInvite('');tab='mesa';render();return;
  }
  if(key==='room-return'){connectRoom(lastCode);return;}
  if(!room)return;
  switch(key){
    case 'room-copy':{
      const link=location.origin+location.pathname+'#mesa='+room.code;
      const manual=()=>modal('Copia este enlace',`<p style="overflow-wrap:anywhere">${escapeText(link)}</p>`);
      if(navigator.clipboard)navigator.clipboard.writeText(link).then(()=>flash('Enlace copiado'),manual);
      else manual();
      break;
    }
    case 'room-score':setScoreboard($('room-scoreboard').hidden);break;
    case 'room-refill':
      modal('Recargar en línea',`<p><b>Se reinicia solo tu fila del marcador.</b> Verás la marca <b>Recargó</b>, $0 de ganancia y «—» en aciertos. Si estás jugando, esta mano contará al cerrarse.</p>
        <p>Las fichas se suman a tu saldo en línea, no a tu ganancia. Tu neto de sesión y la clasificación final se conservan. El reloj sigue corriendo.</p>
        <form id="room-funds"><label>Pesos ficticios MXN<input type="number" name="amount" min="1" max="${MAX_BANK}" value="${DEFAULT_BANK}" required></label>
        <button class="primary full">Recargar</button></form>`);break;
    case 'room-finish':
      modal('Finalizar sesión',`<p>Se cerrará la mesa para todos y se mostrará la clasificación final.</p>${idButton('room-end','Finalizar para todos','primary')}`);break;
    case 'room-end':$('modal').close();sendRoom('finish');break;
    case 'room-change':openRoomBet();break;
    case 'room-repeat':sendRoom('repeat');break;
    case 'room-ante':case 'room-trips':draftBet[key.slice(5)]=n;updateRoomBet();break;
    case 'room-coach':sendRoom('coach',{enabled:!room.me.coach});break;
    case 'room-act':{
      const bet=room.seats.find(s=>s.id===room.me.id).hand;
      const missing=n*bet.ante-room.me.funds;
      if(missing>0){
        roomCommand('room-refill');
        $('room-funds').elements.amount.value=Math.ceil(missing);
        $('dialogTitle').textContent=`Te faltan ${money(missing)} para Play`;
      }else sendRoom('act',{a:n});
      break;
    }
    case 'room-show':case 'room-hint':sendRoom(key.slice(5));break;
  }
}
function roomSubmit(form){
  const f=form.elements;
  switch(form.id){
    case 'room-create':connectRoom('',f.player.value,f.seconds.valueAsNumber);break;
    case 'room-join':{
      const code=f.code.value.trim().toUpperCase();
      if(!validCode(code)){roomNotice('Revisa el código de 10 caracteres.');return;}
      connectRoom(code,f.player.value);break;
    }
    case 'room-chat':if(sendRoom('chat',{text:f.text.value}))f.text.value='';break;
    case 'room-funds':
      if(sendRoom('refill',{amount:f.amount.valueAsNumber,seq:room.me.refills}))$('modal').close();
      break;
    case 'room-stakes':
      if(+form.dataset.round===room.round&&!room.me.bet&&amount(draftBet)<=room.me.funds&&sendRoom('ready',draftBet))$('modal').close();
      break;
  }
}
window.addEventListener('offline',()=>{
  if(room)connection.drop();
});
window.addEventListener('online',()=>{
  if(connection&&!connection.ws)openRoom(connection);
});
window.addEventListener('pageshow',e=>{
  if(e.persisted&&connection){connection.ws?.close();openRoom(connection);}
});
function followInvite(){
  const code=inviteCode();
  if(!code||connection)return;
  $('modal').close();
  tab='amigos';render();
  try{if(validCode(code)&&sessionStorage.getItem(seatStore(code)))connectRoom(code);}
  catch(e){roomNotice('No se pudo leer el acceso de esta pestaña.');}
}
window.addEventListener('hashchange',followInvite);
prepare();
followInvite();
