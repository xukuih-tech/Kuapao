// Physical identity layer for the 45-card variant.
// Suits are intentionally nullable until the exact removed-card list is confirmed.
import { DECK_COUNTS } from "../rules.js";
export const RANK_LABELS = Object.freeze(["3","4","5","6","7","8","9","10","J","Q","K","A","2"]);
export function createPhysicalDeck(suitByCardId = null) {
  const cards = [];
  for (let rankIndex = 0; rankIndex < DECK_COUNTS.length; rankIndex++) {
    for (let copyIndex = 0; copyIndex < DECK_COUNTS[rankIndex]; copyIndex++) {
      const id = `r${rankIndex}-c${copyIndex}`;
      const suit = suitByCardId && Object.hasOwn(suitByCardId, id) ? suitByCardId[id] : null;
      cards.push(Object.freeze({ id, rankIndex, rank: RANK_LABELS[rankIndex], copyIndex, suit, suitVerified: suit !== null }));
    }
  }
  if (cards.length !== 45) throw new Error(`Expected 45 physical cards, got ${cards.length}`);
  if (new Set(cards.map(card => card.id)).size !== cards.length) throw new Error("Physical card IDs must be unique");
  return cards;
}
export function cardsForRanks(cards, rankCounts) {
  const available = new Map();
  for (const card of cards) {
    const list = available.get(card.rankIndex) || [];
    list.push(card);
    available.set(card.rankIndex, list);
  }
  return rankCounts.flatMap((count, rankIndex) => {
    const list = available.get(rankIndex) || [];
    if (count > list.length) throw new Error(`Not enough physical cards for rank ${rankIndex}`);
    return list.splice(0, count);
  });
}
