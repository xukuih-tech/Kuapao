import { NET } from "./model.js";
import { DECK_COUNTS, TRAINING } from "../rules.js";
import { createPhysicalDeck } from "./card-identity.js";

function Engine(){
const sum=h=>{let s=0;for(let i=0;i<13;i++)s+=h[i];return s};
const high=h=>{for(let i=12;i>=0;i--)if(h[i])return i;return -1};
function mk(t,r,k,cards){const n=cards.reduce((a,b)=>a+b,0);return{t,r,k,n,c:cards}}
const zero=()=>[0,0,0,0,0,0,0,0,0,0,0,0,0];
function kickers(h,base,need,limit){ // 带牌：优先带零散小牌
  const rest=h.map((v,i)=>v-base[i]);const items=[];
  for(let i=0;i<13;i++){const v=rest[i];for(let j=0;j<v;j++)items.push({i,w:i+(v===2?13:v===3?30:v===4?60:0)+(i>=11?20:0)})}
  items.sort((a,b)=>a.w-b.w);
  const out=[],seen=new Set();
  const add=list=>{const c=base.slice();list.forEach(x=>c[x.i]++);const key=c.join('');if(!seen.has(key)){seen.add(key);out.push(c)}};
  if(items.length<=need){add(items);return out}
  add(items.slice(0,need));
  for(let s=1;s<limit&&need-1+s<items.length;s++)add(items.slice(0,need-1).concat(items[need-1+s]));
  for(let s=1;s<limit&&need+s<=items.length;s++)add(items.slice(s,s+need));
  return out.slice(0,limit);
}
function all(h,limit){
  const m=[],total=sum(h);
  for(let r=0;r<13;r++){
    for(const[t,q]of[['单张',1],['对子',2],['炸弹',4]])if(h[r]>=q){const c=zero();c[r]=q;m.push(mk(t,r,1,c))}
  }
  for(const[t,q,min]of[['顺子',1,5],['连对',2,2]])
    for(let s=0;s<12;s++){const c=zero();for(let e=s;e<12&&h[e]>=q;e++){c[e]=q;if(e-s+1>=min)m.push(mk(t,e,e-s+1,c.slice()))}}
  for(let s=0;s<13;s++){const base=zero();
    for(let e=s;e<13&&h[e]>=3&&(e<12||s===e);e++){base[e]=3;const k=e-s+1,need=Math.min(2*k,total-3*k);
      for(const c of kickers(h,base,need,limit))m.push(mk(k>1?'飞机':'三带',e,k,c));}}
  if(total>4)for(let r=0;r<13;r++)if(h[r]===4){const base=zero();base[r]=4;
    for(const c of kickers(h,base,Math.min(3,total-4),limit))m.push(mk('四带三',r,1,c));}
  return m;
}
const beats=(a,l)=>a.t==='炸弹'?(l.t!=='炸弹'||a.r>l.r):(a.t===l.t&&a.k===l.k&&a.r>l.r);
// 合法出法；oppN 为对方张数
function legal(h,oppN,last,limit){
  let m=all(h,limit||3);
  if(last)m=m.filter(x=>beats(x,last));
  if(oppN===1){const top=high(h);m=m.filter(x=>x.t!=='单张'||x.r===top)}
  return m;
}
// 把选中的牌认成牌型；返回所有可能
function classify(sel,h){
  const n=sum(sel);if(!n)return[];
  return all(sel,40).filter(x=>x.n===n&&x.c.every((v,i)=>v===sel[i])&&
    (x.t==='四带三'?(x.n===7||n===sum(h)):!(x.t==='三带'||x.t==='飞机')||x.n===5*x.k||(x.n<5*x.k&&n===sum(h))));
}
function turns(h){ // 估计出完还要几手
  const c=h.slice();let t=0,trip=0,small=0;
  for(let r=0;r<13;r++)if(c[r]===4){t+=.3;c[r]=0}
  for(let r=0;r<13;r++)if(c[r]===3){trip++;c[r]=0}
  for(let again=true;again;){again=false;
    for(let s=0;s<8&&!again;s++){let e=s;while(e<12&&c[e])e++;if(e-s>=5){for(let i=s;i<e;i++)c[i]--;t++;again=true}}}
  for(let r=0;r<13;r++){if(c[r]===2&&r<11&&c[r+1]===2){let e=r;while(e<12&&c[e]===2){c[e]=0;e++}t++}}
  for(let r=0;r<13;r++)if(c[r])small++;
  return t+trip+Math.max(0,small-2*trip);
}
const STOP={};
function solve(me,op,last,must,ctx){ // 明牌搜索：轮到 me 是否必胜
  if(--ctx.nodes<0)throw STOP;
  let a=0,b=0;for(let i=0;i<13;i++){a=a*5+me[i];b=b*5+op[i]}
  const key=a+','+b+(last?','+last.t+last.r+'.'+last.k:'');
  const got=ctx.memo.get(key);if(got!==undefined)return got;
  const mine=sum(me),moves=legal(me,sum(op),last,3);
  moves.sort((x,y)=>(y.n===mine)-(x.n===mine)||(x.t==='炸弹')-(y.t==='炸弹')||y.n-x.n||x.r-y.r);
  let win=false;
  for(const m of moves){
    if(m.n===mine){win=true;break}
    if(!solve(op,me.map((v,i)=>v-m.c[i]),m,must,ctx)){win=true;break}
  }
  if(!win&&last&&(!must||!moves.length))win=!solve(op,me,null,must,ctx);
  ctx.memo.set(key,win);return win;
}
function sample(v){ // 按公开信息猜对方手牌
  const pool=[];for(let r=0;r<13;r++)for(let i=0;i<v.unseen[r];i++)pool.push(r);
  let h;
  for(let tries=0;tries<300;tries++){
    for(let i=0;i<v.oppN;i++){const j=i+Math.floor(RNG()*(pool.length-i));[pool[i],pool[j]]=[pool[j],pool[i]]}
    h=zero();for(let i=0;i<v.oppN;i++)h[pool[i]]++;
    if(v.passes.every(p=>{const then=h.map((x,i)=>x+p.later[i]);return!all(then,1).some(m=>beats(m,p.combo))}))break;
  }
  return h;
}
// v: {hand,unseen,oppN,last,must,passes}  只用自己看得到的信息，不偷看
function analyze(v,ms){
  const mine=sum(v.hand);
  const cand=legal(v.hand,v.oppN,v.last,6).filter(m=>!v.forceSpadeThree||m.c[0]>0);
  if(v.last&&(!v.must||!cand.length))cand.push(null);
  if(cand.length<=1)return{m:cand[0]||null,why:cand[0]?'只有这一种合法出法，不用算':'没有能管上的牌，只能不要'};
  const done=cand.find(m=>m&&m.n===mine);if(done)return{m:done,why:'这一手能直接出完'};
  const score=cand.map(()=>0),end=Date.now()+ms,has=zero();let worlds=0,solved=0,bomb=0;
  const rest=cand.map(m=>m?v.hand.map((x,i)=>x-m.c[i]):v.hand);
  while(worlds<80&&(Date.now()<end||worlds<4)){
    const op=sample(v),memo=new Map();
    for(let r=0;r<13;r++)if(op[r])has[r]++;
    if(op.some(x=>x===4))bomb++;
    for(let i=0;i<cand.length;i++){
      const m=cand[i],ctx={nodes:20000,memo};let s;
      try{s=solve(op,rest[i],m,v.must,ctx)?0:1;solved++}
      catch(e){if(e!==STOP)throw e;s=1/(1+Math.exp((turns(rest[i])-turns(op)+(m?0:.8))*.9))}
      score[i]+=s;
    }
    worlds++;
  }
  let best=0,bv=-1e9;
  cand.forEach((m,i)=>{
    let val=score[i]/worlds-.012*turns(rest[i]);
    if(m){val+=.001*m.n-.0006*m.r*m.n;if(m.t==='炸弹')val-=.01}
    if(val>bv){bv=val;best=i}
  });
  return{m:cand[best],worlds,solved:solved/(worlds*cand.length),bomb:bomb/worlds,has:has.map(x=>x/worlds),
    list:cand.map((m,i)=>({m,win:score[i]/worlds,left:turns(rest[i])})).sort((a,b)=>b.win-a.win)};
}
const think=(v,ms)=>analyze(v,ms).m;
const TYPES=['单张','对子','炸弹','顺子','连对','三带','飞机','四带三'];
let W=null;
function decodeWeights(net){
  const bin=atob(net.w),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
  const q=new Int16Array(u.buffer),sizes=[354*256,256,256*128,128,128*128,128,128,1];let off=0;
  return sizes.map((n,k)=>{const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=q[off+i]*net.s[k];off+=n;return a});
}
function setNet(net){W=decodeWeights(net);}
const A=new Float32Array(256),B=new Float32Array(128),C=new Float32Array(128);
function layer(x,w,b,out){
  const n=out.length;out.set(b);
  for(let j=0;j<x.length;j++){const v=x[j];if(v<=0)continue;const o=j*n;for(let i=0;i<n;i++)out[i]+=v*w[o+i]}
  for(let i=0;i<n;i++)if(out[i]<0)out[i]=0;
}
let TAP=null; // 训练时用来取出网络输入，平时为空
function encode(v,m){TAP=new Float32Array(354);try{value(v,m);return TAP}finally{TAP=null}}
// 局面打分：出 m 之后对自己有多有利，约在 -1 到 1 之间
function value(v,m,weights=W){
  const improved=!!(weights&&!Array.isArray(weights)&&weights.heuristic);
  const heuristicWeight=improved?weights.heuristicWeight:0;
  if(improved)weights=weights.weights;
  const[w0,b0,w1,b1,w2,b2,w3,b3]=weights;
  A.set(b0);
  const add=(i,x)=>{if(TAP)TAP[i]+=x;const o=i*256;for(let j=0;j<256;j++)A[j]+=x*w0[o+j]};
  const after=m?v.hand.map((x,i)=>x-m.c[i]):v.hand,pool=v.unseen;
  for(let r=0;r<13;r++){
    for(let i=0;i<after[r];i++)add(r*4+i,1);
    if(m)for(let i=0;i<m.c[r];i++)add(52+r*4+i,1);
    for(let i=0;i<pool[r];i++)add(104+r*4+i,1);
  }
  let p=156;
  add(p+(m?TYPES.indexOf(m.t):8),1);p+=9;if(m)add(p+m.k-1,1);p+=12;if(m)add(p+m.r,1);p+=13;
  const l=v.last;
  add(p+(l?TYPES.indexOf(l.t):8),1);p+=9;if(l)add(p+l.r,1);p+=13;if(l)add(p+l.k-1,1);p+=12;
  const an=sum(after);add(p+v.oppN,1);p+=16;add(p+an,1);p+=16;
  const low={};for(const x of v.passes){const t=TYPES.indexOf(x.combo.t);if(t!==2&&(low[t]===undefined||x.combo.r<low[t]))low[t]=x.combo.r}
  [0,1,3,4,5,6,7].forEach((t,slot)=>{if(low[t]!==undefined)add(p+slot*13+low[t],1)});p+=91;
  let top=-1,singles=0,bombs=0,above=0;
  for(let r=0;r<13;r++){if(after[r])top=r;if(after[r]===1)singles++;if(after[r]===4)bombs++}
  for(let r=Math.max(top+1,0);r<13;r++)above+=pool[r];
  const tn=turns(after);
  add(p,tn/6);add(p+1,above/10);if(!above&&an)add(p+2,1);add(p+3,singles/6);if(bombs)add(p+4,bombs);if(tn<=1)add(p+5,1);if(v.passes.length)add(p+6,1);
  for(let j=0;j<256;j++)if(A[j]<0)A[j]=0;
  layer(A,w1,b1,B);layer(B,w2,b2,C);
  let y=b3[0];for(let i=0;i<128;i++)y+=C[i]*w3[i];
  if(improved&&m){
    const before=v.hand,after=v.hand.map((x,i)=>x-m.c[i]);
    const beforeTurns=turns(before),afterTurns=turns(after);
    let brokenPairs=0,brokenTrips=0,spentHigh=0,spentLow=0;
    for(let r=0;r<13;r++){
      if(before[r]>=2&&after[r]===1)brokenPairs++;
      if(before[r]>=3&&after[r]===2)brokenTrips++;
      spentHigh+=m.c[r]*Math.max(0,r-7)/5;
      spentLow+=m.c[r]*Math.max(0,6-r)/6;
    }
    const opp=v.oppN||15;
    const pressure=opp<=3?1:opp<=5?.65:.25;
    const lead=!v.last;
    let h=(beforeTurns-afterTurns)*.22-brokenPairs*.055-brokenTrips*.09;
    h+=spentLow*.018-spentHigh*.035;
    if(m.t==='炸弹')h-=opp<=2?-.08:.13;
    if(lead)h+=m.n*.012;
    else h+=pressure*(m.r/12)*.07;
    if(afterTurns<=1)h+=.08;
    y+=heuristicWeight*h;
  }
  return y;
}

function fast(v,ms,endgame){
  const mine=sum(v.hand);
  const cand=legal(v.hand,v.oppN,v.last,6).filter(m=>!v.forceSpadeThree||m.c[0]>0);
  if(!cand.length)return{m:null,why:'没有能管上的牌，只能不要'};
  if(cand.length===1)return{m:cand[0],why:'只有这一种合法出法，不用算'};
  const done=cand.find(m=>m&&m.n===mine);if(done)return{m:done,why:'这一手能直接出完'};
  const list=cand.map(m=>{const q=value(v,m);return{m,q,pts:q*20}});
  // 公开信息能推出的对手牌（只用于残局推演和复盘说明）
  const has=zero();let bomb=0,worlds=0,solved=0;
  const end=Date.now()+ms;
  while(worlds<80&&(worlds<8||Date.now()<end)){
    const op=sample(v);
    for(let r=0;r<13;r++)if(op[r])has[r]++;
    if(op.some(x=>x===4))bomb++;
    worlds++;
  }
  list.sort((a,b)=>b.q-a.q);
  return{m:list[0].m,net:true,worlds,bomb:bomb/worlds,has:has.map(x=>x/worlds),list};
}
const DECK=DECK_COUNTS;
function forceSpadeThreeLead(moves,hasSpadeThree){return hasSpadeThree?moves.filter(m=>m.c[0]>0):moves;}
function takePhysicalCards(hand,rankCounts){
  if(!hand)return [];
  const selected=[];
  for(let rankIndex=0;rankIndex<rankCounts.length;rankIndex++){
    let need=rankCounts[rankIndex];
    for(let i=hand.length-1;i>=0&&need>0;i--){if(hand[i].rankIndex===rankIndex){selected.push(hand[i]);hand.splice(i,1);need--;}}
    if(need)throw new Error(`Physical hand is missing ${need} card(s) of rank ${rankIndex}`);
  }
  return selected.map(card=>({...card}));
}
function playout(v,op,policies=[W,W],firstLeadProxyOwner=null,trace=null,physicalDeal=null){ // 假定对手拿着 op；两方可使用不同策略权重
  const hands=[v.hand.slice(),op.slice()];
  const physicalHands=physicalDeal?physicalDeal.hands.map(cards=>cards.slice()):null;
  const played=DECK.map((x,i)=>x-v.hand[i]-v.unseen[i]);
  const passes=[v.myPasses.slice(),v.passes.slice()];
  let turn=v.turn,last=v.last,firstPlayPending=true;
  for(let step=0;step<80;step++){
    const p=turn,o=1-p;
    if(!trace&&sum(hands[p])+sum(hands[o])<=14){
      try{return solve(hands[p],hands[o],last,v.must,{nodes:3000,memo:new Map()})===(p===0)}catch(e){if(e!==STOP)throw e}
    }
    let cand=legal(hands[p],sum(hands[o]),last,6);
    if(firstPlayPending&&p===firstLeadProxyOwner)cand=forceSpadeThreeLead(cand,true);
    if(!cand.length){if(trace)trace.moves.push({seat:p,action:"pass",last:last?{type:last.t,rank:last.r,length:last.k}:null,remaining:sum(hands[p]),physicalCards:[]});passes[p].push({combo:last});last=null;turn=o;continue}
    let m=cand[0];
    const n=sum(hands[p]),out=cand.find(c=>c.n===n);
    if(out){if(trace)trace.moves.push({seat:p,action:"play",cards:out.c.map((n,r)=>n?{rank:r,count:n}:null).filter(Boolean),physicalCards:takePhysicalCards(physicalHands?.[p],out.c),combo:{type:out.t,rank:out.r,length:out.k,count:out.n},remainingBefore:n,remainingAfter:0,winningPlay:true});return p===0;}
    if(cand.length>1){
      const view={hand:hands[p],unseen:DECK.map((x,i)=>x-hands[p][i]-played[i]),oppN:sum(hands[o]),last,passes:passes[o]};
      let best=-1e9;for(const c of cand){const q=value(view,c,policies[p]);if(q>best){best=q;m=c}}
    }
    if(trace)trace.moves.push({seat:p,action:"play",cards:m.c.map((n,r)=>n?{rank:r,count:n}:null).filter(Boolean),physicalCards:takePhysicalCards(physicalHands?.[p],m.c),combo:{type:m.t,rank:m.r,length:m.k,count:m.n},remainingBefore:sum(hands[p]),remainingAfter:sum(hands[p])-m.n});
    else if(physicalHands)takePhysicalCards(physicalHands[p],m.c);
    for(let i=0;i<13;i++){hands[p][i]-=m.c[i];played[i]+=m.c[i]}
    last=m;turn=o;firstPlayPending=false;
  }
  return false;
}

let RNG=Math.random;
function seeded(seed){let x=seed>>>0;return()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
function evaluateModels(netA,netB,games=64,seed=1,options={}){
  // A training round is exactly ten games: game 1 forces the dealt spade three;
  // games 2-10 are led by the winner of the immediately preceding game.
  const oldRng=RNG;RNG=seeded(seed);
  const a=options.improvedA?{weights:decodeWeights(netA),heuristic:true,heuristicWeight:options.heuristicWeight??.8}:decodeWeights(netA);
  const b=options.improvedB?{weights:decodeWeights(netB),heuristic:true,heuristicWeight:options.heuristicWeight??.8}:decodeWeights(netB);
  const recordings=[];
  const rounds=Math.max(1,Math.ceil(games/TRAINING.gamesPerRound)),totalGames=rounds*TRAINING.gamesPerRound;
  let winsA=0,winsB=0,firstLeadProxySeat0=0,firstLeadProxySeat1=0,firstLeadProxyUndealt=0;
  let firstDealSeat0=0,firstDealSeat1=0,firstDealUndealt=0,winnerLedGames=0,forcedFirstGames=0;
  try{
    for(let round=0;round<rounds;round++){
      // Keep model seats fixed throughout a ten-game round; alternate seats next round.
      const aFirst=round%2===0,policies=aFirst?[a,b]:[b,a];
      let previousWinnerSeat=null;
      for(let gameInRound=0;gameInRound<TRAINING.gamesPerRound;gameInRound++){
        const pool=createPhysicalDeck().map(card=>({...card,r:card.rankIndex,firstLeadProxy:card.rankIndex===0&&card.copyIndex===0}));
        for(let i=pool.length-1;i>0;i--){const j=Math.floor(RNG()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
        // Suit mapping is not verified yet: use a clearly labelled rank-3 proxy for deterministic opener tests, never claim it is the real spade three.
        if(gameInRound===0){
          const threeAt=pool.findIndex(card=>card.firstLeadProxy);
          if(threeAt>=30){const dealtAt=Math.floor(RNG()*30);[pool[threeAt],pool[dealtAt]]=[pool[dealtAt],pool[threeAt]];}
        }
        const h0=zero(),h1=zero();let firstLeadProxyOwner=null;
        for(let i=0;i<15;i++){h0[pool[i].r]++;if(pool[i].firstLeadProxy)firstLeadProxyOwner=0;}
        for(let i=15;i<30;i++){h1[pool[i].r]++;if(pool[i].firstLeadProxy)firstLeadProxyOwner=1;}
        if(firstLeadProxyOwner===0)firstLeadProxySeat0++;else if(firstLeadProxyOwner===1)firstLeadProxySeat1++;else firstLeadProxyUndealt++;
        let turn;
        if(gameInRound===0){
          forcedFirstGames++;
          if(firstLeadProxyOwner===0)firstDealSeat0++;else if(firstLeadProxyOwner===1)firstDealSeat1++;else firstDealUndealt++;
          turn=firstLeadProxyOwner;
        }else{
          winnerLedGames++;
          turn=previousWinnerSeat;
        }
        const hand=h0,op=h1;
        const unseen=DECK.map((n,i)=>n-hand[i]);
        const v={hand,unseen,oppN:15,last:null,must:true,passes:[],myPasses:[],turn};
        const physicalHands=[pool.slice(0,15),pool.slice(15,30)];
        const physicalDeal={hands:physicalHands};
        const record=options.recordGames&&recordings.length<options.recordGames?{round:round+1,game:gameInRound+1,modelASeat:aFirst?0:1,firstLeader:turn,firstLeadProxyHolderSeat:firstLeadProxyOwner,initialHands:[h0.slice(),h1.slice()],physicalInitialHands:physicalHands.map(hand=>hand.map(card=>({...card}))),physicalUndealt:pool.slice(30).map(card=>({...card})),undealt:pool.slice(30).map(x=>x.r).sort((x,y)=>x-y),moves:[]}:null;
        const firstSeatWon=playout(v,op,policies,gameInRound===0?firstLeadProxyOwner:null,record,physicalDeal);
        if(record){record.winnerSeat=firstSeatWon?0:1;record.winnerModel=firstSeatWon===(aFirst?true:false)?"A":"B";recordings.push(record)}
        previousWinnerSeat=firstSeatWon?0:1;
        const modelAWon=aFirst?firstSeatWon:!firstSeatWon;
        if(modelAWon)winsA++;else winsB++;
      }
    }
  } finally {RNG=oldRng}
  return{games:totalGames,requestedGames:games,rounds,gamesPerRound:TRAINING.gamesPerRound,winsA,winsB,scoreA:winsA/totalGames,seed,
    firstLeadProxySeat0,firstLeadProxySeat1,firstLeadProxyUndealt,firstLeadProxyForcedGames:forcedFirstGames,
    roundAudit:{rounds,gamesPerRound:10,forcedFirstGames,winnerLedGames,firstDealSeat0,firstDealSeat1,firstDealUndealt},recordings};
}

function winrate(v,ms){
  const end=Date.now()+ms;let n=0,w=0;
  while(n<300&&(n<24||Date.now()<end)){if(playout(v,sample(v)))w++;n++}
  return w/n;
}
function benchmark(v,ms){
  const duration=Math.max(1000,Math.min(60000,Number(ms)||10000));
  const start=Date.now(),end=start+duration;let games=0,wins=0;
  while(Date.now()<end){if(playout(v,sample(v)))wins++;games++}
  const elapsedMs=Date.now()-start;
  return{games,wins,losses:games-wins,elapsedMs,gamesPerSecond:games/(elapsedMs/1000)};
}
const decide=(v,ms)=>v.must&&W?fast(v,30,0):analyze(v,ms);
return{sum,high,all,legal,beats,classify,think,analyze,decide,winrate,benchmark,setNet,evaluateModels,forceSpadeThreeLead,value,encode,decodeWeights};
}

export const engine = Engine();
engine.setNet(NET);
export { Engine };
export default engine;
