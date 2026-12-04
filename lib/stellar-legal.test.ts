import { describe, it, expect } from 'vitest';
import { COMPANY, companyLine, STELLAR_TERMS, STELLAR_PRIVACY, type LegalDoc } from './stellar-legal';
import { registeredAddress } from './legal-address';

const allText = (d: LegalDoc) => [d.title, d.intro, ...d.sections.flatMap((s) => [s.heading, ...(s.paragraphs || []), ...(s.list || []), ...(s.after || [])])].join('\n');

describe('the company details on the Stellar terms and privacy pages', () => {
  it('both documents name the company, where it is registered and its registered office', () => {
    for (const doc of [STELLAR_TERMS, STELLAR_PRIVACY]) {
      const contact = doc.sections.find((s) => s.id === 'contact');
      expect(contact?.paragraphs).toContain(companyLine());
      expect(allText(doc)).toContain('registered in England and Wales');
      expect(allText(doc).replace(/\u00a0/g, ' ')).toContain(`Registered office: ${COMPANY.registeredOffice}.`);
    }
  });

  it('never shows a placeholder, a bracketed gap or an em dash', () => {
    for (const doc of [STELLAR_TERMS, STELLAR_PRIVACY]) {
      const t = allText(doc);
      expect(t).not.toMatch(/PASTE|\[[^\]]*\]|TODO|TBC|XXXX/i);
      expect(t).not.toContain('—');
    }
  });

  it('a company number, once given, has the Companies House shape and appears in the line', () => {
    if (COMPANY.number !== null) expect(COMPANY.number).toMatch(/^(\d{8}|[A-Z]{2}\d{6})$/);
    expect(companyLine({ ...COMPANY, number: '01234567' })).toBe(`${COMPANY.name} is a company registered in England and Wales (company number 01234567). Registered office: ${COMPANY.registeredOffice.replace('IP28 7DE', 'IP28\u00a07DE')}.`);
    expect(companyLine({ ...COMPANY, number: null })).not.toContain('company number');
  });

  it('the registered office is already in the one-line form the LEGAL_REGISTERED_ADDRESS setting takes', () => {
    expect(registeredAddress({ LEGAL_REGISTERED_ADDRESS: COMPANY.registeredOffice })).toBe(COMPANY.registeredOffice);
  });
});

describe('no mobile number on Stellar', () => {
  it('the privacy notice and terms never mention a mobile number or texts', () => {
    for (const doc of [STELLAR_TERMS, STELLAR_PRIVACY]) expect(allText(doc)).not.toMatch(/mobile|phone number|text message|\bSMS\b/i);
  });
  it('Stellar Settings does not ask for one (Chocka still does)', () => {
    const src = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../app/settings/page.tsx'), 'utf8') as string;
    const stellarBranch = src.slice(src.indexOf("if (tenant.slug === 'stellar') {"), src.indexOf('function MobileRow'));
    const chockaPart = stellarBranch.slice(stellarBranch.indexOf('\n  return (', stellarBranch.indexOf("if (tenant.slug === 'stellar') {") + 10));
    expect(stellarBranch.slice(0, stellarBranch.length - chockaPart.length)).not.toMatch(/MobileRow|Mobile number/);
    expect(src).toMatch(/<MobileRow initial=\{d\.user\.phone \|\| ''\} \/>/);
  });
});

describe('postcodes stay on one line', () => {
  it('a no-break space inside the postcode, in the line shown, not in the stored address', async () => {
    const { keepPostcodeTogether } = await import('./stellar-legal');
    expect(keepPostcodeTogether('Unit 82a James Carter Road, Bury St Edmunds, IP28 7DE')).toBe('Unit 82a James Carter Road, Bury St Edmunds, IP28\u00a07DE');
    expect(keepPostcodeTogether('1 Example Street, London, SW1A 1AA')).toBe('1 Example Street, London, SW1A\u00a01AA');
    expect(companyLine()).toContain('IP28\u00a07DE');
    expect(COMPANY.registeredOffice).toBe('Unit 82a James Carter Road, Bury St Edmunds, IP28 7DE');
  });
});

describe('what Tarkett can see, and the click count, said plainly', () => {
  it('the terms and privacy both say Tarkett sees how a shop compares, in its own console, and other shops never do', () => {
    for (const doc of [STELLAR_TERMS, STELLAR_PRIVACY]) expect(allText(doc)).toContain("how your shop is doing compared with the other shops in Tarkett's programme, including a league of shops by score, which Tarkett sees in its own online console (other shops never see it)");
  });
  it('the privacy notice says the review link is counted per send, never per customer', () => {
    expect(allText(STELLAR_PRIVACY)).toMatch(/count how many times the review link in each send is opened, as one number for the whole send, never for any one customer/);
  });
});
