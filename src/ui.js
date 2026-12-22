import { chips, suits, suitNames, suit, rank, pip, cardName } from './rules.mjs';

const icons={
  home:'<path d="m3 11 9-8 9 8v10h-6v-7H9v7H3z"/>',
  friends:'<circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 6 0 0 1 14 0v2M16 4a4 4 0 0 1 0 8m2 2q4 1 4 6"/>',
  streak:'<path d="M12 2c1 5-7 8-7 13a7 7 0 0 0 14 0q0-4-3-7 0 4-3 5c2-5 1-8-1-11Z"/>',
  trophy:'<path d="M6 3h12v5a6 6 0 0 1-12 0V3Zm0 2H2q0 7 5 7m11-7h4q0 7-5 7m-5 2v6m-5 1h10"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2"/>',
  cards:'<rect x="8" y="4" width="12" height="17" rx="2" transform="rotate(12 14 12)"/><path d="m5 18-3-13q0-1 2-1l4-1m5 7 3 3-3 2-2-3Z"/>',
  stats:'<path d="M4 20h16M6 16v-5m6 5V5m6 11V8"/>',
  history:'<path d="M3 11a9 9 0 1 1 3 8M3 4v7h7m2-4v5l3 2"/>',
  guide:'<path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  wallet:'<path d="M20 9V7H5a2 2 0 0 1 0-4h12v4M3 5v14q0 2 2 2h15v-5m1-6h-5a3 3 0 0 0 0 6h5Z"/><circle cx="16" cy="13" r=".7"/>',
  sound:'<path d="M3 9h4l5-5v16l-5-5H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute:'<path d="M3 9h4l5-5v16l-5-5H3Zm13 0 6 6m-6 0 6-6"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 9-9"/>',
  spark:'<path d="M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Zm9-2v6m-3-3h6m-3 13v4m-2-2h4"/>',
  arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  down:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  ok:'<path d="m4 12 5 5L20 6"/>',
  x:'<path d="M6 6l12 12M6 18 18 6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1"/>',
  bulb:'<path d="M9 17q0-2-2-4a7 7 0 1 1 10 0q-2 2-2 4Zm0 3h6m-5 2h4"/>',
  shield:'<path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6"/>',
  next:'<path d="m9 5 7 7-7 7"/>',
  redo:'<path d="M4 4v7h7M4 11a8.5 8.5 0 1 1 2 7"/>'
};
const icon=(name,n=19)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const spade=`<svg viewBox="0 0 44 46" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M22 1C18 10 2 16 2 27c0 10 12 14 18 6-1 4-3 8-7 11h18c-4-3-6-7-7-11 6 8 18 4 18-6C42 16 26 10 22 1Zm0 12-2 8-7 3 7 2 2 7 2-7 7-2-7-3Z"/></svg>`;
const moneyFmt=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',minimumFractionDigits:0,maximumFractionDigits:2});
const exactFmt=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'});
const money=n=>moneyFmt.format(n||0);
const signed=n=>(n>0?'+':'')+money(n);
const tone=n=>n>0?'good':n<0?'bad':'';
const pct=(v,n)=>n?`${(v*100/n).toFixed(1).replace(/\.0$/,'')}%`:'—';
const pad=n=>String(n).padStart(4,'0');
const timeFmt=new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false});
function chip(v,extra='',label=v===1000?'1K':v){
  const i=chips.indexOf(v);
  return `<span class="chip c${i} ${extra}" aria-hidden="true"><b>${label}</b></span>`;
}
const back=`<div class="card back" role="img" aria-label="Carta oculta"><div><svg viewBox="0 0 56 82" aria-hidden="true"><rect width="56" height="82" fill="url(#weave)"/><path d="M28 3 53 41 28 79 3 41Z" stroke="#d8af66" fill="none"/><circle cx="28" cy="41" r="15" stroke="#dbba79" fill="#132848"/></svg><i>${spade}</i></div></div>`;
function face(c,extra=''){
  const r=rank(c), sym=suits[suit[c]], corner=`<span>${pip(r)}<i>${sym}</i></span>`;
  const art=r>10&&r<14?`<div class="court"><svg viewBox="0 0 46 70" aria-hidden="true"><path d="M2 2h42v66H2z" fill="#fcf0cd" stroke="currentColor"/><path d="M2 2h42v66Z" fill="currentColor" opacity=".13"/><g fill="#e0a839" stroke="#876023" stroke-width=".8"><path d="M10 20 7 8l9 5 7-8 7 8 9-5-3 12ZM10 50 7 62l9-5 7 8 7-8 9 5-3-12Z"/></g></svg><strong>${pip(r)}</strong></div>`:`<b class="symbol">${sym}</b>`;
  return `<div role="img" aria-label="${pip(r)} de ${suitNames[suit[c]]}" class="card face ${suit[c]%2?'red':''} ${extra}">${corner}${art}${corner}</div>`;
}
function miniature(cards){
  return `<span class="minis">${cards.map(c=>`<span class="${suit[c]%2?'red':''}">${cardName(c)}</span>`).join('')}</span>`;
}
const idButton=(cmd,text,cls='',extra='')=>`<button type="button" class="${cls}" data-cmd="${cmd}" ${extra}>${text}</button>`;
const topButton=(cmd,img,label,cls='iconbtn')=>idButton(cmd,icon(img),cls,`title="${label}" aria-label="${label}"`);
const escapeText=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export { icon, spade, money, signed, tone, pct, pad, timeFmt, exactFmt, chip, back, face, miniature, idButton, topButton, escapeText };
