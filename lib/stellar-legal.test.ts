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
      expect(allText(doc)).toContain(`Registered office: ${COMPANY.registeredOffice}.`);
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
    expect(companyLine({ ...COMPANY, number: '01234567' })).toBe(`${COMPANY.name} is a company registered in England and Wales (company number 01234567). Registered office: ${COMPANY.registeredOffice}.`);
    expect(companyLine({ ...COMPANY, number: null })).not.toContain('company number');
  });

  it('the registered office is already in the one-line form the LEGAL_REGISTERED_ADDRESS setting takes', () => {
    expect(registeredAddress({ LEGAL_REGISTERED_ADDRESS: COMPANY.registeredOffice })).toBe(COMPANY.registeredOffice);
  });
});
