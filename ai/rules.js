// Rules are centralized so game variants never get silently mixed.
export const DECK_COUNTS = Object.freeze([4,4,4,4,4,4,4,4,4,4,3,1,1]);
export const GAME = Object.freeze({players:2,cardsPerPlayer:15,dealtCards:30,totalCards:45,undealtCards:15,opponentCount:1});
export const RULES = Object.freeze({
  winnerLeads:true, reportSingleSafe:true, autoReady:false, multiplier:1,
  firstHandSpadeThree:true, fourWithThree:true, mustBeat:true,
  tripleMayFinishWithFewerWings:true, tripleMayBeatWithFewerWings:true,
  airplaneMayFinishWithFewerWings:true, airplaneMayBeatWithFewerWings:true,
  scoreBonusThreshold:18, scoreBonus:2, floatChoice:"manual"
});
if(DECK_COUNTS.reduce((a,b)=>a+b,0)!==GAME.totalCards)throw new Error("Deck definition does not match game total");
if(GAME.players*GAME.cardsPerPlayer!==GAME.dealtCards||GAME.dealtCards+GAME.undealtCards!==GAME.totalCards)throw new Error("Two-player deal definition is inconsistent");

// Training episodes: ten deals per round, with the spade-three opener only on deal one.
export const TRAINING = Object.freeze({
  gamesPerRound:10,
  firstGameMustDealSpadeThree:true,
  firstGameSpadeThreeHolderLeads:true,
  gamesTwoThroughTenWinnerLeads:true
});

// 一局结束时赢家得到的分数（输家扣同样多）。与每日知学网页版一致：
// 输家每剩一张 1 分，只剩 1 张不算，一张没出算双倍；每个炸弹另算 10 分。
export function winnerScore(loserCardsLeft,winnerBombs,loserBombs){
  let cards=loserCardsLeft===1?0:loserCardsLeft;
  if(loserCardsLeft===GAME.cardsPerPlayer)cards*=2;
  return cards+10*(winnerBombs-loserBombs);
}
