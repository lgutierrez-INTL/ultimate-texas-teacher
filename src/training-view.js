import { stages } from './rules.mjs';
import { XP_PER_LEVEL, XP_PER_HIT, stageTrend, gradedSteps, correct } from './training.mjs';
import { icon, idButton, escapeText, back, chip, face, pct, pad } from './ui.js';

export function levelPanel(player){
  const {level,xp,streak,best}=player;
  const earned=xp%XP_PER_LEVEL;
  return `<section class="panel level-panel" aria-label="Experiencia de práctica">
    <div class="rank-row">
      <div class="medal"><small>Nivel</small><strong>${level}</strong></div>
      <div class="xp-meter">
        <div class="linehead"><b>${xp} XP</b><small>Nivel ${level+1}</small></div>
        <progress aria-label="Experiencia en este nivel" value="${earned}" max="${XP_PER_LEVEL}"></progress>
        <small>Faltan ${XP_PER_LEVEL-earned} XP para subir</small>
      </div>
    </div>
    <div class="runs">
      <div>${icon('streak',23)}<div><small>Racha actual</small><b>${streak} ${streak===1?'acierto':'aciertos'}</b></div></div>
      <div>${icon('trophy',22)}<div><small>Mejor racha</small><b>${best} ${best===1?'acierto':'aciertos'}</b></div></div>
    </div>
  </section>`;
}

export function handReward(h,player){
  const gain=gradedSteps(h).filter(correct).length*XP_PER_HIT;
  const up=player.recent.at(-1)===h&&player.xp%XP_PER_LEVEL<gain;
  return `<span class="hand-xp${up?' level-up':''}" role="status">${up?icon('trophy',16):''}${up?'¡Subiste al nivel '+player.level+'!':'Nivel '+player.level} · +${gain} XP · Racha ${player.streak}</span>`;
}

function focusMessage(focus){
  if(!focus)return 'Prueba las tres etapas con cinco situaciones nuevas.';
  return `Tu punto a reforzar: <b>${focus.name}</b>. Fallaste ${focus.miss} de ${focus.n} decisiones en esa etapa.`;
}

export function homeView(player,username,session,number){
  const {active,hands}=session;
  const welcome=username?`Hola, ${escapeText(username)}`:player.total||active?'Qué bueno verte de nuevo':'Tu entrenamiento';
  const subtitle=active?`Mano #${pad(active.id)} · ${stages[active.steps.length]} en curso`:
    hands.length?`${hands.length} ${hands.length===1?'mano cerrada':'manos cerradas'} · ${player.hits} aciertos en total`:'Practica contra el crupier con fichas ficticias.';
  return `<div class="home">
    <div class="title"><h1>${welcome}</h1>${idButton('tab:progreso','Ver progreso '+icon('arrow',16),'plain push')}</div>
    <div class="home-grid">
      <section class="panel feature">
        <div class="hero-art" aria-hidden="true">${back}${face(24)}${face(12)}${chip(100)}${chip(25)}</div>
        <span class="kicker">Individual · Sesión ${number}</span>
        <h2>Ultimate Texas Hold’em</h2>
        <p>${subtitle}</p>
        ${idButton('continue',(active||hands.length?'Continuar mi práctica':'Empezar mi práctica')+icon('arrow',17),'primary')}
      </section>
      ${levelPanel(player)}
      <section class="panel home-option drill-option">
        <div class="option-icon">${icon('target',25)}</div>
        <div><span class="kicker">Reto · 5 manos</span>
        <p>${focusMessage(player.focus)}</p>
        ${idButton('challenge',(player.focus?'Repasar errores':'Probar el reto')+icon('arrow',16),'soft')}</div>
      </section>
      <section class="panel home-option">
        <div class="option-icon">${icon('friends',25)}</div>
        <div><span class="kicker">Mesa privada · 2 a 6</span>
        <p>Crea una mesa o únete con un código de invitación.</p>
        ${idButton('friends','Jugar con amigos '+icon('arrow',16),'secondary')}</div>
      </section>
    </div>
    <div class="home-foot">${icon('spark',16)}<span>Cada acierto en una mano individual cerrada suma ${XP_PER_HIT} XP, aunque pierdas fichas.</span></div>
  </div>`;
}

export function trainingView(player){
  const blocks=stageTrend(player);
  return `<div class="grid2 growth">
    <div>${levelPanel(player)}
      <details class="xp-help"><summary>Cómo ganas experiencia</summary>
        <p>Sumas ${XP_PER_HIT} XP por decisión correcta, con o sin pista. Cada ${XP_PER_LEVEL} XP subes de nivel. Un error corta tu racha, pero conservas tus XP y tu récord.</p>
        <p>Cuentan las manos cerradas de todas tus sesiones individuales. Las fichas, los repasos y las mesas privadas no cambian tu nivel.</p>
      </details>
    </div>
    <section class="panel trend">
      <h2>Precisión por etapa</h2>
      <small>Últimas 100 manos · Todas tus sesiones individuales</small>
      ${blocks.length?`<table aria-label="Precisión por etapa en bloques de hasta veinte manos"><thead><tr><th scope="col">Manos</th>${stages.map(s=>`<th scope="col">${s}</th>`).join('')}</tr></thead>
        <tbody>${blocks.map(({start,end,by})=>`<tr><th scope="row">${start===end?start:start+'–'+end}</th>${by.map(({good,n})=>
          `<td title="${good} de ${n} decisiones">${pct(good,n)}<div class="track"><i style="width:${n?100*good/n:0}%"></i></div></td>`).join('')}</tr>`).join('')}</tbody></table>
        <small>De más antiguas a más recientes. — indica que no hubo decisiones.</small>`:'<p>Cierra tu primera mano para ver tu precisión, independientemente de las fichas ganadas.</p>'}
    </section>
    <section class="panel home-option drill-option">
      <div class="option-icon">${icon('target',25)}</div>
      <div><span class="kicker">Entrenamiento recomendado</span>
        <p>${focusMessage(player.focus)}</p>${idButton('challenge','Reto de 5 manos '+icon('arrow',16),'soft')}
      </div>
    </section>
  </div>`;
}
