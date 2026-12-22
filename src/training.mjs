import { stages, actionName, visible, plays, advancedDecision, dealNine } from './rules.mjs';

const correct=d=>plays[d.action]===d.a;
const recommended=d=>actionName(plays[d.action]);
// El análisis es una vista de las jugadas originales; nunca se reescribe el historial para recalificarlo.
const grades=new WeakMap();
function gradedSteps(h){
  return h.steps.map(d=>{
    if(!grades.has(d)){
      const decision=advancedDecision(h.p,visible(h,d.s));
      grades.set(d,{...d,...decision,regraded:!d.rule_id});
    }
    return grades.get(d);
  });
}
function stats(hands,openHand=null){
  const all=hands.flatMap(gradedSteps);
  if(openHand)all.push(...gradedSteps(openHand));
  const ok=all.filter(correct).length,solo=all.filter(d=>!d.hint);
  const by=stages.map((name,s)=>{
    const choices=all.filter(d=>d.s===s),good=choices.filter(correct).length;
    return {name,s,n:choices.length,good,miss:choices.length-good};
  });
  const focus=by.filter(b=>b.miss).sort((a,b)=>b.miss-a.miss||b.miss/b.n-a.miss/a.n)[0];
  return {by,all,ok,solo,focus};
}

export const XP_PER_HIT=10, XP_PER_LEVEL=100;

// A saved session can resume after a newer one. The closing time orders the streak.
export function career(sessions){
  const hands=sessions.flatMap(session=>session.hands).sort((a,b)=>a.time-b.time);
  let hits=0,streak=0,best=0;
  for(const hand of hands){
    for(const step of gradedSteps(hand)){
      if(correct(step)){
        hits++;streak++;
        best=Math.max(best,streak);
      }else streak=0;
    }
  }
  const xp=hits*XP_PER_HIT,level=1+Math.floor(xp/XP_PER_LEVEL);
  const recent=hands.slice(-100);
  return {xp,level,streak,best,hits,recent,total:hands.length,focus:stats(recent).focus};
}

export function stageTrend({recent,total}){
  const blocks=[];
  for(let i=0;i<recent.length;i+=20){
    const hands=recent.slice(i,i+20);
    const start=total-recent.length+i+1;
    blocks.push({start,end:start+hands.length-1,by:stats(hands).by});
  }
  return blocks;
}

export function trainingSet({recent,focus}){
  const items=[];
  if(focus){
    for(let i=recent.length-1;i>=0&&items.length<5;i--){
      const h=recent[i],d=gradedSteps(h).find(d=>d.s===focus.s&&!correct(d));
      if(d)items.push({h,d});
    }
  }
  while(items.length<5){
    const s=focus?.s??items.length%stages.length;
    const h=dealNine();
    // Generate situations the guide could actually reach after checking.
    if(stages.slice(0,s).some((_,i)=>advancedDecision(h.p,visible(h,i)).action!=='CHECK'))continue;
    items.push({h,d:{s,...advancedDecision(h.p,visible(h,s))}});
  }
  return items;
}

export { correct, recommended, gradedSteps, stats };
