// Elemental ascension gems, Dust of Azoth and Masterless Stardust.

// Elemental gems, cheapest tier first. Three of one fuse into one of the
// next, so every gem is worth some number of Slivers — and that number is
// also what converting it off-element costs in Dust of Azoth.
export const GEM_TIERS = [
  { key: "slivers", value: 1, one: "Sliver", many: "Slivers" },
  { key: "fragments", value: 3, one: "Fragment", many: "Fragments" },
  { key: "chunks", value: 9, one: "Chunk", many: "Chunks" },
  { key: "gemstones", value: 27, one: "Gemstone", many: "Gemstones" },
];
// Spelling a value back out as gems, and the bench ladder itself, both run
// from the top tier down.
export const GEM_TIERS_DESC = [...GEM_TIERS].reverse();
export const ASCENSION_COST = {
  slivers: 1,
  fragments: 9,
  chunks: 9,
  gemstones: 6,
};
export const ASCENSION_SLIVERS = 271; // 1 + 9×3 + 9×9 + 6×27
// What a new character hands you for free before you farm anything.
export const TRIAL_BONUS_SLIVERS = 3; // 1 Fragment, from the trial run
export const QUEST_BONUS_SLIVERS = 9; // 3 Fragments, from their story quest
export const DUST_PER_PACK = 10;
export const STARDUST_PER_PACK = 5;
export const BOSS_SLIVERS_PER_RUN = 8.5; // one 40-resin boss, averaged

export function poolValue(pool) {
  return GEM_TIERS.reduce(
    (sum, tier) => sum + (pool[tier.key] || 0) * tier.value,
    0,
  );
}

// A value in Slivers, spelled back out as the largest gems it makes. 271
// reads as "10 Gemstones and a Sliver" far better than as a number.
export function asGems(slivers) {
  let left = slivers;
  const out = {};
  for (const tier of GEM_TIERS_DESC) {
    out[tier.key] = Math.floor(left / tier.value);
    left -= out[tier.key] * tier.value;
  }
  return out;
}

// The bench only fuses upward, so the ladder is read from the bottom: each
// step has to produce the gems you want at that tier *plus* the ones the
// step above eats. Tiers nothing passes through are left out. The result
// runs bottom rung first.
export function benchSteps(slivers) {
  const want = asGems(slivers);
  const steps = [];
  let feeds = 0;
  for (const tier of GEM_TIERS_DESC) {
    const total = want[tier.key] + feeds;
    if (total) steps.unshift({ tier, total });
    feeds = total * 3;
  }
  return steps;
}

export function gemPlan(target, off, dust, bonuses) {
  const bonus =
    (bonuses.trial ? TRIAL_BONUS_SLIVERS : 0) +
    (bonuses.quest ? QUEST_BONUS_SLIVERS : 0);
  const required = Math.max(0, ASCENSION_SLIVERS - bonus);
  const owned = poolValue(target);
  const offElement = poolValue(off);
  const deficit = Math.max(0, required - owned);

  // Conversion costs 1 Dust per Sliver of value whichever tier you convert
  // at — 3 Slivers cost the same 3 Dust as the 1 Fragment they fuse into —
  // so the gap in Slivers *is* the Dust bill.
  const dustShort = Math.max(0, deficit - dust);
  const packs = Math.ceil(dustShort / DUST_PER_PACK);
  const farmDeficit = Math.max(0, deficit - offElement);

  return {
    bonus,
    required,
    owned,
    offElement,
    deficit,
    dust,
    dustRequired: deficit,
    dustShort,
    packs,
    stardust: packs * STARDUST_PER_PACK,
    farmDeficit,
    bossRuns: Math.ceil(farmDeficit / BOSS_SLIVERS_PER_RUN),
    complete: farmDeficit === 0,
  };
}
