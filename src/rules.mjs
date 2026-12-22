const chips=[10,25,50,100,250,500,1000], MAX_BANK=10000000, DEFAULT_BANK=1000;
const stages = ['Preflop','Flop','River'];
const values = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const suits = ['♠','♥','♣','♦'];
const suitNames = ['picas','corazones','tréboles','diamantes'];
const types = ['Carta alta','Pareja','Doble pareja','Trío','Escalera','Color','Full house','Póker','Escalera de color','Escalera real'];
const blindOdds = [0,0,0,0,1,1.5,3,10,50,500];
const tripsOdds = [-1,-1,-1,3,4,7,8,30,40,50];
const actionSets = [[0,3,4],[0,2],[-1,1]];
const actionName = a => a === 0 ? 'Check' : a === -1 ? 'Fold' : `Play ${a}×`;
const fullDeck = Array.from({length:52},(_,i)=>i);
const suit = fullDeck.map(c=>Math.floor(c/13));
const bit = fullDeck.map(c=>1<<(c%13));
const rank = c => c%13+2;
const pip = r => values[r-2];
const cardName = c => pip(rank(c))+suits[suit[c]];
const visible = (h,s) => h.board.slice(0,[0,3,5][s]);
function drawCards(size){
  const deck = fullDeck.slice(), buf = new Uint32Array(1);
  for(let i=51;i>=52-size;i--){
    const n=i+1, limit=Math.floor(4294967296/n)*n;
    do { crypto.getRandomValues(buf); } while(buf[0]>=limit);
    const j=buf[0]%n;
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck.slice(52-size).reverse();
}
function dealNine(){
  const [p1,d1,p2,d2,...board]=drawCards(9);
  return {p:[p1,p2],d:[d1,d2],board};
}

// One 13-bit mask per suit. Pack the category and five tie-break ranks in descending significance.
const UNIT=0x100000, high=new Uint8Array(8192), straight=new Uint8Array(8192),
      count=new Uint8Array(8192), topFive=new Uint32Array(8192);
for(let m=1;m<8192;m++){
  high[m]=33-Math.clz32(m);
  count[m]=1+count[m&(m-1)];
  topFive[m]=(high[m]<<16)|(topFive[m^(1<<(high[m]-2))]>>>4);
  if((m&4111)===4111) straight[m]=5;
  for(let lo=0;lo<=8;lo++) if(((m>>>lo)&31)===31) straight[m]=lo+6;
}
const withoutHigh=m=>m^(1<<(high[m]-2));
const category=v=>v>>>20;
function score(s){
  const a=s[0], b=s[1], c=s[2], d=s[3];
  const f=count[a]>=5?a:count[b]>=5?b:count[c]>=5?c:count[d]>=5?d:0;
  if(f){
    if(straight[f]) return (straight[f]===14?9:8)*UNIT+(straight[f]<<16);
    return 5*UNIT+topFive[f];
  }
  const ab=a|b, cd=c|d, all=ab|cd, x=a&b, y=c&d, quads=x&y;
  if(quads) return 7*UNIT+(high[quads]<<16)+(high[all^quads]<<12);
  const triples=(x&cd)|(y&ab), pairs=x|y|(ab&cd);
  if(triples){
    const other=pairs^(1<<(high[triples]-2));
    if(other) return 6*UNIT+(high[triples]<<16)+(high[other]<<12);
  }
  if(straight[all]) return 4*UNIT+(straight[all]<<16);
  if(triples) return 3*UNIT+(high[triples]<<16)+(topFive[all^triples]>>>12<<8);
  if(pairs){
    const rest=withoutHigh(pairs), remaining=all^(1<<(high[pairs]-2));
    if(rest) return 2*UNIT+(high[pairs]<<16)+(high[rest]<<12)+(high[remaining^(1<<(high[rest]-2))]<<8);
    return UNIT+(high[pairs]<<16)+(topFive[remaining]>>>8<<4);
  }
  return topFive[all];
}
function masks(cards){
  const s=[0,0,0,0];
  for(const c of cards) s[suit[c]]|=bit[c];
  return s;
}
const evaluate=cards=>score(masks(cards));
function handName(cards){
  const v=evaluate(cards), t=category(v), a=pip((v>>>16)&15), b=pip((v>>>12)&15);
  if(!t) return `Carta alta ${a}`;
  if(t===1 || t===3 || t===7) return `${types[t]} de ${a}`;
  if(t===2) return `Dos pares · ${a} y ${b}`;
  if(t===6) return `Full · ${a} y ${b}`;
  return types[t]+(t===9?'':` al ${a}`);
}
function bestFive(cards){
  const result=evaluate(cards);
  for(let i=cards.length-1;i>0;i--) for(let j=i-1;j>=0;j--){
    const five=cards.filter((_,n)=>n!==i && n!==j);
    if(evaluate(five)===result) return five;
  }
  throw Error('No se pudo determinar la mejor mano.');
}
function settle(h,play){
  const pv=evaluate(h.p.concat(h.board)), dv=evaluate(h.d.concat(h.board));
  const qualified=category(dv)>0, fold=play===-1, cmp=fold?-1:Math.sign(pv-dv);
  const ante=(fold?-1:qualified?cmp:0)*h.ante;
  const blind=(cmp===1?blindOdds[category(pv)]:cmp)*h.ante;
  const mainPlay=cmp*Math.max(0,play)*h.ante;
  const trips=tripsOdds[category(pv)]*h.trips;
  return {play,cmp,qualified,ante,blind,mainPlay,trips,net:ante+blind+mainPlay+trips};
}

// Estrategia avanzada: la primera regla aplicable decide, sin consultar el reparto futuro.
const plays={CHECK:0,FOLD:-1,RAISE_4X:4,RAISE_2X:2,RAISE_1X:1};
const ranks='23456789TJQKA';
const symbol=r=>ranks[r-2];
const showRanks=key=>[...key].map(r=>r==='T'?'10':r).join('–');
const choicesOf=new Intl.ListFormat('es-MX',{type:'disjunction'});
const rankChoices=key=>choicesOf.format([...key].map(r=>r==='T'?'10':r));
const rankMask=rs=>rs.reduce((m,r)=>m|(1<<(r-2)),0);
const runs=[[14,2,3,4,5],...Array.from({length:9},(_,i)=>[2+i,3+i,4+i,5+i,6+i])];
const sequences=runs.map(rs=>({all:rankMask(rs),inside:rankMask(rs.slice(1,4))}));
function outside(mask){
  // 2-3-4-5 hasta 10-J-Q-K admiten una carta por cada extremo.
  for(let i=0;i<=8;i++)if(((mask>>i)&15)===15)return true;
  return false;
}
function doubleInside(mask){
  let gaps=0;
  for(const seq of sequences){
    const missing=seq.all&~mask;
    if(count[missing]===1&&(missing&seq.inside))gaps|=missing;
  }
  return count[gaps]>=2;
}
function cardId(c){
  if(Number.isInteger(c)&&c>=0&&c<52)return c;
  if(typeof c==='string'&&/^(?:[2-9TJQKA]|10)[shcd]$/i.test(c)){
    return 'shcd'.indexOf(c.slice(-1).toLowerCase())*13+ranks.indexOf(c.slice(0,-1).toUpperCase().replace('10','T'));
  }
  throw TypeError('Carta no válida: '+String(c));
}
const rule=(action,rule_id,why)=>({action,rule_id,why});
const check=(id,text)=>rule('CHECK',id,text);
const fold=(id,text)=>rule('FOLD',id,text);
const raise4=(id,text)=>rule('RAISE_4X',id,text);
const raise2=(id,text)=>rule('RAISE_2X',id,text);
const raise1=(id,text)=>rule('RAISE_1X',id,text);
function preflop(hi,lo,same){
  const cards=`${pip(hi)}–${pip(lo)} ${same?'del mismo palo':'de palos distintos'}`;
  if(hi===2&&lo===2)return check('P01','El par de doses es la única pareja inicial que se pasa.');
  if(hi===lo)return raise4('P02',`Tienes pareja de ${pip(hi)}. Todas las parejas de 3 a A se suben.`);
  if(same&&hi===14)return raise4('P03',`${cards}: con un as del mismo palo sirve cualquier acompañante.`);
  if(same&&hi===13)return raise4('P04',`${cards}: con un rey del mismo palo sirve incluso el 2.`);
  if(same&&hi===12&&lo>=6)return raise4('P05',`${cards}: con Q del mismo palo, el mínimo es 6.`);
  if(same&&hi===11&&lo>=8)return raise4('P06',`${cards}: con J del mismo palo, el mínimo es 8.`);
  if(!same&&hi===14)return raise4('P07',`${cards}: el as se sube con cualquier acompañante, aunque cambie el palo.`);
  if(!same&&hi===13&&lo>=5)return raise4('P08',`${cards}: con K de distinto palo, el mínimo es 5.`);
  if(!same&&hi===12&&lo>=8)return raise4('P09',`${cards}: con Q de distinto palo, el mínimo es 8.`);
  if(!same&&hi===11&&lo===10)return raise4('P10',`${cards}: con J como carta alta y palos distintos, solo el 10 alcanza el mínimo.`);
  const min=hi===13?5:hi===12?(same?6:8):(same?8:10);
  return check('P99',hi<=10?`${cards}: sin pareja, con 10 o menos como carta alta se pasa.`:
    `${cards}: para subir con ${pip(hi)} en esos palos necesitas al menos ${pip(min)}. Tu ${pip(lo)} queda por debajo.`);
}

// En F31–F41, cada par de la mesa enumera las terceras cartas admitidas.
// * acepta cualquiera; ! indica las cartas excluidas.
const sharedPairs=[
  ['F31',['K4','K3','K2'],{A:'*',Q:'AJT',J:'AQ',other:'A'}],
  ['F32',['Q7'],{A:'*',K:'*'}],
  ['F33',['Q6'],{A:'!7',K:'!7'}],
  ['F34',['Q5'],{A:'!678',K:'!678'}],
  ['F35',['Q4'],{A:'!5678',K:'!5678'}],
  ['F36',['Q3'],{A:'KJ2',K:'AJT9'}],
  ['F37',['Q2'],{A:'KJT',K:'AJT9'}],
  ['F38',['J9'],{A:'KQ',K:'AQT',Q:'AKT8',T:'KQ87','8':'QT'}],
  ['F39',['J8'],{Q:'AT9',T:'Q9','9':'QT'}],
  ['F40',['T9'],{K:'QJ',Q:'KJ8',J:'KQ87','8':'J7','7':'8'}],
  ['F41',['T8'],{Q:'J',J:'Q9','9':'J7'}]
];
function sharedFlopPair(key,pair,k){
  const intro=`Con ${showRanks(key)} y pareja de ${pip(pair)} en la mesa`;
  for(const [id,hands,options] of sharedPairs){
    if(!hands.includes(key))continue;
    const allowed=options[symbol(pair)]??options.other;
    if(!allowed){
      const pairs=Object.keys(options).sort((a,b)=>ranks.indexOf(b)-ranks.indexOf(a));
      const limits=Object.values(options);
      let reminder=`Con ${showRanks(key)}, ${id} solo permite subir con pareja de ${rankChoices(pairs)}`;
      if(limits.every(v=>v===limits[0])){
        if(limits[0].startsWith('!'))reminder+=` y una tercera carta distinta de ${rankChoices(limits[0].slice(1))}`;
      }else if(pairs.length===2){
        reminder+=`. La tercera carta debe ser ${rankChoices(options.A)} con dos ases o ${rankChoices(options.K)} con dos reyes`;
      }else reminder+=' si también coincide la tercera carta';
      return check('F49',`La pareja de ${pip(pair)} está en la mesa. ${reminder}.`);
    }
    if(allowed==='*')return raise2(id,`${intro}, subes sin importar la tercera carta del flop.`);
    const exclude=allowed.startsWith('!'),list=allowed.replace('!','');
    const reason=`${intro}, la tercera carta ${exclude?'no ':''}debe ser ${rankChoices(list)}. Salió ${pip(k)}.`;
    if(list.includes(symbol(k))!==exclude)return raise2(id,reason);
    return check('F49',`${reason} No se cumple ${id}.`);
  }
  return check('F49',`${intro}, el par es compartido. Solo se consideran subidas con K–2 a K–4, Q–2 a Q–7, J–8, J–9, 10–8 o 10–9.`);
}
function flopRule(c){
  const {t,hi,lo,key,same,pocket22,main,usesHole,board,fourSuit,fourSF,suitedCards}=c;
  const label=showRanks(key),fourHigh=high[fourSuit];
  if([4,5,6,7,8,9].includes(t))return raise2('F01',`Ya tienes ${types[t].toLowerCase()}. Desde escalera en adelante se sube siempre en el flop.`);
  if(pocket22){
    if(t===1){
      const trio=board.map(rank).sort((a,b)=>b-a).map(symbol).join('');
      if(['A43','A53','A54','543'].includes(trio))return raise2('F10',`Con 2–2, el flop ${showRanks(trio)} es una de las cuatro excepciones: A–3–4, A–3–5, A–4–5 o 3–4–5.`);
      if(fourSuit&&fourHigh>=8)return raise2('F11',`Con 2–2 y cuatro cartas del mismo palo (${suitedCards}), la mayor es ${pip(fourHigh)}. Basta un 8 o más.`);
      if(fourSF)return raise2('F12',`Con 2–2, estas cuatro cartas hacia escalera de color (${suitedCards}) bastan aunque la más alta no llegue a 8.`);
      return check('F13','Solo tienes el par inicial de doses. No hay un flop bajo de F10, proyecto de color al 8 o superior ni cuatro cartas hacia escalera de color.');
    }
    if(t===2)return check('F14','Con 2–2 y otra pareja en el flop se pasa. Es la excepción a la regla general de dos pares.');
    if(t===3)return raise2('F15','El tercer 2 del flop convierte tu pareja inicial en trío.');
  }
  if(t===0){
    if(same&&['32','42','52','62','43'].includes(key))return check('F20',`${label} del mismo palo pertenece al grupo 3–2, 4–2, 5–2, 6–2 y 4–3. Sin pareja se pasa incluso con proyecto de color.`);
    if(!same&&(hi<7||(hi===7&&lo<=5)))return check('F21',`${label} de palos distintos queda en el rango de 7–5 o menor. Esta excepción va antes del proyecto de color.`);
    if(fourSuit&&fourHigh>=11)return raise2('F22',`Tienes cuatro cartas del mismo palo (${suitedCards}) y la mayor es ${pip(fourHigh)}. Sin pareja se requiere J o más de ese palo.`);
    return check('F23',fourSuit?`Tu proyecto de color llega a ${pip(fourHigh)}. Sin pareja se necesita J o más de ese palo.`:'No tienes pareja ni cuatro cartas del mismo palo con J o más. Un proyecto de escalera por sí solo no basta.');
  }
  if(t===1){
    if(usesHole)return raise2('F30',`La pareja de ${pip(main)} usa al menos una carta tuya; no es una pareja compartida.`);
    return sharedFlopPair(key,main,rank(board.find(x=>rank(x)!==main)));
  }
  if(t===2)return raise2('F50','Tienes dos pares y no empezaste con 2–2. La guía indica subir.');
  if(t===3){
    if(usesHole)return raise2('F60',`Al menos una carta tuya forma el trío de ${pip(main)}. No está completo en la mesa.`);
    const intro=`Con ${label} y el trío de ${pip(main)} en la mesa`;
    if(['K4','K3','K2','Q7'].includes(key))return raise2('F61',`${intro}, se sube con cualquier trío compartido.`);
    if(key==='Q6'&&main>=7)return raise2('F62',`${intro}, alcanzas el mínimo de tres 7.`);
    const kings=['Q5','Q4','Q3','Q2','J5'].includes(key);
    if(kings&&main>=13)return raise2('F63',`${intro}, el trío compartido es de K o superior.`);
    const queens=['J9','J8','J7','J6'].includes(key);
    if(queens&&main>=12)return raise2('F64',`${intro}, el trío compartido es de Q o superior.`);
    const min=key==='Q6'?7:kings?13:queens?12:0;
    return check('F69',`${intro}, ${min?`necesitarías un trío de ${pip(min)} o superior`:'no entras en los grupos que pueden subir: K–2 a K–4, Q–2 a Q–7 o J–5 a J–9'}.`);
  }
  throw Error('Categoría de flop no reconocida.');
}

const highCardGroups=[
  ['R31',13,['AQ','AJ','AT','A9','A8','QJ','QT','JT']],
  ['R32',12,['AK','AJ','KJ']],
  ['R33',11,['AK','AQ','KQ']],
  ['R34',10,['AKQ','AKJ','AQJ','KQJ']],
  ['R35',9,['AKQJ','AKQT','AKJT','AQJT']]
];
function riverRule(c){
  const {t,hi,key,pocket22,main,second,third,fourth,usesHole,board,value,allMask,fourSF,fourOutside,suitedCards}=c;
  const boardMask=rankMask(board.map(rank)), open=outside(boardMask);
  const suited=masks(board).some(m=>count[m]>=4);
  if([4,5,6,8,9].includes(t))return raise1('R01',`Tu mejor mano es ${types[t].toLowerCase()}. Se paga incluso si las cinco cartas están en la mesa.`);
  if(pocket22){
    if(t===1){
      if(open||doubleInside(boardMask))return fold('R10',`Solo tienes 2–2 y la mesa ofrece ${open?'cuatro rangos consecutivos abiertos por ambos extremos':'dos huecos distintos que completan una escalera'}.`);
      if(suited)return fold('R11','Solo tienes 2–2 y hay cuatro cartas del mismo palo en la mesa.');
      return raise1('R12','Con 2–2 como única pareja, la mesa no ofrece escalera abierta, doble hueco ni cuatro cartas del mismo palo.');
    }
    if(t===2){
      const pairs=`Con 2–2, tus mejores pares son ${pip(main)} y ${pip(second)} y tu kicker es ${pip(third)}.`;
      if(fourOutside)return fold('R13',`Aunque tienes dos pares con 2–2, hay cuatro cartas consecutivas del mismo palo (${suitedCards}) abiertas por ambos extremos.`);
      if(second>=10&&second<=13&&main>=11&&third>=9)return raise1('R14',`${pairs} Con los dos pares de 10 o más, basta kicker 9.`);
      if(second>=3&&second<=9&&main>=11&&third>=10)return raise1('R15',`${pairs} Con par bajo de 3 a 9 y alto de J o más, el mínimo es 10.`);
      if(second>=3&&second<=9&&main>=4&&main<=10&&third>=11)return raise1('R16',`${pairs} Si ambos pares están entre 3 y 10, necesitas kicker J o mejor.`);
      if(second===2&&main>=3)return raise1('R17',`${pairs} Tus doses todavía forman parte de la doble pareja.`);
      return fold('R18',`${pairs} Tus doses ya no forman pareja en las mejores cinco y el kicker no alcanza el mínimo de ${second>=10?'9':main>=11?'10':'J'}.`);
    }
    if(t===3)return raise1('R19','Tu par de doses se convirtió en trío. En este caso se paga siempre.');
    if(t===7){
      const intro=`Con 2–2 y póker de ${pip(main)} en la mesa, tu kicker es ${pip(second)}.`;
      if(!usesHole&&main>=3&&main<=8&&second<=9)return fold('R20',`${intro} Para póker de 3 a 8 necesitas 10 o más.`);
      if(!usesHole&&main>=9&&second<=8)return fold('R21',`${intro} Para póker de 9 a A necesitas 9 o más.`);
      return raise1('R22',usesHole?'Tus dos doses completan el póker. No es un póker compartido.':`${intro} Alcanzas el mínimo de ${main<=8?'10':'9'}.`);
    }
  }
  if(t===0){
    if(suited)return fold('R30','No tienes pareja y hay cuatro cartas del mismo palo en la mesa. Esta condición va antes de las combinaciones de cartas altas.');
    for(const [id,r,groups] of highCardGroups){
      if(hi!==r)continue;
      const match=groups.find(group=>[...group].every(ch=>allMask&(1<<ranks.indexOf(ch))));
      if(match)return raise1(id,`Tu carta privada más alta es ${pip(hi)} y entre tus cartas y la mesa aparecen ${showRanks(match)}. Esa combinación permite pagar sin pareja.`);
      return fold('R39',`Con ${pip(hi)} como mayor privada, falta una de estas combinaciones: ${groups.map(showRanks).join(', ')}.`);
    }
    return fold('R39',`Con ${showRanks(key)} y sin pareja, tu carta mayor no está en los grupos de pago con carta alta.`);
  }
  if(t===1){
    if(fourSF)return fold('R40',`Hay cuatro cartas hacia escalera de color (${suitedCards}). Esta excepción va antes que la pareja de ${pip(main)}, incluso si usas una carta propia.`);
    if(usesHole)return raise1('R41',`Tu pareja de ${pip(main)} incluye al menos una de tus cartas y no hay cuatro hacia escalera de color.`);
    if(fourth>=9)return raise1('R42',`Con la pareja compartida de ${pip(main)}, tus cartas de desempate son ${pip(second)}, ${pip(third)} y ${pip(fourth)}. Basta que la menor sea 9 o más. Esta regla va antes de revisar la escalera abierta.`);
    if(open)return fold('R43',`La pareja de ${pip(main)} está en la mesa, tu menor kicker es ${pip(fourth)} y la mesa tiene cuatro rangos consecutivos abiertos por ambos extremos.`);
    if(hi===13)return raise1('R44',`La pareja de ${pip(main)} es compartida, pero tu carta privada más alta es K y la mesa no tiene escalera abierta.`);
    if(hi>=9&&hi<=12&&main>=10)return raise1('R45',`Tu carta mayor es ${pip(hi)} (de 9 a Q) y la pareja compartida de ${pip(main)} alcanza el mínimo de 10.`);
    return fold('R49',`La pareja de ${pip(main)} está en la mesa. Tu menor kicker (${pip(fourth)}) no llega a 9 y tu ${pip(hi)} no cumple la excepción de K o de 9 a Q con pareja de 10 o más.`);
  }
  if(t===2){
    if(fourOutside)return fold('R50',`Hay cuatro cartas consecutivas del mismo palo (${suitedCards}) abiertas por ambos extremos. Esta excepción prevalece sobre la doble pareja.`);
    if(value>evaluate(board))return raise1('R51',`Tus cartas mejoran las cinco de la mesa. Cuentas con pares de ${pip(main)} y ${pip(second)} y kicker ${pip(third)}; mejorar solo el kicker también cuenta.`);
    if(third>=11)return raise1('R52',`Juegas la doble pareja de la mesa con kicker ${pip(third)}. Con J o más se paga.`);
    return fold('R59',`No mejoras la doble pareja de la mesa y el kicker ${pip(third)} es menor que J.`);
  }
  if(t===3){
    if(usesHole)return raise1('R60',`Tu trío de ${pip(main)} usa al menos una carta tuya.`);
    if(third>=9)return raise1('R61',`El trío es compartido y tu kicker menor es ${pip(third)}. Alcanza el mínimo de 9.`);
    if(hi===13)return raise1('R62',`El trío de ${pip(main)} está en la mesa. Con K como carta privada más alta se paga.`);
    if(hi>=9&&hi<=12&&main>=10)return raise1('R63',`Tienes ${pip(hi)} como mayor privada (9 a Q) y el trío compartido de ${pip(main)} es de 10 o más.`);
    return fold('R69',`El trío de ${pip(main)} es compartido. Tu menor kicker (${pip(third)}) no llega a 9 y tu ${pip(hi)} no activa las excepciones por carta alta.`);
  }
  if(t===7){
    if(usesHole)return raise1('R70',`Tus cartas contribuyen al póker de ${pip(main)}; no está completo en la mesa.`);
    if(second>=10)return raise1('R71',`El póker es compartido. Tu kicker ${pip(second)} alcanza el mínimo de 10.`);
    return fold('R79',`El póker de ${pip(main)} está en la mesa y tu kicker ${pip(second)} no llega a 10.`);
  }
  throw Error('Categoría de river no reconocida.');
}
function advancedDecision(hole,board){
  if(!Array.isArray(hole)||hole.length!==2||!Array.isArray(board)||![0,3,5].includes(board.length))throw RangeError('Se requieren dos cartas privadas y 0, 3 o 5 comunitarias.');
  const p=hole.map(cardId),b=board.map(cardId),cards=p.concat(b);
  if(new Set(cards).size!==cards.length)throw RangeError('El reparto contiene cartas repetidas.');
  const [hi,lo]=p.map(rank).sort((a,b)=>b-a),same=suit[p[0]]===suit[p[1]];
  if(!b.length)return preflop(hi,lo,same);
  const bySuit=masks(cards),value=score(bySuit),main=(value>>>16)&15;
  const fourSuit=bySuit.find(m=>count[m]===4)||0;
  const suitedCards=fourSuit?cards.filter(x=>bySuit[suit[x]]===fourSuit).sort((a,b)=>a-b).map(cardName).join(' '):'';
  const context={hi,lo,same,key:symbol(hi)+symbol(lo),pocket22:hi===2&&lo===2,board:b,value,t:category(value),
    main,second:(value>>>12)&15,third:(value>>>8)&15,fourth:(value>>>4)&15,usesHole:hi===main||lo===main,
    allMask:rankMask(cards.map(rank)),fourSuit,suitedCards,fourSF:!!fourSuit&&sequences.some(seq=>count[seq.all&fourSuit]===4),fourOutside:outside(fourSuit)};
  return b.length===3?flopRule(context):riverRule(context);
}
function recommend(hole,board){
  const {action,rule_id}=advancedDecision(hole,board);
  return {action,rule_id};
}
// Only individual practice belongs in an account. Rebuild payouts from cards and moves.
function practiceCopy(data){
  const bank=v=>Number.isInteger(v)&&v>0&&v<=MAX_BANK;
  const date=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
  const stake=s=>s&&chips.includes(s.ante)&&(s.trips===0||chips.includes(s.trips));
  const cards=(arr,n)=>Array.isArray(arr)&&arr.length===n&&arr.every(c=>Number.isInteger(c)&&c>=0&&c<52);
  function hand(h,id,closed){
    if(!stake(h)||h.id!==id||!cards(h.p,2)||!cards(h.d,2)||!cards(h.board,5)||
      new Set(h.p.concat(h.d,h.board)).size!==9||!Array.isArray(h.steps)||h.steps.length>(closed?3:2))return null;
    const steps=[];
    for(const [s,d] of h.steps.entries()){
      if(!d||d.s!==s||!actionSets[s].includes(d.a)||(d.a!==0&&(!closed||s!==h.steps.length-1)))return null;
      const step={s,a:d.a,hint:!!d.hint};
      if(typeof d.rule_id==='string'&&/^[A-Z0-9_-]{1,16}$/.test(d.rule_id))step.rule_id=d.rule_id;
      if(d.ev!==undefined){
        if(!Array.isArray(d.ev)||d.ev.length!==2||!d.ev.every(Number.isFinite)||
           ![d.n,d.w,d.l].every(v=>Number.isSafeInteger(v)&&v>=0)||d.n===0||d.w+d.l>d.n)return null;
        Object.assign(step,{ev:d.ev,n:d.n,w:d.w,l:d.l});
      }
      steps.push(step);
    }
    const copy={id,p:h.p,d:h.d,board:h.board,ante:h.ante,trips:h.trips,steps,hint:!!h.hint};
    if(closed){
      const play=steps.at(-1)?.a;
      if(!play||!date(h.time))return null;
      copy.time=h.time;copy.result=settle(copy,play);
    }
    return copy;
  }
  if(!Array.isArray(data?.sessions)||!Number.isInteger(data.selected)||!data.sessions[data.selected])return null;
  const sessions=[];
  for(const s of data.sessions){
    if(!stake(s)||!bank(s.initial)||!date(s.created)||!Array.isArray(s.hands)||!Array.isArray(s.refills))return null;
    const refills=[],hands=[];
    let funds=s.initial;
    for(const r of s.refills){
      if(!r||!date(r.time)||!bank(r.value))return null;
      refills.push({time:r.time,value:r.value});funds+=r.value;
    }
    for(const h of s.hands){
      const copy=hand(h,hands.length+1,true);
      if(!copy)return null;
      hands.push(copy);funds+=copy.result.net;
    }
    const active=s.active==null?null:hand(s.active,hands.length+1,false);
    if(s.active!=null&&!active)return null;
    if(active)funds-=2*active.ante+active.trips;
    if(funds<0||!Number.isSafeInteger(funds*2))return null;
    sessions.push({initial:s.initial,created:s.created,ante:s.ante,trips:s.trips,sound:!!s.sound,
      showLast:!!s.showLast&&!active&&hands.length>0,refills,hands,active});
  }
  return {sessions,selected:data.selected};
}

export { chips, MAX_BANK, DEFAULT_BANK, stages, suits, suitNames, types, blindOdds, tripsOdds,
  actionSets, actionName, fullDeck, suit, bit, rank, pip, cardName, visible, drawCards, dealNine,
  UNIT, category, score, masks, evaluate, handName, bestFive, settle, plays, advancedDecision, recommend, practiceCopy };
