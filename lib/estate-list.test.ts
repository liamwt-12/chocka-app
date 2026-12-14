import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { listStatusOf, parseListStatus, inviteLinksOpen, listRefusal, onConsole, onAdminList, csvCell, perRepCsvs, repFileName, validateContact, REP_CSV_HEADER, NO_REP } from './estate-list';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('list status', () => {
  it('a missing or unknown value reads as on, as before the list existed', () => {
    expect(listStatusOf({})).toBe('on');
    expect(listStatusOf({ list_status: 'nonsense' })).toBe('on');
    expect(listStatusOf({ list_status: 'off' })).toBe('off');
    expect(listStatusOf({ list_status: 'hold' })).toBe('hold');
    expect(parseListStatus('off')).toBe('off');
    expect(parseListStatus('OFF')).toBeNull();
  });
  it('only "on" opens links; off and hold are refused with a reason', () => {
    expect(listRefusal({ list_status: 'on' })).toBeNull();
    expect(listRefusal({ list_status: 'off' })).toMatch(/not on the Tarkett list/);
    expect(listRefusal({ list_status: 'hold' })).toMatch(/on hold/);
    expect(inviteLinksOpen({})).toBe(false);
    expect(inviteLinksOpen({ INVITE_LINKS_OPEN: 'true' })).toBe(false);
    expect(inviteLinksOpen({ INVITE_LINKS_OPEN: 'on' })).toBe(true);
  });
});

describe('what is shown where', () => {
  it('the console shows the list and the shops on hold, never a hidden or test shop: it reads "of 98"', () => {
    const records = [
      ...Array.from({ length: 90 }, () => ({ list_status: 'on' })),
      ...Array.from({ length: 8 }, () => ({ list_status: 'hold' })),
      ...Array.from({ length: 118 }, () => ({ list_status: 'off' })),
      { list_status: 'on', exclude_from_count: true },
    ];
    expect(records.filter(onConsole)).toHaveLength(98);
  });
  it('the console, campaigns and campaign posts all filter with it', () => {
    expect(src('lib/console-data.ts')).toMatch(/const rows = \(retailers \|\| \[\]\)\.filter\(onConsole\);/);
    expect(src('lib/console-data.ts')).toMatch(/list_status, exclude_from_count`\)/);
    expect(src('lib/campaign-data.ts')).toMatch(/\.filter\(onConsole\)/);
    expect(src('app/api/console/briefs/route.ts')).toMatch(/const listed = \(rows \|\| \[\]\)\.filter\(onConsole\);/);
  });
  it('/admin/pilot hides shops off the list unless "show hidden" is ticked', () => {
    expect(onAdminList({ listStatus: 'off' }, false)).toBe(false);
    expect(onAdminList({ listStatus: 'off' }, true)).toBe(true);
    expect(onAdminList({ listStatus: 'hold' }, false)).toBe(true);
    expect(onAdminList({}, false)).toBe(true);
  });
});

describe('the per-rep link files', () => {
  const shops = new Map([
    ['a', { name: 'Floors, & More', rep: 'Rep One', contactName: 'Sam Test', contactEmail: 'sam@shop.example' }],
    ['b', { name: 'B Shop', rep: 'Rep Two', contactName: null, contactEmail: null }],
    ['c', { name: '=HYPERLINK("x")', rep: null, contactName: '+44 trick', contactEmail: 'c@shop.example' }],
    ['d', { name: 'D Shop', rep: 'Rep One', contactName: 'Di', contactEmail: 'd@shop.example' }],
  ]);
  const minted = [
    { retailerId: 'a', ok: true, link: 'https://app.example/invite/AAA', expiresAt: '2027-01-13T10:00:00.000Z' },
    { retailerId: 'b', ok: true, link: 'https://app.example/invite/BBB', expiresAt: '2027-01-13T10:00:00.000Z' },
    { retailerId: 'c', ok: true, link: 'https://app.example/invite/CCC', expiresAt: '2027-01-13T10:00:00.000Z' },
    { retailerId: 'd', ok: true, link: 'https://app.example/invite/DDD', expiresAt: '2027-01-13T10:00:00.000Z' },
    { retailerId: 'e', ok: false, error: 'not on the Tarkett list: no link can be made' },
  ];
  it('one file per rep, shops without a rep last, with exactly the six columns', () => {
    const files = perRepCsvs(minted, shops);
    expect(files.map((f) => [f.rep, f.count])).toEqual([['Rep One', 2], ['Rep Two', 1], [NO_REP, 1]]);
    for (const f of files) expect(f.csv.split('\n')[0]).toBe(REP_CSV_HEADER);
    expect(REP_CSV_HEADER).toBe('shop,rep,contact_name,contact_email,link,expires');
    expect(files[0].csv.split('\n')[1]).toBe('"Floors, & More","Rep One","Sam Test","sam@shop.example","https://app.example/invite/AAA","2027-01-13"');
  });
  it('a refused shop is never in a file, and a cell a spreadsheet would run as a formula is defused', () => {
    const all = perRepCsvs(minted, shops).map((f) => f.csv).join('\n');
    expect(all).not.toContain('Tarkett list');
    expect(all).toContain(`"'=HYPERLINK(""x"")"`);
    expect(all).toContain(`"'+44 trick"`);
    expect(csvCell('-1')).toBe(`"'-1"`);
    expect(csvCell(null)).toBe('""');
  });
  it('file names are plain, and the files are built in the browser: never sent to the server, stored or logged', () => {
    expect(repFileName('Jo O\'Neil (North)', '2026-12-14')).toBe('stellar-links-jo-o-neil-north-2026-12-14.csv');
    const page = src('app/admin/pilot/page.tsx');
    expect(page).toMatch(/perRepCsvs\(minted/);
    expect(page).not.toMatch(/call\(\{[^}]*csv/);
    expect(page).toMatch(/cannot be made again/);
    const route = src('app/api/admin/pilot/route.ts');
    expect(route).not.toMatch(/console\.(log|error|warn)\([^)]*(\bresults\b|\.link\b|token|contact_email|contactEmail)/);
  });
});

describe('editing a contact', () => {
  it('cleans and validates, and empty clears', () => {
    expect(validateContact({ contactName: '  Sam   Test ', contactEmail: ' Sam@Shop.Example ' })).toEqual({ ok: true, value: { contact_name: 'Sam Test', contact_email: 'sam@shop.example' } });
    expect(validateContact({ contactEmail: '' })).toEqual({ ok: true, value: { contact_email: null } });
    expect(validateContact({ contactEmail: 'not an email' })).toMatchObject({ ok: false });
    expect(validateContact({ contactEmail: 'a@b.com, c@d.com' })).toMatchObject({ ok: false });
    expect(validateContact({ contactName: 'x'.repeat(121) })).toMatchObject({ ok: false });
    expect(validateContact({})).toMatchObject({ ok: false, error: 'Nothing to change' });
  });
  it('the route never logs the values', () => {
    const route = src('app/api/admin/pilot/route.ts');
    const block = route.slice(route.indexOf("case 'set_contact'"), route.indexOf("case 'set_list_status'"));
    expect(block).toMatch(/Object\.keys\(v\.value\)/);
    expect(block).not.toMatch(/console\.log\([^)]*(contact_email|contactEmail|v\.value\.)/);
  });
});
