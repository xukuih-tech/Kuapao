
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
  if(move)cards.forEach(c=>box.append(cardEl(c,true)));
  $("duelLastText").textContent=move?move.t+" · "+move.n+"张":"当前无人压牌";
}
function installDuelControls(){
  const style=document.createElement("style");
  style.textContent=".duel-card{width:46px;height:66px;flex:none;box-sizing:border-box;border-radius:6px;background:var(--ivory);color:var(--ink);border:1px solid #0005;box-shadow:-2px 0 4px #0003;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;padding:4px 0 0 5px;font:700 17px/1.05 var(--f);text-align:left}.duel-card.red{color:var(--red)}.duel-card .duel-rank{font:700 17px/1.05 var(--f)}.duel-card .duel-suit{font-style:normal;font-size:15px;line-height:1.1}.duel-card.played{width:46px;height:66px}.duel-speed{display:flex;align-items:center;justify-content:center;gap:9px;flex-wrap:wrap;color:var(--ivory);font-size:13px}.duel-speed input{width:min(190px,45vw);accent-color:var(--gold)}.duel-version{font-size:11px;color:var(--gold);margin-left:8px}";
  document.head.append(style);
  const title=document.querySelector("#duelPanel h2");
  if(title&&!$("duelVersion")){const v=document.createElement("small");v.id="duelVersion";v.className="duel-version";v.textContent="v1.1.0";title.append(v)}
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
