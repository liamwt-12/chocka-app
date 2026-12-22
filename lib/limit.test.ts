import { describe, it, expect } from 'vitest';
import { limiter } from './limit';

const tick = () => new Promise((r) => setTimeout(r, 1));

describe('limiter', () => {
  it('runs everything, never more than the limit at once, and does use the limit', async () => {
    const limit = limiter(5);
    let now = 0, most = 0;
    const out = await Promise.all(Array.from({ length: 37 }, (_, i) => limit(async () => { now++; most = Math.max(most, now); await tick(); now--; return i; })));
    expect(out).toEqual(Array.from({ length: 37 }, (_, i) => i));
    expect(most).toBe(5);
  });
  it('a job that fails gives its place back', async () => {
    const limit = limiter(1);
    const bad = limit(async () => { await tick(); throw new Error('no'); });
    const good = limit(async () => 'yes');
    await expect(bad).rejects.toThrow('no');
    expect(await good).toBe('yes');
    expect(await limit(async () => 'still')).toBe('still');
  });
});
