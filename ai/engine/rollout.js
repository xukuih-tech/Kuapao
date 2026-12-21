// 出牌时多算几步：随机猜对手手牌，用现有模型把这局模拟打完，按平均得分选出法。
// 只用自己看得到的信息。
import engine from "./engine.js";
import { DECK_COUNTS, GAME, winnerScore } from "../rules.js";

const policy = (view, moves) => {
  let best = moves[0], top = -Infinity;
  for (const m of moves) { const q = engine.value(view, m); if (q > top) { top = q; best = m; } }
  return best;
};

// 猜一手对手牌。对手“不要”过的牌型，按能管必须管，他当时一定管不上。
function sampleOpponent(view, random) {
  const pool = view.unseen.flatMap((n, r) => Array(n).fill(r));
  let hand;
  for (let tries = 0; tries < 100; tries++) {
    for (let i = 0; i < view.oppN; i++) { const j = i + Math.floor(random() * (pool.length - i)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    hand = Array(13).fill(0);
    for (let i = 0; i < view.oppN; i++) hand[pool[i]]++;
    const consistent = (view.passes || []).every(p => {
      const then = p.later ? hand.map((n, r) => n + p.later[r]) : hand;
      return !engine.all(then, 1).some(m => engine.beats(m, p.combo));
    });
    if (consistent) break;
  }
  return hand;
}

// 打出 first 之后模拟到结束，返回我方得分。
function simulate(view, first, opponent) {
  const hands = [view.hand.slice(), opponent.slice()];
  const played = DECK_COUNTS.map((n, r) => n - view.hand[r] - view.unseen[r]);
  const passes = [(view.myPasses || []).slice(), (view.passes || []).slice()];
  const bombs = [0, 0];
  let turn = 0, last = view.last, move = first;
  for (;;) {
    const o = 1 - turn;
    if (move === undefined) {
      const moves = engine.legal(hands[turn], engine.sum(hands[o]), last, 6);
      if (!moves.length) { passes[turn].push({ combo: last }); last = null; turn = o; continue; }
      move = moves.find(c => c.n === engine.sum(hands[turn]));
      if (!move) move = moves.length === 1 ? moves[0] : policy({ hand: hands[turn],
        unseen: DECK_COUNTS.map((n, r) => n - hands[turn][r] - played[r]),
        oppN: engine.sum(hands[o]), last, passes: passes[o] }, moves);
    }
    if (move) {
      for (let r = 0; r < 13; r++) { hands[turn][r] -= move.c[r]; played[r] += move.c[r]; }
      if (move.t === "炸弹") bombs[turn]++;
      if (!engine.sum(hands[turn])) {
        const score = winnerScore(engine.sum(hands[o]), bombs[turn], bombs[o]);
        return turn === 0 ? score : -score;
      }
      last = move;
    } else { passes[turn].push({ combo: last }); last = null; }
    turn = o; move = undefined;
  }
}

// options: top 进入模拟的出法数；worlds 最多模拟几种对手牌；ms 思考时间上限；prior 模型原分数的权重
export function decideWithRollouts(view, options = {}) {
  const { top = 5, worlds = 48, ms = 1500, prior = 0.5, random = Math.random } = options;
  const moves = engine.legal(view.hand, view.oppN, view.last, 6).filter(m => !view.forceSpadeThree || m.c[0] > 0);
  if (moves.length < 2) return { m: moves[0] || null, why: moves.length ? "只有这一种合法出法，不用算" : "没有能管上的牌，只能不要" };
  const done = moves.find(m => m.n === engine.sum(view.hand));
  if (done) return { m: done, why: "这一手能直接出完" };
  const list = moves.map(m => ({ m, q: engine.value(view, m), total: 0 })).sort((a, b) => b.q - a.q).slice(0, top);
  const end = Date.now() + ms;
  let count = 0;
  while (count < worlds && (count < 8 || Date.now() < end)) {
    const opponent = sampleOpponent(view, random);
    for (const item of list) item.total += simulate(view, item.m, opponent);
    count++;
  }
  for (const item of list) { item.pts = item.total / count; item.blend = item.pts + prior * item.q * 20; }
  list.sort((a, b) => b.blend - a.blend);
  const best = list[0], runner = list[1];
  const moveName = m => m ? m.t + "（" + m.n + "张）" : "不要";
  const gap = runner ? best.blend - runner.blend : 0;
  const direction = best.pts > 0 ? "模拟结果偏向我方获胜" : best.pts < 0 ? "模拟结果显示这手仍有失分风险" : "模拟结果接近持平";
  const comparison = runner
    ? "综合分比第二选择「" + moveName(runner.m) + "」高 " + gap.toFixed(1) + " 分"
    : "这是唯一进入比较的候选";
  const why = "我抽样推测了 " + count + " 种对手手牌，并把前 " + list.length +
    " 种候选出法分别模拟到本局结束。推荐「" + moveName(best.m) + "」：" +
    direction + "，平均净得分 " + best.pts.toFixed(1) +
    " 分；再结合神经网络局面评分后，" + comparison +
    "。综合分 = 模拟平均得分 + 神经网络评分权重（" + prior + "）。这是基于未知手牌的估计，不是保证结果。";
  return { m: best.m, net: true, worlds: count, why, list };
}
