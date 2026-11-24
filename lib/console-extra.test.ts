import { describe, it, expect } from 'vitest';
import { scoreTrend, lastMonths, adoptionFunnel, whoNeedsACall, parseRepCsv } from './console-extra';
import { consoleSummaryEmail } from './console-summary';

const NOW = new Date('2026-11-24T12:00:00Z');

describe('the network score by month', () => {
  it('averages each shop\'s latest score up to that month, carrying a score forward', () => {
    const t = scoreTrend([
      { profileId: 'a', measuredAt: '2026-09-10T00:00:00Z', total: 40 },
      { profileId: 'a', measuredAt: '2026-10-02T00:00:00Z', total: 60 },
      { profileId: 'b', measuredAt: '2026-10-20T00:00:00Z', total: 50 },
    ], ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01']);
    expect(t.map((m) => [m.shops, m.average])).toEqual([[0, null], [1, 40], [2, 55], [2, 55]]);
    expect(lastMonths(3, NOW)).toEqual(['2026-09-01', '2026-10-01', '2026-11-01']);
  });
});

describe('the adoption funnel and who needs a call', () => {
  it('counts each stage of the funnel', () => {
    const f = adoptionFunnel([
      { pilotState: 'live', invited: true, opened: true, participating: true, quiet: false },
      { pilotState: 'live', invited: true, opened: true, participating: true, quiet: true },
      { pilotState: 'invited', invited: true, opened: false, participating: false, quiet: false },
      { pilotState: 'not_invited', invited: false, opened: false, participating: false, quiet: false },
    ]);
    expect(f.map((s) => s.count)).toEqual([4, 3, 2, 2, 2, 1]);
  });
  it('lists each shop once, with every reason in plain words', () => {
    const base = { town: null, rep: 'Rep', pilotState: 'live', quiet: false, accessLost: false, held: null, joinedOn: '2026-05-01', scoreAtActivation: 40, latestScore: 60, unanswered: 0 };
    const c = whoNeedsACall([
      { ...base, retailerId: '1', name: 'Fine' },
      { ...base, retailerId: '2', name: 'Quiet', quiet: true },
      { ...base, retailerId: '3', name: 'Lost', accessLost: true, quiet: true },
      { ...base, retailerId: '4', name: 'Stuck', latestScore: 40, unanswered: 5, held: 'Waiting on Google' },
    ], NOW);
    expect(c.map((x) => x.name)).toEqual(['Stuck', 'Lost', 'Quiet']);
    expect(c[0].reasons).toEqual(['Listing on hold: Waiting on Google', 'No score movement in over 60 days', '5 reviews without a reply']);
    expect(c[1].reasons).toEqual(['Google access lost: the shop needs to reconnect']);
  });
});

describe('the rep-to-shop CSV', () => {
  const shops = [{ id: 's1', name: 'Example Floors', town: 'Kettleford' }, { id: 's2', name: 'Twin', town: 'A' }, { id: 's3', name: 'Twin', town: 'B' }];
  it('matches by id, or by name and town, and says what it could not match', () => {
    const r = parseRepCsv('shop_name,town,rep_name,rep_email,region\nExample Floors,Kettleford,Sam Rep,sam@tarkett.example,North\nTwin,,Pat,,\nNobody,,Pat,,\nTwin,B,Pat,not-an-email,', shops);
    expect(r.rows).toEqual([{ retailerId: 's1', repName: 'Sam Rep', repEmail: 'sam@tarkett.example', region: 'North' }]);
    expect(r.problems).toEqual(['Line 3: more than one shop matches "Twin".', 'Line 4: no shop matches "Nobody".', 'Line 5: "not-an-email" is not an email address.']);
    expect(parseRepCsv('shop_id,rep_name\ns3,Pat', shops).rows).toEqual([{ retailerId: 's3', repName: 'Pat', repEmail: null, region: null }]);
    expect(parseRepCsv('name,whatever', shops).problems[0]).toMatch(/first row must name the columns/);
  });
});

describe('the monthly summary email to Tarkett', () => {
  it('has the headline, who needs a call and a link, no email address, no dash and no "free"', () => {
    const d: any = {
      summary: { monthLabel: 'October 2026', shops: { total: 10, live: 6, liveQuiet: 1, connectedNotLive: 2, invited: 2, notInvited: 0 }, totals: { lines: [{ label: 'Calls', thisMonth: 300, sameShopsThisMonth: 280, before: 250, change: 12 }], shopsCounted: 6, shopsCompared: 5, note: '', basis: 'last_year', beforeLabel: 'October 2025' }, improvement: { rising: 3, steady: 2, falling: 1, tooEarly: 0, medianActionsChange: 5 }, reviews: { rating: 4.7, totalReviews: 210, ratedShops: 6, shareAnswered: 80, answeredShops: 6 } },
      trend: [{ month: '2026-09-01', label: 'Sep 2026', shops: 5, average: 48 }, { month: '2026-10-01', label: 'Oct 2026', shops: 6, average: 55 }],
      needsCall: [{ retailerId: 'r', name: 'Quiet Shop', town: 'York', rep: 'Sam', reasons: ['Silent: live, but posts and replies are both off'] }],
      campaigns: null,
    };
    const m = consoleSummaryEmail(d, { consoleUrl: 'https://app.example/console/summary', logoUrl: 'https://app.example/logo.png' });
    expect(m.subject).toBe('Stellar Local: the network in October 2026');
    expect(m.text).toMatch(/Average score of joined shops: 55 out of 100 across 6 shops, 48 the month before/);
    expect(m.text).toMatch(/Quiet Shop, York \(Sam\): Silent/);
    expect(m.text).toContain('https://app.example/console/summary');
    expect(m.text + m.html).not.toMatch(/—|\bfree\b|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/i);
  });
});
