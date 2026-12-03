import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { sendSMS, canText, textsAllowed } from './twilio';

const STELLAR = { slug: 'stellar' } as const;
const CHOCKA = { slug: 'chocka' } as const;

afterEach(() => { vi.unstubAllGlobals(); });

describe('Stellar never sends a text', () => {
  it('canText: Chocka exactly as before (texts on and a number); Stellar never', () => {
    expect(canText({ sms_enabled: true, phone_number: '+447700900000' }, CHOCKA)).toBe(true);
    expect(canText({ sms_enabled: false, phone_number: '+447700900000' }, CHOCKA)).toBe(false);
    expect(canText({ sms_enabled: true, phone_number: null }, CHOCKA)).toBe(false);
    expect(canText({ sms_enabled: true, phone_number: '+447700900000' }, STELLAR)).toBe(false);
    expect(textsAllowed(STELLAR)).toBe(false);
  });

  it('sendSMS refuses a Stellar recipient without reaching Twilio', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await sendSMS({ to: '+447700900000', body: 'x', tenant: STELLAR })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sendSMS still sends for Chocka', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ sid: 'SM1' }) }); vi.stubGlobal('fetch', fetch);
    expect(await sendSMS({ to: '+447700900000', body: 'x', tenant: CHOCKA })).toBe('SM1');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('every file that sends a text checks canText, and no send site checks sms_enabled by itself', () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f) && !/\.test\./.test(f)) files.push(p); } };
    walk(resolve(__dirname, '../app'));
    const senders = files.filter((f) => /sendSMS\(/.test(readFileSync(f, 'utf8')));
    expect(senders.length).toBeGreaterThanOrEqual(6);
    for (const f of senders) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toMatch(/canText\(/);
      expect(src, f).not.toMatch(/\bsms_enabled\s*&&\s*\w+\??\.phone_number/);
      for (const m of Array.from(src.matchAll(/sendSMS\(\{[^}]*\}/g))) expect(m[0], f).toMatch(/tenant:/);
    }
  });
});
