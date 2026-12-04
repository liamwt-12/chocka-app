import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { repliesPosted } from './report-data';

function fakeDb(answers: Record<string, { count?: number; error?: { message: string } }>) {
  const calls: Record<string, Array<[string, ...any[]]>> = {};
  return {
    calls,
    db: {
      from(table: string) {
        const log: Array<[string, ...any[]]> = (calls[table] = []);
        const q: any = new Proxy({}, { get(_t, k: string) {
          if (k === 'then') return (res: any) => res({ count: answers[table]?.count ?? null, error: answers[table]?.error ?? null });
          return (...a: any[]) => { log.push([k, ...a]); return q; };
        } });
        return q;
      },
    },
  };
}

describe('replies counted for the monthly report', () => {
  it('come from the change log: every reply we posted, including those approved during set-up, never an undo or an undone one', async () => {
    const { db, calls } = fakeDb({ change_log: { count: 3 } });
    expect(await repliesPosted(db, 'p1', '2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')).toBe(3);
    expect(calls.change_log).toEqual(expect.arrayContaining([['eq', 'profile_id', 'p1'], ['eq', 'action', 'reply_review'], ['eq', 'status', 'applied'], ['neq', 'source', 'revert'], ['is', 'reverted_at', null], ['gte', 'created_at', '2026-11-01T00:00:00.000Z'], ['lt', 'created_at', '2026-12-01T00:00:00.000Z']]));
    expect(calls.review_replies).toBeUndefined();
  });
  it('fall back to the old count if the change log cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { db } = fakeDb({ change_log: { error: { message: 'down' } }, review_replies: { count: 1 } });
    expect(await repliesPosted(db, 'p1', 'a', 'b')).toBe(1);
  });
  it('the report page uses it, and the monthly email uses it for both brands (Chocka since release 8)', () => {
    expect(readFileSync(resolve(__dirname, 'report-data.ts'), 'utf8')).toMatch(/const replies = await repliesPosted\(db, profileId, fromIso, toIso\);/);
    const route = readFileSync(resolve(__dirname, '../app/api/cron/monthly-report/route.ts'), 'utf8');
    expect(route).toMatch(/const reviewsReplied = await repliesPosted\(supabaseAdmin, profile\.id, lastMonth\.toISOString\(\), thisMonthStart\.toISOString\(\)\);/);
    expect(route).not.toMatch(/tableReplies|t\.slug === 'stellar'\s*\? await repliesPosted/);
  });
});
