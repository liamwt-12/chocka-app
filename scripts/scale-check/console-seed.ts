/**
 * A made-up estate for the console's speed test: 98 shops on the list, the first
 * `joined` of them connected, each with different figures, posts, replies, ads
 * and joining dates. Simulated only (see ./sim.ts): nothing real is read.
 */
import { seed, sim, DAY, SIM_START } from './harness';

const METRICS = ['BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH', 'BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'CALL_CLICKS', 'WEBSITE_CLICKS', 'BUSINESS_DIRECTION_REQUESTS', 'BUSINESS_BOOKINGS', 'MESSAGING_CLICKS'];
const iso = (daysAgo: number) => new Date(SIM_START - daysAgo * DAY).toISOString();

export async function seedConsole(joined: number, listed = 98) {
  const { users, profiles } = await seed(joined);
  const t = sim.tables;
  t.retailers = Array.from({ length: listed }, (_, i) => ({
    id: `retailer-${i + 1}`, tenant_id: 'tenant-stellar', user_id: i < joined ? `user-${i + 1}` : null, name: `Sim Shop ${String(i + 1).padStart(3, '0')}`, town: `Town ${i % 9}`,
    region: ['North', 'South', null][i % 3], list_status: 'on', exclude_from_count: false,
    connection_status: i < joined ? (i % 11 === 10 ? 'check_listing' : 'connected') : null,
    ad_start_date: i < joined && i % 8 === 3 ? '2026-09-01' : null, ad_spend_pence: i % 8 === 3 ? 25_000 : null,
  }));
  t.retailer_invites = t.retailers.filter((_, i) => i % 2 === 0).map((r, i) => ({ id: `inv-${i}`, retailer_id: r.id, status: 'pending', expires_at: iso(-20), created_at: iso(10), accepted_at: null, opened_at: i % 3 ? iso(i % 9) : null }));
  t.shop_reps = t.retailers.map((r, i) => ({ retailer_id: r.id, rep_name: `Rep ${i % 7}` }));
  t.score_snapshots = []; t.review_request_sends = []; t.daily_metrics = [];
  users.forEach((u, i) => { if (i % 5 === 4) { u.auto_post_enabled = false; u.auto_reply_enabled = false; } if (i % 13 === 12) u.token_status = 'invalid'; });
  profiles.forEach((p, i) => {
    // Some joined a week ago, most months ago, a few more than a year ago.
    p.created_at = iso([90, 7, 40, 200, 380][i % 5]);
    Object.assign(p, { audit_score: 40 + (i % 30), audit_score_after: i % 4 ? 45 + (i % 40) : null, review_rating: 4 + (i % 10) / 10, review_count: 10 + i, reviews_read: 10 + i, reviews_answered: 4 + i, review_snapshot_at: iso(1) });
    // Every ninth shop has nothing from last year; every seventh has a hole in the last few weeks.
    for (let d = 1; d <= 470; d++) {
      if ((d > 110 && d < 190) || (d > 250 && d < 330)) continue;
      if ((i % 9 === 8 && d > 200) || (i % 7 === 6 && d < 25)) continue;
      METRICS.forEach((metric, m) => t.daily_metrics.push({ profile_id: p.id, date: iso(d).slice(0, 10), metric, value: (i * 7 + d * 3 + m * 5) % (d < 80 ? 13 : 11) }));
    }
    for (let k = 0; k < i % 5; k++) t.scheduled_posts.push({ id: `po-${i}-${k}`, profile_id: p.id, status: 'published', published_at: iso(k * 9 + 1) });
    if (i % 3 === 0) t.change_log.push({ id: `ch-${i}`, profile_id: p.id, status: 'applied', source: 'fix', reverted_at: null, action: 'update_location', target: 'regularHours,profile', created_at: iso(5 + (i % 20)) });
    t.score_snapshots.push({ profile_id: p.id, tenant_id: 'tenant-stellar', measured_at: iso(35 + (i % 20)), total: 40 + (i % 30) }, { profile_id: p.id, tenant_id: 'tenant-stellar', measured_at: iso(3), total: 45 + (i % 30) });
    if (i % 20 === 0) t.review_request_sends.push({ batch_id: `b-${i}`, retailer_id: `retailer-${i + 1}`, tenant_id: 'tenant-stellar', sent_at: iso(40), asked: 12, clicks: 5 });
  });
}
