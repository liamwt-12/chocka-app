import { describe, it, expect } from 'vitest';
import { monthRange, monthName, reportMonths, firstReportDate, reportSummary } from './report-data';

describe('the web report months', () => {
  it('knows the first and last day of a month, leap years included', () => {
    expect(monthRange('2026-10')).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    for (const bad of ['2026-13', '2026-1', 'october', '2026-10-01', '']) expect(monthRange(bad)).toBeNull();
  });

  it('offers every month an email can have covered: from the month before connecting, never the current one', () => {
    const now = new Date('2026-12-03T10:00:00Z');
    expect(reportMonths('2026-11-24T09:00:00Z', now)).toEqual(['2026-11', '2026-10']);
    expect(reportMonths('2026-09-28T09:00:00Z', now)).toEqual(['2026-11', '2026-10', '2026-09', '2026-08']);
    // Connected on the 1st, before that day's report run: the email covers November.
    expect(reportMonths('2026-12-01T07:00:00Z', now)).toEqual(['2026-11']);
    expect(reportMonths('2026-12-01T07:00:00Z', new Date('2026-12-01T09:00:00Z'))).toEqual(['2026-11']);
    expect(reportMonths(null, now)).toEqual([]);
  });

  it('never offers more than twelve months', () => {
    expect(reportMonths('2020-01-15T00:00:00Z', new Date('2026-12-03T00:00:00Z'))).toHaveLength(12);
  });

  it('says when the first report comes: the 1st of the month after connecting, as the email does', () => {
    expect(firstReportDate('2026-11-24T09:00:00Z')).toBe('1 December 2026');
    expect(firstReportDate('2026-12-31T23:00:00Z')).toBe('1 January 2027');
  });

  it('names months in UK English', () => {
    expect(monthName('2026-10')).toBe('October 2026');
  });
});

describe('the one-sentence summary', () => {
  const f = { views: 1240, calls: 38, directions: 52, websiteClicks: 20 };
  it('states only the figures the report shows', () => {
    expect(reportSummary('October 2026', 4, 6, f)).toBe('In October 2026 we put 4 posts on your Google listing and replied to 6 reviews. You were seen 1,240 times on Google. From your listing, 38 people called you, 20 people went to your website and 52 people asked for directions.');
  });
  it('is honest when nothing was posted and when Google has not given a full month', () => {
    expect(reportSummary('October 2026', 0, 0, null)).toBe('In October 2026 we did not post or reply on your Google listing. Google has not given us a full month of figures yet.');
    expect(reportSummary('October 2026', 1, 1, { views: 1, calls: 1, directions: 1, websiteClicks: 1 })).toMatch(/1 post on .* 1 review\. .* 1 time .* 1 person called you, 1 person went .* 1 person asked/);
  });
  it('never uses a dash or the word free', () => {
    for (const s of [reportSummary('October 2026', 4, 6, f), reportSummary('October 2026', 0, 0, null)]) expect(s).not.toMatch(/—|–|\bfree\b/i);
  });
});
