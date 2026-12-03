import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { weekCard, loadWeekFacts, thisWeekEnabled } from './this-week';
import { StellarThisWeek } from '@/components/stellar/ThisWeek';

/** A stand-in database that records every filter and answers per table. */
function fakeDb(answers: Record<string, { count?: number; data?: any[]; error?: { message: string } }>) {
  const calls: Record<string, Array<[string, ...any[]]>> = {};
  const db = {
    from(table: string) {
      const log: Array<[string, ...any[]]> = (calls[table] = []);
      const q: any = new Proxy({}, {
        get(_t, k: string) {
          if (k === 'then') return (res: any) => res({ count: answers[table]?.count ?? null, data: answers[table]?.data ?? null, error: answers[table]?.error ?? null });
          return (...args: any[]) => { log.push([k, ...args]); return q; };
        },
      });
      return q;
    },
  };
  return { db, calls };
}

describe('"This week for you": the words', () => {
  it('a quiet week says so plainly, in one line', () => {
    expect(weekCard({ posts: 0, replies: 0, listingChanges: [] })).toEqual({ quiet: true, lines: ['A quiet week. We did not post, reply to a review or change anything on your listing.'] });
  });
  it('three lines, each only what happened, singular and plural right, fields once each', () => {
    expect(weekCard({ posts: 1, replies: 2, listingChanges: ['opening hours', 'description', 'opening hours'] }).lines).toEqual([
      'We put 1 post on your Google listing.', 'We replied to 2 reviews.', 'We changed your opening hours and description on Google.',
    ]);
    expect(weekCard({ posts: 0, replies: 1, listingChanges: [] }).lines).toEqual(['No post went up on your listing.', 'We replied to 1 review.', 'Nothing else on your listing changed.']);
    expect(weekCard({ posts: 3, replies: 0, listingChanges: ['services', 'website', 'holiday hours'] }).lines[2]).toBe('We changed your services, website and holiday hours on Google.');
  });
  it('never promises, estimates or uses a dash', () => {
    for (const f of [{ posts: 0, replies: 0, listingChanges: [] }, { posts: 2, replies: 5, listingChanges: ['description'] }]) {
      for (const l of weekCard(f).lines) expect(l).not.toMatch(/[—–]|will|more calls|customers saw|about|around|\bfree\b/i);
    }
  });
});

describe('"This week for you": the facts', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  it('reads the last seven days, only what went up, and only changes still in place', async () => {
    const { db, calls } = fakeDb({ scheduled_posts: { count: 2 }, review_replies: { count: 1 }, change_log: { data: [{ target: 'regularHours' }, { target: 'profile,serviceItems' }, { target: 'somethingElse' }] } });
    expect(await loadWeekFacts(db, 'p1', now)).toEqual({ posts: 2, replies: 1, listingChanges: ['opening hours', 'description', 'services'] });
    const from = '2026-11-26T12:00:00.000Z', to = '2026-12-03T12:00:00.000Z';
    expect(calls.scheduled_posts).toEqual(expect.arrayContaining([['eq', 'profile_id', 'p1'], ['eq', 'status', 'published'], ['gte', 'published_at', from], ['lt', 'published_at', to]]));
    expect(calls.review_replies).toEqual(expect.arrayContaining([['eq', 'reviews.profile_id', 'p1'], ['eq', 'status', 'published'], ['gte', 'published_at', from]]));
    expect(calls.change_log).toEqual(expect.arrayContaining([['eq', 'status', 'applied'], ['neq', 'source', 'revert'], ['is', 'reverted_at', null], ['eq', 'action', 'update_location'], ['gte', 'created_at', from]]));
  });
  it('a failed read throws, so no card is shown rather than a wrong one', async () => {
    const { db } = fakeDb({ scheduled_posts: { count: 2 }, review_replies: { error: { message: 'down' } } });
    await expect(loadWeekFacts(db, 'p1', now)).rejects.toThrow(/replies/);
  });
});

describe('"This week for you": the card and its switch', () => {
  const html = (w: any) => renderToStaticMarkup(createElement(StellarThisWeek, { week: w }));
  it('nothing without a card; the lines with one', () => {
    expect(html(null)).toBe('');
    const out = html(weekCard({ posts: 1, replies: 0, listingChanges: [] }));
    expect(out).toContain('This week for you'); expect(out).toContain('We put 1 post on your Google listing.');
    expect(html(weekCard({ posts: 0, replies: 0, listingChanges: [] }))).toContain('A quiet week.');
  });
  it('off unless THIS_WEEK_CARD=on, and computed only for a Stellar shop', () => {
    expect(thisWeekEnabled({})).toBe(false); expect(thisWeekEnabled({ THIS_WEEK_CARD: 'on' })).toBe(true);
    const route = readFileSync(resolve(__dirname, '../app/api/dashboard/route.ts'), 'utf8');
    expect(route).toMatch(/if \(thisWeekEnabled\(\) && \(user as any\)\.tenants\?\.slug === 'stellar' && profile\?\.id\)/);
  });
});
