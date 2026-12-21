
import engine from "./engine/engine.js";
import { decideWithRollouts } from "./engine/rollout.js";
import { DECK_COUNTS, TRAINING, winnerScore } from "./rules.js";
import { createPhysicalDeck, RANK_LABELS } from "./engine/card-identity.js";

const $=id=>document.getElementById(id);
const bridge=window.__PDKBridge;
const NAMES=RANK_LABELS;
const state={running:false,paused:false,stop:false,series:0,newWins:0,oldWins:0,game:0,seat:0,speed:1};
const delay=ms=>new Promise(r=>setTimeout(r,ms/state.speed));
let rngState=20261221;
function random(){rngState=(rngState+0x6D2B79F5)>>>0;let t=rngState;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}
const sum=h=>h.reduce((a,b)=>a+b,0);
const zero=()=>Array(13).fill(0);
const SUIT_GLYPHS={spade:"♠",club:"♣",heart:"♥",diamond:"♦",S:"♠",C:"♣",H:"♥",D:"♦",0:"♠",1:"♥",2:"♣",3:"♦"};
function cardEl(card,played=false){
  const rank=typeof card==="number"?card:card.rank;
  const suit=typeof card==="object"&&card?card.suit:null;
  const glyph=suit===null||suit===undefined?"":(SUIT_GLYPHS[suit]||String(suit));
  const e=document.createElement("div");
  e.className="duel-card"+(played?" played":"")+(glyph==="♥"||glyph==="♦"?" red":"");
  const face=document.createElement("span");face.className="duel-rank";face.textContent=NAMES[rank];
  const mark=document.createElement("i");mark.className="duel-suit";mark.textContent=glyph;
  e.append(face,mark);e.title=NAMES[rank]+(glyph?" "+glyph:"（花色未校准）");return e;
}
function renderHand(id,cards){
  const box=$(id);box.replaceChildren();
  [...cards].sort((a,b)=>b.rank-a.rank||a.copyIndex-b.copyIndex).forEach(c=>box.append(cardEl(c)));
}
function takePhysicalCards(cards,move){
  const picked=[];
  for(let r=12;r>=0;r--)for(let n=0;n<move.c[r];n++){
    const at=cards.findIndex(c=>c.rank===r);
    if(at>=0)picked.push(...cards.splice(at,1));
  }
  return picked;
}
function renderLast(cards,move){
  const box=$("duelLast");box.replaceChildren();
  if(move)cards.forEach((c,i)=>{
    const el=cardEl(c,true);box.append(el);
    requestAnimationFrame(()=>el.animate(
      [{opacity:0,transform:"translateY(34px) scale(.82) rotate("+((i%2?1:-1)*5)+"deg)"},
       {opacity:1,transform:"translateY(0) scale(1) rotate(0)"}],
      {duration:260,delay:i*24,easing:"cubic-bezier(.2,.8,.3,1)"}
    ));
  });
  $("duelLastText").textContent=move?move.t+" · "+move.n+"张":"当前无人压牌";
}
function markActiveSeat(turn,rolloutSeat){
  const oldSeat=$("duelOldHand").closest(".duel-seat");
  const newSeat=$("duelNewHand").closest(".duel-seat");
  oldSeat.classList.toggle("is-turn",turn!==rolloutSeat);
  newSeat.classList.toggle("is-turn",turn===rolloutSeat);
}
function installDuelControls(){
  const style=document.createElement("style");
  style.textContent=`
  #duelPanel{background:radial-gradient(90% 75% at 50% 45%,#23a862 0,#13804a 58%,#0a5535 100%);border:5px solid #e8a93a;border-radius:28px;box-shadow:0 0 0 3px #7a4a10,0 14px 30px #0008,0 0 34px #0004 inset;padding:12px 9px;gap:10px;overflow:hidden}
  #duelPanel h2{color:var(--gold);text-align:center;text-shadow:0 2px 0 #7a3b00;letter-spacing:1px}
  #duelPanel .duel-arena{display:flex;flex-direction:column;gap:9px;min-width:0}
  #duelPanel .duel-seat{background:#062f2580;border:2px solid #ffffff30;border-radius:16px;padding:9px 8px;min-width:0;transition:border-color .18s,box-shadow .18s}
  #duelPanel .duel-seat.is-turn{border-color:#ffd35a;box-shadow:0 0 0 2px #ffd35a55,0 0 18px #ffd35a55}
  #duelPanel .duel-seat h3{display:flex;align-items:center;gap:8px;color:#fff;font-size:15px;margin:0 0 8px}
  #duelPanel .duel-seat h3:before{content:"";width:28px;height:28px;display:inline-grid;place-items:center;border-radius:50%;background:linear-gradient(#e7f2ff,#9bbde8);border:2px solid #ffd35a;box-shadow:0 2px 5px #0007}
  #duelPanel #duelOldHand:before{content:""}
  #duelPanel .duel-cards{display:flex;flex-wrap:nowrap;gap:0;align-items:center;min-height:76px;overflow-x:auto;overflow-y:hidden;padding:3px 2px 7px;scrollbar-width:thin}
  #duelPanel .duel-card{width:46px;height:66px;flex:0 0 46px;box-sizing:border-box;border-radius:7px;background:linear-gradient(160deg,#fff 60%,#f1ead8);color:var(--ink);border:1px solid #0005;box-shadow:-2px 1px 5px #0005;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;padding:4px 0 0 5px;font:800 17px/1.05 var(--f);text-align:left;position:relative}
  #duelPanel .duel-seat .duel-card+ .duel-card{margin-left:-21px}
  #duelPanel .duel-card.red{color:var(--red)}
  #duelPanel .duel-card .duel-rank{font:800 17px/1.05 var(--f)}
  #duelPanel .duel-card .duel-suit{font-style:normal;font-size:15px;line-height:1.1}
  #duelPanel .duel-center{background:#073e2b99;border:1px solid #ffd35a99;border-radius:17px;padding:10px 8px;min-height:148px;display:flex;flex-direction:column;justify-content:center;gap:7px}
  #duelPanel #duelTurn{font-weight:900;color:#ffe18a}
  #duelPanel #duelLast{justify-content:center;flex-wrap:wrap;overflow:visible;min-height:76px}
  #duelPanel #duelLast .duel-card{margin:0 2px;box-shadow:0 4px 9px #0006}
  #duelPanel #duelLastText{font-size:13px;color:#fff}
  #duelPanel .duel-status{color:#ffe18a}
  #duelPanel .duel-actions{gap:8px}
  #duelPanel .duel-result{color:#ffe18a;text-shadow:0 2px 4px #0008}
  #duelPanel #duelReason,#duelPanel #duelLog{background:#063a2c99;border-radius:10px;padding:9px;color:#e4f5e8}
  #duelPanel .duel-speed{display:flex;align-items:center;justify-content:center;gap:9px;flex-wrap:wrap;color:var(--ivory);font-size:13px}
  #duelPanel .duel-speed input{width:min(190px,45vw);accent-color:var(--gold)}
  #duelPanel .duel-version{font-size:11px;color:var(--gold);margin-left:8px}
  @media(max-width:430px){#duelPanel .duel-card{width:43px;height:62px;flex-basis:43px}#duelPanel .duel-seat .duel-card+.duel-card{margin-left:-23px}#duelPanel .duel-center{min-height:132px}}
  `;
  document.head.append(style);
  const title=document.querySelector("#duelPanel h2");
  if(title&&!$("duelVersion")){const v=document.createElement("small");v.id="duelVersion";v.className="duel-version";v.textContent="v1.2.0";title.append(v)}
  const seats=document.querySelector("#duelPanel .duel-seats");
  const oldSeat=$("duelOldHand").closest(".duel-seat");
  const newSeat=$("duelNewHand").closest(".duel-seat");
  const center=document.querySelector("#duelPanel .duel-center");
  if(seats&&oldSeat&&newSeat&&center&&!seats.classList.contains("duel-arena")){
    seats.classList.add("duel-arena");
    oldSeat.querySelector("h3").firstChild.textContent="旧模型（上方） ";
    newSeat.querySelector("h3").firstChild.textContent="新模型（下方） ";
    seats.replaceChildren(oldSeat,center,newSeat);
  }
  const actions=document.querySelector(".duel-actions");
  if(actions&&!$("duelSpeed")){
    const wrap=document.createElement("label");wrap.className="duel-speed";
    wrap.innerHTML='<span>对局速度</span><input id="duelSpeed" type="range" min="0.25" max="4" step="0.25" value="1"><b id="duelSpeedValue">1.0×</b>';
    actions.insertAdjacentElement("afterend",wrap);
    $("duelSpeed").addEventListener("input",e=>{
      state.speed=Number(e.target.value);
      $("duelSpeedValue").textContent=state.speed.toFixed(2).replace(/0+$/,"").replace(/\.$/,"")+"×";
    });
  }
}
installDuelControls();
function renderScore(){$("duelScore").textContent="新模型 "+state.newWins+" 胜 · 旧模型 "+state.oldWins+" 胜"}
function status(t){$("duelStatus").textContent=t}
function makeDeal(first){
  const deck=createPhysicalDeck().map(c=>({...c,rank:c.rankIndex,proxy:c.rankIndex===0&&c.copyIndex===0}));
  for(let i=deck.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
  if(first){const at=deck.findIndex(c=>c.proxy);if(at>=30){const j=Math.floor(random()*30);[deck[at],deck[j]]=[deck[j],deck[at]]}}
  const physicalHands=[deck.slice(0,15),deck.slice(15,30)];
  const hands=physicalHands.map(cards=>{const counts=zero();for(const c of cards)counts[c.rank]++;return counts});
  const at=deck.slice(0,30).findIndex(c=>c.proxy);
  return {hands,physicalHands,proxyOwner:at<15?0:1};
}
function makeView(hands,played,passes,turn,last){
  const other=1-turn;
  const enrich=(list,seat)=>list.map(p=>({combo:p.combo,later:played[seat].map((n,r)=>n-p.playedAt[r])}));
  return {hand:hands[turn].slice(),unseen:DECK_COUNTS.map((n,r)=>n-hands[turn][r]-played[0][r]-played[1][r]),
    oppN:sum(hands[other]),last,must:true,passes:enrich(passes[other],other),myPasses:enrich(passes[turn],turn),turn};
}
async function waitIfPaused(){
  while(state.paused&&!state.stop)await delay(100);
}
function moveLabel(m){return m?m.t+" "+m.c.map((n,r)=>n?NAMES[r]+"×"+n:"").filter(Boolean).join(" "):"不要"}
async function playGame(deal,leader,first,rolloutSeat){
  const hands=deal.hands.map(h=>h.slice()),physicalHands=deal.physicalHands.map(h=>h.slice()),played=[zero(),zero()],passes=[[],[]],bombs=[0,0];
  let turn=leader,last=null,firstPending=first,step=0,lastBy=null;
  renderHand("duelNewHand",physicalHands[rolloutSeat]);renderHand("duelOldHand",physicalHands[1-rolloutSeat]);
  $("duelNewCount").textContent="15张";$("duelOldCount").textContent="15张";renderLast([],null);
  while(step++<120&&!state.stop){
    await waitIfPaused();
    markActiveSeat(turn,rolloutSeat);
    const other=1-turn,view=makeView(hands,played,passes,turn,last);
    let moves=engine.legal(hands[turn],sum(hands[other]),last,6);
    if(firstPending&&turn===deal.proxyOwner)moves=moves.filter(m=>m.c[0]>0);
    if(!moves.length){
      passes[turn].push({combo:last,playedAt:played[turn].slice()});
      $("duelTurn").textContent=(turn===rolloutSeat?"新模型":"旧模型")+" 要不起，轮到对方";
      last=null;lastBy=null;turn=other;renderLast([],null);await delay(260);continue;
    }
    let move=moves.find(m=>m.n===sum(hands[turn]));
    let thought="";
    if(!move){
      if(moves.length===1)move=moves[0];
      else if(turn===rolloutSeat){
        const result=decideWithRollouts(view,{top:5,worlds:8,ms:120,prior:.5,random});
        move=result.m;
        thought=result.why||("新模型抽样推演 "+(result.worlds||0)+" 种对手手牌；比较 "+(result.list||[]).length+" 种候选出法。");
      }else move=engine.decide(view,1).m;
    }
    if(!move){passes[turn].push({combo:last,later:played[turn].slice()});last=null;turn=other;continue}
    const playedPhysical=takePhysicalCards(physicalHands[turn],move);
    for(let r=0;r<13;r++){hands[turn][r]-=move.c[r];played[turn][r]+=move.c[r]}
    if(move.t==="炸弹")bombs[turn]++;
    firstPending=false;last=move;lastBy=turn;
    const model=turn===rolloutSeat?"新模型":"旧模型";
    $("duelTurn").textContent=model+" 出牌："+moveLabel(move);
    renderHand("duelNewHand",physicalHands[rolloutSeat]);renderHand("duelOldHand",physicalHands[1-rolloutSeat]);
    markActiveSeat(turn,rolloutSeat);
    $("duelNewCount").textContent=sum(hands[rolloutSeat])+"张";
    $("duelOldCount").textContent=sum(hands[1-rolloutSeat])+"张";
    renderLast(playedPhysical,move);
    if(thought)$("duelReason").textContent="本手推演依据："+thought;
    const log=$("duelLog"),line=document.createElement("div");line.textContent="第"+state.game+"局 · "+model+"："+moveLabel(move);log.prepend(line);
    if(sum(hands[turn])===0){
      const score=winnerScore(sum(hands[other]),bombs[turn],bombs[other]);
      const winner=turn===rolloutSeat?"新模型":"旧模型";
      if(turn===rolloutSeat)state.newWins++;else state.oldWins++;
      renderScore();$("duelTurn").textContent=winner+" 获胜";
      $("duelReason").textContent="本局结束。赢家："+winner+"；输家剩余 "+sum(hands[other])+" 张；本局计分 "+score+"。";
      await delay(900);
      return {winner:turn,score};
    }
    turn=other;
    markActiveSeat(turn,rolloutSeat);
    await delay(360);
  }
  return null;
}
async function runSeries(){
  if(state.running)return;
  state.running=true;state.paused=false;state.stop=false;
  state.newWins=0;state.oldWins=0;state.game=0;state.series++;
  state.seat=state.series%2===1?0:1;
  rngState=(20261221+state.series*7919)>>>0;
  $("duelLog").replaceChildren();$("duelPause").disabled=false;$("duelStop").disabled=false;$("duelStart").disabled=true;
  $("duelPause").textContent="暂停";renderScore();
  let previousWinner=null;
  const rolloutSeat=state.seat;
  for(let i=0;i<TRAINING.gamesPerRound&&!state.stop;i++){
    await waitIfPaused();state.game=i+1;
    const first=i===0,deal=makeDeal(first),leader=first?deal.proxyOwner:previousWinner;
    status("第 "+(i+1)+"/10 局 · 新模型坐 "+(rolloutSeat===0?"左边":"右边")+" · "+(first?"首局强制点数3先出":"上一局赢家先出"));
    const result=await playGame(deal,leader,first,rolloutSeat);
    if(result)previousWinner=result.winner;
  }
  state.running=false;state.paused=false;
  $("duelPause").disabled=true;$("duelStop").disabled=true;$("duelStart").disabled=false;
  $("duelPause").textContent="暂停";
  status(state.stop?"对局已停止":"十局对战完成");
  $("duelReason").textContent="本轮结果：新模型 "+state.newWins+" 胜，旧模型 "+state.oldWins+" 胜。下一轮会交换座位。";
}
$("autoDuel").addEventListener("click",()=>{
  document.querySelector(".table").hidden=true;
  $("duelPanel").classList.add("open");
  if(!state.running)runSeries();
});
$("duelStart").addEventListener("click",runSeries);
$("duelPause").addEventListener("click",()=>{
  if(!state.running)return;
  state.paused=!state.paused;$("duelPause").textContent=state.paused?"继续":"暂停";
  status(state.paused?"已暂停":"继续对局中");
});
$("duelStop").addEventListener("click",()=>{state.stop=true;state.paused=false;status("正在停止…")});
$("duelBack").addEventListener("click",()=>{
  state.stop=true;state.paused=false;
  $("duelPanel").classList.remove("open");document.querySelector(".table").hidden=false;
});
$("hint").onclick=async()=>{
  const v=bridge.getView();
  if(v.turn!==0||document.querySelector(".table").hidden){bridge.say("请轮到你出牌时使用提示");return}
  const button=$("hint");button.disabled=true;bridge.say("新模型正在抽样推演…");
  try{
    const result=decideWithRollouts(v,{top:5,worlds:8,ms:120,prior:.5});
    const candidates=(result.list||[]).slice(0,5).map(x=>({m:x.m,pts:x.pts,blend:x.blend,q:x.q}));
    const summary=result.why||("模型已完成候选出法比较，但当前局面无法生成更详细的理由。");
    bridge.selectHint(result.m,{summary,candidates});
  }catch(e){bridge.say("新模型计算失败："+e.message)}
  finally{button.disabled=false}
};
