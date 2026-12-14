import { describe, it, expect } from 'vitest';
import { deflateRawSync } from 'zlib';
import {
  parseCsv, readXlsx, readTable, fileShops, cleanBusinessName, cleanPersonName, contactNameOf, cleanEmail, nationOf,
  similarity, matchShops, buildImportPlan, buildHidePlan, fileProblems, planFingerprint, type FileShop, type ShopRecord,
} from './estate-import';

/** A minimal .xlsx (zip of XML parts), so the reader is tested without any real file. */
function makeXlsx(rows: string[][]): Buffer {
  const strings: string[] = [];
  const idx = (s: string) => { let i = strings.indexOf(s); if (i < 0) { strings.push(s); i = strings.length - 1; } return i; };
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const sheet = `<worksheet><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => c === '' ? `<c r="${String.fromCharCode(65 + ci)}${ri + 1}"/>` : `<c r="${String.fromCharCode(65 + ci)}${ri + 1}" t="s"><v>${idx(c)}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const parts: Array<[string, string]> = [
    ['xl/workbook.xml', '<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Type="ws" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', sheet],
    ['xl/sharedStrings.xml', `<sst>${strings.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`],
  ];
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of parts) {
    const raw = Buffer.from(text, 'utf8'), data = deflateRawSync(raw), n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data); centrals.push(ch, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(parts.length, 8); end.writeUInt16LE(parts.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const HEAD = ['BUSINESS NAME', 'Sales Rep', 'Salutation', 'Forename', 'Surname', 'Email Address', 'Address 1', 'Address 2', 'Town', 'County', 'Postcode', 'Website'];
const shop = (fileRow: number, o: Partial<FileShop>): FileShop => ({ fileRow, name: '', rep: 'Rep A', salutation: '', forename: 'Sam', surname: 'Test', email: '', address1: '', address2: '', town: '', county: '', postcode: 'NE1 1AA', website: '', ...o });

describe('reading the file', () => {
  it('reads an .xlsx with its own row numbers, below a title row, skipping empty rows and cells', () => {
    const buf = makeXlsx([['', '', 'Retailer Name'], HEAD, ['Oak & Co', 'Rep A', 'Mr', 'Sam', 'Test', 'sam@oak.example', '', '', 'Leeds', '', 'LS1 1AA', 'oak.example'], ['', '', ''], ['Pine <Ltd>', 'Rep B', '', '', 'Jones', '', '', '', '', '', '', '']]);
    const shops = fileShops(readXlsx(buf));
    expect(shops.map((s) => [s.fileRow, s.name, s.town, s.email])).toEqual([[3, 'Oak & Co', 'Leeds', 'sam@oak.example'], [5, 'Pine <Ltd>', '', '']]);
    expect(fileShops(readTable(buf, 'list.XLSX'))).toHaveLength(2);
  });
  it('reads a CSV whose quoted names hold commas, quotes and line breaks', () => {
    const t = parseCsv('title\r\n' + HEAD.join(',') + '\r\n"Smith, Jones & Co",Rep A,,Sam,Test,a@b.co.uk,"1, High St","line\nbreak",York,,YO1 1AA,\n"The ""Floor"" Shop",Rep B,,,X,,,,,,,\n');
    const s = fileShops(t);
    expect(s.map((x) => x.name)).toEqual(['Smith, Jones & Co', 'The "Floor" Shop']);
    expect(s[0].address2).toBe('line break');
    expect(s.map((x) => x.fileRow)).toEqual([3, 4]);
    expect(() => parseCsv('a,"b')).toThrow(/unclosed quote/);
  });
  it('refuses a file without the expected header, or of another type', () => {
    expect(() => fileShops(parseCsv('a,b\n1,2\n'))).toThrow(/No header row/);
    expect(() => readTable(Buffer.from(''), 'list.xls')).toThrow(/xlsx or .csv/);
  });
});

describe('tidying', () => {
  it('drops (LVT) tags and fixes shouting or all-lower names, leaving mixed names alone', () => {
    expect(cleanBusinessName('(LVT) OAK FLOORING LTD')).toBe('Oak Flooring Ltd');
    expect(cleanBusinessName('Oak Flooring (lvt)')).toBe('Oak Flooring');
    expect(cleanBusinessName('LVT - pine and oak')).toBe('Pine and Oak');
    expect(cleanBusinessName('McGregor Carpets (Mersea)')).toBe('McGregor Carpets (Mersea)');
    expect(cleanPersonName("JOHN O'BRIEN")).toBe("John O'Brien");
    expect(cleanPersonName("sam o'brien")).toBe("Sam O'Brien");
    expect(cleanPersonName('MCDONALD')).toBe('McDonald');
    expect(cleanPersonName('DeVito')).toBe('DeVito');
  });
  it('a missing forename leaves the surname; nothing at all is no name', () => {
    expect(contactNameOf({ forename: '', surname: 'SMITH' })).toBe('Smith');
    expect(contactNameOf({ forename: '', surname: '' })).toBeNull();
  });
  it('repairs common email slips, and never guesses at a broken one', () => {
    expect(cleanEmail(' Sam@Shop.Example ')).toMatchObject({ email: 'sam@shop.example', problem: null });
    expect(cleanEmail('mailto:<sam@shop.co.uk>.')).toMatchObject({ email: 'sam@shop.co.uk', repaired: true });
    expect(cleanEmail('')).toMatchObject({ email: null, problem: 'missing' });
    for (const bad of ['sam@shop', 'sam.shop.com', 'a@b.com; c@d.com', 'sam@@shop.com', 'sam@shop,com']) expect(cleanEmail(bad)).toMatchObject({ email: null, problem: 'malformed' });
  });
  it('places Irish, Northern Irish, Manx and Scottish shops', () => {
    const at = (postcode: string, county = '') => nationOf({ postcode, county, town: '', address2: '' });
    expect(at('D02 X285')).toBe('Ireland');
    expect(at('', 'Co. Cork')).toBe('Ireland');
    expect(at('BT1 1AA')).toBe('Northern Ireland');
    expect(at('IM1 1AA')).toBe('Isle of Man');
    expect(at('EH1 1AA')).toBe('Scotland');
    expect(at('TD15 1AA')).toBe('England/Wales');
    expect(at('NE1 1AA')).toBe('England/Wales');
    // Review fix: Irish shops whose postcode cell holds a place name or a short district are still Irish.
    expect(at('Dublin 4')).toBe('Ireland');
    expect(at('D4')).toBe('Ireland');
    expect(at('D4', 'Co. Dublin')).toBe('Ireland');
    expect(at('', '')).toBe('England/Wales');
    expect(at('XYZ')).toBe('Unknown');
  });
  it('a postcode that is neither UK nor Eircode, with nothing Irish beside it, stops the plan by row number', () => {
    const p = buildImportPlan([shop(7, { name: 'Odd Postcode Floors', town: 'Nowhere', postcode: 'ABC 123' })], [], {});
    expect(p.errors.join(' ')).toMatch(/File row 7 has a postcode that is neither a UK postcode nor an Eircode/);
  });
  it('counts the file problems without naming anyone', () => {
    const p = fileProblems([shop(3, { name: '(LVT) A', email: '' }), shop(4, { name: 'B', email: 'bad@', forename: '' }), shop(5, { name: 'C', email: 'c@c.co.uk' }), shop(6, { name: 'D', email: 'd@d.co.uk', postcode: 'BT1 1AA' })]);
    expect(p).toMatchObject({ missingEmail: 1, malformedEmail: 1, lvtTag: 1, missingForename: 1, shopsSharingContactName: 3, northernIreland: 1 });
    expect(JSON.stringify(p)).not.toMatch(/[a-z]@/);
  });
});

describe('matching', () => {
  it('similarity is difflib ratio', () => {
    expect(similarity('abcd', 'bcde')).toBe(0.75);
    expect(similarity('oak', 'oak')).toBe(1);
    expect(similarity('', 'x')).toBe(0);
    expect(similarity('kitten', 'sitting')).toBeCloseTo(0.6153846, 6);
  });
  const records: ShopRecord[] = [
    { id: 'r1', name: 'Oak Flooring Ltd', town: 'Leeds', contact_email: 'info@oakfloors.example' },
    { id: 'r2', name: 'Whitfield Carpets', town: 'Whitfield', contact_email: null },
    { id: 'r3', name: 'Whitfield Floor Centre', town: 'Whitfield', contact_email: null },
    { id: 'r4', name: 'Totally Different', town: 'Bath', contact_email: null },
  ];
  it('a business email domain and a close name is confident; nothing alike is no match', () => {
    const m = matchShops([shop(3, { name: 'OAK FLOORING', town: 'Leeds', email: 'jo@oakfloors.example' }), shop(4, { name: 'Zebra Tiles', town: 'Truro' })], records);
    expect(m[0]).toMatchObject({ kind: 'confident', recordId: 'r1', domainMatch: true });
    expect(m[1].kind).toBe('none');
  });
  it('towns match as whole words: Hull is not Solihull', () => {
    const m = matchShops([shop(3, { name: 'Oak Flooring', town: 'Hull' })], [{ id: 's', name: 'Oak Flooring Ltd', town: 'Solihull', contact_email: null }]);
    expect(m[0].townMatch).toBe(false);
    expect(matchShops([shop(3, { name: 'Oak Flooring', town: 'Hull' })], [{ id: 'h', name: 'Oak Flooring Ltd', town: 'Kingston upon Hull', contact_email: null }])[0].townMatch).toBe(true);
  });
  it('free-mail addresses are never evidence', () => {
    const m = matchShops([shop(3, { name: 'Nothing Alike', town: 'Truro', email: 'x@gmail.com' })], [{ id: 'g', name: 'Other', town: 'Bath', contact_email: 'y@gmail.com' }]);
    expect(m[0].domainMatch).toBe(false);
  });
});

describe('the import plan', () => {
  const records: ShopRecord[] = [
    { id: 'r1', name: 'Oak Flooring Ltd', town: 'Leeds', contact_email: 'info@oakfloors.example' },
    { id: 'r2', name: 'Whitfield Carpets', town: 'Whitfield', contact_email: null },
    { id: 'r3', name: 'Whitfield Floor Centre', town: 'Whitfield', contact_email: 'old@wfc.example' },
  ];
  const file = [
    shop(3, { name: 'Oak Flooring', town: 'Leeds', email: 'jo@oakfloors.example', rep: 'Rep A' }),
    shop(8, { name: 'Whitfield Carpet Co', town: 'Whitfield', email: 'a@x.example' }),
    shop(9, { name: 'Brand New Floors', town: 'Cork', postcode: 'T12 X2Y3', email: 'new@new.example' }),
  ];
  it('an uncertain row without a decision stops the plan, by row number only', () => {
    const p = buildImportPlan([...file, shop(10, { name: 'Whitfield Floors', town: 'Whitfield' })], records, {});
    expect(p.errors.some((e) => /File row \d+ is an uncertain match and has no decision/.test(e))).toBe(true);
    expect(p.errors.join(' ')).not.toMatch(/Whitfield|Oak/);
  });
  it('decisions settle it: same goes to the chosen record, Irish shops are on hold, new shops are tidied', () => {
    const p = buildImportPlan(file, records, { same: { 8: 'r2' } });
    expect(p.errors).toEqual([]);
    expect(p.updates.map((u) => [u.fileRow, u.recordId, u.how, u.listStatus])).toEqual([[3, 'r1', 'confident', 'on'], [8, 'r2', 'decided', 'on']]);
    expect(p.inserts).toMatchObject([{ fileRow: 9, name: 'Brand New Floors', nation: 'Ireland', listStatus: 'hold', contactEmail: 'new@new.example', rep: 'Rep A' }]);
    expect(p.counts).toMatchObject({ rows: 3, update: 2, insert: 1, on: 2, hold: 1 });
    expect(buildImportPlan(file, records, { same: { 8: 'r2' }, irelandStatus: 'on' }).counts.hold).toBe(0);
  });
  it('two rows can never land on one record (rows 8 and 87 keep their own)', () => {
    const p = buildImportPlan([...file, shop(87, { name: 'Whitfield Floor Centre', town: 'Whitfield' })], records, { same: { 8: 'r3', 87: 'r3' } });
    expect(p.errors.some((e) => /Record r3 would be matched by file rows (8 and 87|87 and 8)/.test(e))).toBe(true);
    const ok = buildImportPlan([...file, shop(87, { name: 'Whitfield Floor Centre', town: 'Whitfield' })], records, { same: { 8: 'r2', 87: 'r3' } });
    expect(ok.errors).toEqual([]);
    expect(new Set(ok.updates.map((u) => u.recordId)).size).toBe(ok.updates.length);
  });
  it('a decision on a row or record that does not exist, or both same and new, stops the plan', () => {
    expect(buildImportPlan(file, records, { same: { 8: 'nope' } }).errors.join(' ')).toMatch(/not a Stellar record/);
    expect(buildImportPlan(file, records, { same: { 8: 'r2' }, new: [99] }).errors.join(' ')).toMatch(/row 99, which is not a shop row/);
    expect(buildImportPlan(file, records, { same: { 8: 'r2' }, new: [8] }).errors.join(' ')).toMatch(/both "same" and "new"/);
  });
  it('"new" adds the row even when a record looked close', () => {
    const p = buildImportPlan(file, records, { new: [8] });
    expect(p.inserts.map((i) => i.fileRow)).toEqual([8, 9]);
  });
  it('the same shop twice in the file stops the plan', () => {
    expect(buildImportPlan([...file, { ...file[0], fileRow: 50 }], records, { same: { 8: 'r2' } }).errors.join(' ')).toMatch(/rows 3 and 50 look like the same shop/);
  });
  it('the fingerprint changes when the plan does', () => {
    const a = buildImportPlan(file, records, { same: { 8: 'r2' } });
    expect(planFingerprint(a)).toBe(planFingerprint(buildImportPlan(file, records, { same: { 8: 'r2' } })));
    expect(planFingerprint(a)).not.toBe(planFingerprint(buildImportPlan(file, records, { same: { 8: 'r2' }, irelandStatus: 'on' })));
  });
});

describe('hiding the others', () => {
  const recs = (extra: any[] = []) => [
    { id: 'a', name: 'A', town: null, contact_email: null, listed_at: '2026-12-20', list_status: 'on' },
    { id: 'b', name: 'B', town: null, contact_email: null, listed_at: null, list_status: 'on' },
    { id: 'c', name: 'C', town: null, contact_email: null, listed_at: null, list_status: 'off' },
    ...extra,
  ];
  it('hides only records not on the list and not already hidden', () => {
    expect(buildHidePlan(recs(), 1)).toEqual({ errors: [], hide: ['b'], listed: 1 });
  });
  it('refuses if the list count is not what was expected, or a shop to hide is connected or holds a live link', () => {
    expect(buildHidePlan(recs(), 98).errors.join(' ')).toMatch(/1 records are marked as on the list, not the 98 expected/);
    expect(buildHidePlan(recs([{ id: 'd', name: 'D', town: null, contact_email: null, listed_at: null, user_id: 'u' }]), 1).errors.join(' ')).toMatch(/connected/);
    expect(buildHidePlan(recs([{ id: 'e', name: 'E', town: null, contact_email: null, listed_at: null, has_live_link: true }]), 1).errors.join(' ')).toMatch(/live invite link/);
  });
});
