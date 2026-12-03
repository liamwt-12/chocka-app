/** The scoring reveal's plan: one tile per point of each check, laid check by check. Pure. */
/** Delay, in tile steps, before a laid tile appears: the floor is laid check by check. */
export function revealPlan(items: Array<{ key: string; score: number; maxScore: number }>) {
  const tiles: Array<{ item: number; laid: boolean; step: number }> = [];
  const firstStep: number[] = [];
  let step = 0;
  items.forEach((it, idx) => {
    firstStep[idx] = step;
    const max = Math.max(0, Math.round(it.maxScore));
    const got = Math.max(0, Math.min(max, Math.round(it.score)));
    for (let k = 0; k < max; k++) tiles.push({ item: idx, laid: k < got, step: k < got ? step++ : 0 });
  });
  return { tiles, firstStep };
}

