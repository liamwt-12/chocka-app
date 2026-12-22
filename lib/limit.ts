/**
 * At most `max` of these at once. Used where a page asks the database many
 * small questions: together, so it is quick, but never all at once, so a page
 * with every shop on it does not flood the database.
 */
export type Limit = <T>(job: () => PromiseLike<T>) => Promise<T>;

export function limiter(max: number): Limit {
  let running = 0;
  const waiting: Array<() => void> = [];
  return async (job) => {
    if (running >= max) await new Promise<void>((go) => waiting.push(go));
    else running++;
    // A finished job hands its place straight to the next one waiting, so the number running never goes over.
    try { return await job(); }
    finally { const next = waiting.shift(); if (next) next(); else running--; }
  };
}
