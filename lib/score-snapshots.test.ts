import { describe, it, expect, vi } from 'vitest';
import { snapshotRow, recordScoreSnapshot } from './score-snapshots';

const audit = { score: 46, items: [{ key: 'description', label: 'Business description', score: 10, maxScore: 15, status: 'amber', detail: 'Set' }, { key: 'hours', label: 'Opening hours', score: 12, maxScore: 12, status: 'green', detail: 'Set' }] } as any;
const db = (error: any = null, thrown = false) => {
  const insert = vi.fn(async () => { if (thrown) throw new Error('relation "score_snapshots" does not exist'); return { error }; });
  return { db: { from: vi.fn(() => ({ insert })) }, insert };
};

describe('score history', () => {
  it('stores the total and every check as measured, with where it came from', () => {
    const at = new Date('2026-11-24T10:00:00Z');
    expect(snapshotRow('p1', 't1', audit, 'connect', at)).toEqual({
      profile_id: 'p1', tenant_id: 't1', measured_at: at.toISOString(), total: 46, source: 'connect',
      checks: [{ key: 'description', label: 'Business description', score: 10, max: 15, status: 'amber', detail: 'Set' }, { key: 'hours', label: 'Opening hours', score: 12, max: 12, status: 'green', detail: 'Set' }],
    });
  });
  it('keeps the total on the 0 to 100 scale', () => {
    expect(snapshotRow('p', 't', { score: 140, items: [] } as any, 'manual').total).toBe(100);
    expect(snapshotRow('p', 't', { score: -3, items: [] } as any, 'manual').total).toBe(0);
  });
  it('writes one row, and never throws when the write fails or the table is missing', async () => {
    const ok = db(); expect(await recordScoreSnapshot(ok.db, 'p', 't', audit, 'monthly_report')).toBe(true); expect(ok.insert).toHaveBeenCalledTimes(1);
    expect(await recordScoreSnapshot(db({ message: 'nope' }).db, 'p', 't', audit, 'connect')).toBe(false);
    expect(await recordScoreSnapshot(db(null, true).db, 'p', 't', audit, 'connect')).toBe(false);
  });
  it('writes nothing without a profile, a tenant or a score', async () => {
    const x = db();
    for (const args of [[null, 't', audit], ['p', null, audit], ['p', 't', null], ['p', 't', { items: [] }]] as const) expect(await recordScoreSnapshot(x.db, args[0] as any, args[1] as any, args[2] as any, 'manual')).toBe(false);
    expect(x.insert).not.toHaveBeenCalled();
  });
});
