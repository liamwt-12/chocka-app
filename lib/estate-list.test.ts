import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { listStatusOf, parseListStatus, inviteLinksOpen, listRefusal, onConsole, onAdminList, csvCell, perRepCsvs, allLinksCsv, repFileName, validateContact, REP_CSV_HEADER, NO_REP } from './estate-list';

/** Every console.log/error/warn call in a file, whole statement (up to 400 characters), for the "never logs" checks. */
const logCalls = (text: string) => Array.from(text.matchAll(/console\.(log|error|warn|info)\(/g)).map((m) => text.slice(m.index!, m.index! + 400).split(/;\s*\n/)[0]);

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
    // Whole log statements, server and page: none mentions a link, the results, a token or a contact detail.
    for (const f of ['app/api/admin/pilot/route.ts', 'app/admin/pilot/page.tsx', 'lib/pilot.ts', 'lib/estate-list.ts', 'lib/connection-reset.ts']) {
      for (const call of logCalls(src(f))) expect(call, f).not.toMatch(/\bresults\b|\.link\b|\blink:|token\b(?!_)|contact_?[eE]mail|contactName|contact_name|minted|repFiles|csv/);
    }
  });
});

describe('the one combined file (Zurida sends all the links herself)', () => {
  const shops = new Map([
    ['a', { name: 'Zed Floors', rep: 'Rep Two', contactName: 'Z', contactEmail: 'z@shop.example' }],
    ['b', { name: 'Alpha Floors', rep: 'Rep Two', contactName: 'A', contactEmail: 'a@shop.example' }],
    ['c', { name: 'Mid Floors', rep: 'Rep One', contactName: 'M', contactEmail: 'm@shop.example' }],
    ['d', { name: 'No Rep Floors', rep: null, contactName: null, contactEmail: null }],
  ]);
  const minted = ['a', 'b', 'c', 'd'].map((id) => ({ retailerId: id, ok: true, link: `https://app.example/invite/${id.toUpperCase()}`, expiresAt: '2027-01-13T10:00:00.000Z' }))
    .concat([{ retailerId: 'x', ok: false } as any]);
  it('every link in one file, sorted by rep then shop, shops without a rep last, the same six columns', () => {
    const lines = allLinksCsv(minted, shops).split('\n');
    expect(lines[0]).toBe(REP_CSV_HEADER);
    expect(lines.slice(1).map((l) => l.split('","')[0].slice(1) + '|' + l.split('","')[1])).toEqual(['Mid Floors|Rep One', 'Alpha Floors|Rep Two', 'Zed Floors|Rep Two', `No Rep Floors|${NO_REP}`]);
    expect(lines).toHaveLength(5);
    for (const l of lines.slice(1)) expect(l.split('","')).toHaveLength(6);
  });
  it('is the main download, the per-rep files stay as an option, all built in the browser when the links are made', () => {
    const page = src('app/admin/pilot/page.tsx');
    expect(page).toMatch(/const downloadAllLinks = \(\) => saveFile\(allLinksCsv\(minted,/);
    expect(page).toMatch(/Download all \{repFiles\.reduce/);
    expect(page).toMatch(/or one file per rep:/);
    expect(page).not.toMatch(/call\(\{[^}]*(csv|allLinks)/);
  });
  it('links on screen are added to, never replaced, and leaving the page asks first', () => {
    const page = src('app/admin/pilot/page.tsx');
    expect(page).toMatch(/const all: Minted\[\] = minted\.slice\(\);/);
    expect(page).not.toMatch(/setMinted\(d\.results\)|setMinted\(\(d as any\)\.results\)/);
    expect(page).toMatch(/addEventListener\('beforeunload', warn\)/);
  });
});

describe('list status changes in /admin/pilot', () => {
  it('a shop with a live link cannot be put on hold or taken off', () => {
    const route = src('app/api/admin/pilot/route.ts');
    const block = route.slice(route.indexOf("case 'set_list_status'"), route.indexOf("case 'set_rep'"));
    expect(block).toMatch(/if \(status !== 'on'\)/);
    expect(block).toMatch(/This shop has a live link\. Revoke it first/);
  });
  it('changing a rep clears the old rep\'s email', () => {
    expect(src('app/api/admin/pilot/route.ts')).toMatch(/rep_name: rep, rep_email: null/);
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
