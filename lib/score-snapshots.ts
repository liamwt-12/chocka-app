/**
 * Score history: one row per measurement of a shop's listing (migration
 * 20261124110000_score_snapshots). Written when the shop connects, each time the
 * monthly report measures, and on any other measurement ('manual').
 *
 * Best effort by design: a failed write is logged and never stops what was being
 * done (onboarding, the report). Before the migration is applied every write
 * fails quietly with one log line.
 */
import type { AuditResult } from './audit';

export type SnapshotSource = 'connect' | 'monthly_report' | 'manual';
export interface SnapshotDb { from(table: string): any }

export function snapshotRow(profileId: string, tenantId: string, audit: Pick<AuditResult, 'score' | 'items'>, source: SnapshotSource, at: Date = new Date()) {
  return {
    profile_id: profileId,
    tenant_id: tenantId,
    measured_at: at.toISOString(),
    total: Math.max(0, Math.min(100, Math.round(audit.score))),
    checks: (audit.items || []).map((i) => ({ key: i.key, label: i.label, score: i.score, max: i.maxScore, status: i.status, detail: i.detail })),
    source,
  };
}

export async function recordScoreSnapshot(db: SnapshotDb, profileId: string | null | undefined, tenantId: string | null | undefined, audit: Pick<AuditResult, 'score' | 'items'> | null | undefined, source: SnapshotSource, at: Date = new Date()): Promise<boolean> {
  if (!profileId || !tenantId || !audit || typeof audit.score !== 'number') return false;
  try {
    const { error } = await db.from('score_snapshots').insert(snapshotRow(profileId, tenantId, audit, source, at));
    if (error) { console.warn(`[score-snapshots] not recorded (${source}) for profile ${profileId}: ${String(error.message).slice(0, 160)}`); return false; }
    return true;
  } catch (e: any) {
    console.warn(`[score-snapshots] not recorded (${source}) for profile ${profileId}: ${String(e?.message).slice(0, 160)}`);
    return false;
  }
}
