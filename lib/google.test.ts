import { describe, it, expect, afterEach, vi } from 'vitest';
import { getManageableListings, getGoogleAuthUrl, getLocationFull, replyToReview, GbpError, placeIdFromMapsUri, getReviews, REVIEWS_PAGE_SIZE } from './google';

// ── Mock helpers ──────────────────────────────────────────────────────────
// These stub Google's HTTP responses in the exact shapes each scenario
// produces. They prove the enumeration / filter / error-mapping LOGIC given
// those shapes — they do NOT prove the shapes match real Google (that's the
// live matrix in TEST_MATRIX.md).

type Loc = { name: string; title?: string; storefrontAddress?: any; latlng?: any; categories?: any };
type Acct = { name: string; accountName?: string; type?: string; role?: string };

function resp(ok: boolean, status: number, body: any, text?: string) {
  return { ok, status, json: async () => body, text: async () => text ?? JSON.stringify(body) } as any;
}

function accountFromLocationsUrl(u: string): string {
  return u.match(/(accounts\/[^/]+)\/locations/)?.[1] ?? '';
}

function mockGoogle(opts: {
  accounts?: Acct[];
  accountsStatus?: number;
  locationsByAccount?: Record<string, Loc[]>;
  failLocationsFor?: string[];
}) {
  const { accounts = [], accountsStatus = 200, locationsByAccount = {}, failLocationsFor = [] } = opts;
  global.fetch = vi.fn(async (url: any) => {
    const u = String(url);
    if (u.includes('mybusinessaccountmanagement')) {
      if (accountsStatus !== 200) return resp(false, accountsStatus, { error: { status: 'UNAUTHENTICATED' } }, 'invalid_grant');
      return resp(true, 200, { accounts });
    }
    if (u.includes('/locations?readMask')) {
      const acct = accountFromLocationsUrl(u);
      if (failLocationsFor.includes(acct)) return resp(false, 500, { error: { status: 'INTERNAL' } });
      return resp(true, 200, { locations: locationsByAccount[acct] || [] });
    }
    return resp(false, 404, { error: { status: 'NOT_FOUND' } }, JSON.stringify({ error: { status: 'NOT_FOUND' } }));
  }) as any;
}

const loc = (name: string, title: string): Loc => ({
  name, title,
  storefrontAddress: { addressLines: ['1 High St'], locality: 'Leeds', postalCode: 'LS1 1AA' },
  latlng: { latitude: 53.8, longitude: -1.5 },
  categories: { primaryCategory: { displayName: 'Flooring store' } },
});

afterEach(() => { vi.restoreAllMocks(); delete (global as any).fetch; });

// ── getManageableListings: enumeration + role filter (cases 1–8) ────────────
describe('getManageableListings', () => {
  it('Case 1 — owner with one location: returns that one listing', async () => {
    mockGoogle({
      accounts: [{ name: 'accounts/own', type: 'PERSONAL', role: 'PRIMARY_OWNER' }],
      locationsByAccount: { 'accounts/own': [loc('locations/1', 'My Shop')] },
    });
    const out = await getManageableListings('t');
    expect(out).toHaveLength(1);
    expect(out[0].locationName).toBe('locations/1');
    expect(out[0].address).toBe('1 High St, Leeds, LS1 1AA');
    expect(out[0].category).toBe('Flooring store');
  });

  it('Case 2 — manager with an EMPTY personal account first + one managed group location: picks the managed one, never the empty personal', async () => {
    mockGoogle({
      accounts: [
        { name: 'accounts/personal', type: 'PERSONAL', role: 'PRIMARY_OWNER' }, // empty, sorts first
        { name: 'accounts/group', type: 'LOCATION_GROUP', role: 'MANAGER', accountName: 'Tarkett Group' },
      ],
      locationsByAccount: {
        'accounts/personal': [],
        'accounts/group': [loc('locations/shop', 'Retailer Shop')],
      },
    });
    const out = await getManageableListings('t');
    expect(out).toHaveLength(1);
    expect(out[0].locationName).toBe('locations/shop');   // the regression the old accounts[0]/locations[0] caused
    expect(out[0].accountName).toBe('accounts/group');
    expect(out[0].accountDisplay).toBe('Tarkett Group');
  });

  it('Case 3 — manager with several locations: returns all of them', async () => {
    mockGoogle({
      accounts: [{ name: 'accounts/group', type: 'LOCATION_GROUP', role: 'MANAGER' }],
      locationsByAccount: { 'accounts/group': [loc('locations/a', 'Shop A'), loc('locations/b', 'Shop B'), loc('locations/c', 'Shop C')] },
    });
    const out = await getManageableListings('t');
    expect(out.map(l => l.locationName)).toEqual(['locations/a', 'locations/b', 'locations/c']);
  });

  it('Case 4 — group-manager: location under a LOCATION_GROUP is enumerated', async () => {
    mockGoogle({
      accounts: [{ name: 'accounts/grp', type: 'LOCATION_GROUP', role: 'MANAGER' }],
      locationsByAccount: { 'accounts/grp': [loc('locations/grouped', 'Grouped Shop')] },
    });
    const out = await getManageableListings('t');
    expect(out).toHaveLength(1);
    expect(out[0].accountType).toBe('LOCATION_GROUP');
  });

  it('Case 5 — empty personal account only: returns nothing (→ no_profile, not a crash)', async () => {
    mockGoogle({
      accounts: [{ name: 'accounts/personal', type: 'PERSONAL', role: 'PRIMARY_OWNER' }],
      locationsByAccount: { 'accounts/personal': [] },
    });
    const out = await getManageableListings('t');
    expect(out).toHaveLength(0);
  });

  it('Case 7 — mixed owner + group: returns listings from both accounts', async () => {
    mockGoogle({
      accounts: [
        { name: 'accounts/own', type: 'PERSONAL', role: 'PRIMARY_OWNER' },
        { name: 'accounts/grp', type: 'LOCATION_GROUP', role: 'MANAGER' },
      ],
      locationsByAccount: {
        'accounts/own': [loc('locations/mine', 'My Own Shop')],
        'accounts/grp': [loc('locations/managed', 'Managed Shop')],
      },
    });
    const out = await getManageableListings('t');
    expect(out.map(l => l.locationName).sort()).toEqual(['locations/managed', 'locations/mine']);
  });

  it('Case 8a — role filter: accounts without a management role are excluded even if they hold locations', async () => {
    mockGoogle({
      accounts: [
        { name: 'accounts/mgr', type: 'LOCATION_GROUP', role: 'MANAGER' },
        { name: 'accounts/comm', type: 'LOCATION_GROUP', role: 'COMMUNITY_MANAGER' }, // not a manage role
        { name: 'accounts/norole', type: 'LOCATION_GROUP' },                          // no role at all
      ],
      locationsByAccount: {
        'accounts/mgr': [loc('locations/ok', 'Manageable')],
        'accounts/comm': [loc('locations/no1', 'Excluded 1')],
        'accounts/norole': [loc('locations/no2', 'Excluded 2')],
      },
    });
    const out = await getManageableListings('t');
    expect(out.map(l => l.locationName)).toEqual(['locations/ok']);
  });

  it('all-or-nothing — a per-account locations failure aborts enumeration (never a partial set → wrong auto-bind)', async () => {
    mockGoogle({
      accounts: [
        { name: 'accounts/good', type: 'LOCATION_GROUP', role: 'MANAGER' },
        { name: 'accounts/bad', type: 'LOCATION_GROUP', role: 'MANAGER' },
      ],
      locationsByAccount: { 'accounts/good': [loc('locations/good', 'Good Shop')] },
      failLocationsFor: ['accounts/bad'],
    });
    await expect(getManageableListings('t')).rejects.toThrow();
  });

  it('pagination — follows accounts.list nextPageToken across pages', async () => {
    global.fetch = vi.fn(async (url: any) => {
      const u = String(url);
      if (u.includes('mybusinessaccountmanagement')) {
        return u.includes('pageToken')
          ? resp(true, 200, { accounts: [{ name: 'accounts/b', type: 'LOCATION_GROUP', role: 'MANAGER' }] })
          : resp(true, 200, { accounts: [{ name: 'accounts/a', type: 'PERSONAL', role: 'PRIMARY_OWNER' }], nextPageToken: 'p2' });
      }
      if (u.includes('/locations')) {
        const acct = accountFromLocationsUrl(u);
        return resp(true, 200, { locations: acct === 'accounts/a' ? [loc('locations/a', 'A')] : [loc('locations/b', 'B')] });
      }
      return resp(false, 404, {});
    }) as any;
    const out = await getManageableListings('t');
    expect(out.map(l => l.locationName).sort()).toEqual(['locations/a', 'locations/b']);
  });

  it('pagination — follows locations.list nextPageToken within one account', async () => {
    global.fetch = vi.fn(async (url: any) => {
      const u = String(url);
      if (u.includes('mybusinessaccountmanagement')) return resp(true, 200, { accounts: [{ name: 'accounts/grp', type: 'LOCATION_GROUP', role: 'MANAGER' }] });
      if (u.includes('/locations')) {
        return u.includes('pageToken')
          ? resp(true, 200, { locations: [loc('locations/2', 'Two')] })
          : resp(true, 200, { locations: [loc('locations/1', 'One')], nextPageToken: 'p2' });
      }
      return resp(false, 404, {});
    }) as any;
    const out = await getManageableListings('t');
    expect(out.map(l => l.locationName)).toEqual(['locations/1', 'locations/2']);
  });

  it('Case 6 — revoked/expired token: accounts.list fails, enumeration throws (→ mapped to reconnect upstream)', async () => {
    mockGoogle({ accountsStatus: 401 });
    await expect(getManageableListings('t')).rejects.toThrow();
  });
});

// ── Transient retry on the enumeration path ─────────────────────────────────
// getManageableListings is all-or-nothing by design, so one Google blip used to
// end a signup on /no-profile — a page telling a retailer with a perfectly good
// listing to go and create one. Transients are retried before they become an
// outcome. 4xx is NOT retried: it is a decision Google will repeat.
describe('getManageableListings transient retry', () => {
  it('retries a 500 on accounts and succeeds on the second attempt', async () => {
    vi.useFakeTimers();
    let calls = 0;
    global.fetch = vi.fn(async (url: any) => {
      if (String(url).includes('mybusinessaccountmanagement')) {
        calls++;
        if (calls === 1) return resp(false, 500, { error: { status: 'INTERNAL' } });
        return resp(true, 200, { accounts: [{ name: 'accounts/1', role: 'OWNER' }] });
      }
      return resp(true, 200, { locations: [loc('locations/1', 'Shop')] });
    }) as any;

    const p = getManageableListings('t');
    await vi.runAllTimersAsync();
    const out = await p;
    vi.useRealTimers();

    expect(calls).toBe(2);
    expect(out).toHaveLength(1);
  });

  it('retries a 429 on locations', async () => {
    vi.useFakeTimers();
    let locCalls = 0;
    global.fetch = vi.fn(async (url: any) => {
      if (String(url).includes('mybusinessaccountmanagement')) {
        return resp(true, 200, { accounts: [{ name: 'accounts/1', role: 'OWNER' }] });
      }
      locCalls++;
      if (locCalls === 1) return resp(false, 429, {}, 'rate limited');
      return resp(true, 200, { locations: [loc('locations/1', 'Shop')] });
    }) as any;

    const p = getManageableListings('t');
    await vi.runAllTimersAsync();
    expect(await p).toHaveLength(1);
    vi.useRealTimers();
    expect(locCalls).toBe(2);
  });

  it('gives up after the configured retries and still throws', async () => {
    // The all-or-nothing guarantee must survive the retry: a persistent failure
    // still throws rather than returning a partial set.
    vi.useFakeTimers();
    let calls = 0;
    global.fetch = vi.fn(async () => { calls++; return resp(false, 503, { error: { status: 'UNAVAILABLE' } }); }) as any;

    const p = getManageableListings('t').catch((e) => e);
    await vi.runAllTimersAsync();
    const err = await p;
    vi.useRealTimers();

    expect(err).toBeInstanceOf(GbpError);
    expect(err.status).toBe(503);
    expect(calls).toBe(4); // initial + 3 retries
  });

  it('does NOT retry a 403 — Google will give the same answer again', async () => {
    let calls = 0;
    global.fetch = vi.fn(async () => { calls++; return resp(false, 403, {}, JSON.stringify({ error: { status: 'PERMISSION_DENIED' } })); }) as any;

    const err = await getManageableListings('t').catch((e) => e);
    expect(err).toBeInstanceOf(GbpError);
    expect(err.googleStatus).toBe('PERMISSION_DENIED');
    expect(calls).toBe(1);
  });

  it('does not delay the success path at all', async () => {
    // No fake timers: if a successful enumeration ever awaited a backoff, this
    // test would hang rather than fail politely.
    mockGoogle({
      accounts: [{ name: 'accounts/1', role: 'OWNER' }],
      locationsByAccount: { 'accounts/1': [loc('locations/1', 'Shop')] },
    });
    expect(await getManageableListings('t')).toHaveLength(1);
  });
});

// ── getLocationFull: status-aware errors the audit route maps to codes ───────
describe('getLocationFull error mapping', () => {
  it('Case 8b — 403 PERMISSION_DENIED → GbpError carrying status 403 + PERMISSION_DENIED', async () => {
    global.fetch = vi.fn(async () => resp(false, 403, {}, JSON.stringify({ error: { status: 'PERMISSION_DENIED' } }))) as any;
    const err = await getLocationFull('t', 'locations/x').catch(e => e);
    expect(err).toBeInstanceOf(GbpError);
    expect(err.status).toBe(403);
    expect(err.googleStatus).toBe('PERMISSION_DENIED');
  });

  it('404 NOT_FOUND → GbpError carrying status 404 + NOT_FOUND', async () => {
    global.fetch = vi.fn(async () => resp(false, 404, {}, JSON.stringify({ error: { status: 'NOT_FOUND' } }))) as any;
    const err = await getLocationFull('t', 'locations/x').catch(e => e);
    expect(err).toBeInstanceOf(GbpError);
    expect(err.status).toBe(404);
    expect(err.googleStatus).toBe('NOT_FOUND');
  });

  it('200 → returns the location payload', async () => {
    global.fetch = vi.fn(async () => resp(true, 200, { name: 'locations/x', title: 'Shop' })) as any;
    const out = await getLocationFull('t', 'locations/x');
    expect(out.title).toBe('Shop');
  });
});

// ── replyToReview: status-aware errors the approval page maps to screens ────
// It used to throw a bare Error, so the approval page could only ever say
// "Something went wrong" and offer the same advice for three unrelated
// failures — one of which (the review is gone) has nothing to retry at all.
describe('replyToReview error mapping', () => {
  it('403 PERMISSION_DENIED → GbpError carrying status 403 + PERMISSION_DENIED', async () => {
    global.fetch = vi.fn(async () => resp(false, 403, {}, JSON.stringify({ error: { status: 'PERMISSION_DENIED' } }))) as any;
    const err = await replyToReview('t', 'locations/x/reviews/y', 'thanks!').catch(e => e);
    expect(err).toBeInstanceOf(GbpError);
    expect(err.status).toBe(403);
    expect(err.googleStatus).toBe('PERMISSION_DENIED');
  });

  it('404 NOT_FOUND → GbpError carrying status 404 + NOT_FOUND', async () => {
    // The reviewer deleted it. The page clears the pending reply rather than
    // inviting a retry against something that no longer exists.
    global.fetch = vi.fn(async () => resp(false, 404, {}, JSON.stringify({ error: { status: 'NOT_FOUND' } }))) as any;
    const err = await replyToReview('t', 'locations/x/reviews/y', 'thanks!').catch(e => e);
    expect(err).toBeInstanceOf(GbpError);
    expect(err.status).toBe(404);
    expect(err.googleStatus).toBe('NOT_FOUND');
  });

  it('429 → GbpError with no googleStatus, which the page treats as retryable', async () => {
    global.fetch = vi.fn(async () => resp(false, 429, {}, 'rate limited')) as any;
    const err = await replyToReview('t', 'locations/x/reviews/y', 'thanks!').catch(e => e);
    expect(err).toBeInstanceOf(GbpError);
    expect(err.status).toBe(429);
    expect(err.googleStatus).toBeNull();
  });

  it('keeps the message it always threw, for the callers that only log it', () => {
    // review-alerts and profile-fix catch this and log; changing the text would
    // have silently changed what shows up in their logs.
    global.fetch = vi.fn(async () => resp(false, 400, {}, 'bad request')) as any;
    return replyToReview('t', 'locations/x/reviews/y', 'thanks!').catch((e) => {
      expect(e.message).toBe('Failed to reply: bad request');
    });
  });

  it('200 → returns the payload', async () => {
    global.fetch = vi.fn(async () => resp(true, 200, { comment: 'thanks!' })) as any;
    expect((await replyToReview('t', 'locations/x/reviews/y', 'thanks!')).comment).toBe('thanks!');
  });
});

describe('placeIdFromMapsUri', () => {
  // The place id rides in free on the location enumeration every signup already
  // makes. Before this, google_place_id was set only by a conditional fallback
  // buried in the dashboard, so 1 of 6 production profiles had one.

  it('pulls the id out of a real mapsUri', () => {
    expect(placeIdFromMapsUri('https://maps.google.com/?cid=123&place_id=ChIJabc123')).toBe('ChIJabc123');
  });

  it('accepts the colon form as well as the equals form', () => {
    expect(placeIdFromMapsUri('https://maps.google.com/?q=place_id:ChIJxyz789')).toBe('ChIJxyz789');
  });

  it('stops at the next parameter rather than swallowing the rest of the URL', () => {
    expect(placeIdFromMapsUri('https://maps.google.com/?place_id=ChIJabc&hl=en')).toBe('ChIJabc');
  });

  it('returns undefined — never an empty string — when there is nothing to find', () => {
    // undefined and '' are different downstream: one writes NULL, the other
    // writes a resolved-but-empty id that would compare equal to nothing.
    expect(placeIdFromMapsUri('https://maps.google.com/?cid=123')).toBeUndefined();
    expect(placeIdFromMapsUri('')).toBeUndefined();
    expect(placeIdFromMapsUri(null)).toBeUndefined();
    expect(placeIdFromMapsUri(undefined)).toBeUndefined();
  });
});

// ── getReviews: every page, not just the first ───────────────────────────────


describe('getReviews pagination', () => {
  function pagedFetch(pages: Array<{ reviews: any[]; nextPageToken?: string }>) {
    const urls: string[] = [];
    global.fetch = vi.fn(async (url: any) => {
      urls.push(String(url));
      const token = new URL(String(url)).searchParams.get('pageToken');
      const idx = token ? Number(token.replace('p', '')) : 0;
      const body = { ...pages[idx], averageRating: 4.6, totalReviewCount: 120 };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as any;
    return urls;
  }
  const revs = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ name: `r${from + i}` }));

  it('follows nextPageToken until the last page', async () => {
    const urls = pagedFetch([
      { reviews: revs(50), nextPageToken: 'p1' },
      { reviews: revs(50, 50), nextPageToken: 'p2' },
      { reviews: revs(20, 100) },
    ]);
    const res = await getReviews('t', 'locations/1', 'accounts/9');
    expect(res.reviews).toHaveLength(120);
    expect(res.reviews[119].name).toBe('r119');
    expect(res).toMatchObject({ averageRating: 4.6, totalReviewCount: 120, truncated: false });
    expect(urls).toHaveLength(3);
    expect(urls[0]).toContain(`pageSize=${REVIEWS_PAGE_SIZE}`);
    expect(urls[0]).toContain('accounts/9/locations/1/reviews');
    expect(urls[2]).toContain('pageToken=p2');
  });

  it('stops at the page cap and says so', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    pagedFetch([{ reviews: revs(50), nextPageToken: 'p1' }, { reviews: revs(50), nextPageToken: 'p0' }]);
    const res = await getReviews('t', 'locations/1', undefined, 3);
    expect(res.reviews).toHaveLength(150);
    expect(res.truncated).toBe(true);
  });

  it('handles a location with no reviews', async () => {
    pagedFetch([{ reviews: undefined as any }]);
    const res = await getReviews('t', 'locations/1');
    expect(res.reviews).toEqual([]);
  });

  it('throws on a failed page rather than returning a partial set', async () => {
    let n = 0;
    global.fetch = vi.fn(async () => (n++ === 0
      ? new Response(JSON.stringify({ reviews: revs(50), nextPageToken: 'p1' }), { status: 200 })
      : new Response('quota', { status: 429 }))) as any;
    await expect(getReviews('t', 'locations/1')).rejects.toThrow(/Failed to get reviews/);
  });
});


describe('one door for every Google request', () => {
  it('a "too many requests" answer on a read is retried, then succeeds', async () => {
    const { getAttributes, setGoogleRetryDelaysForTests } = await import('./google');
    const before = setGoogleRetryDelaysForTests([0, 0, 0]);
    let calls = 0;
    global.fetch = vi.fn(async () => (++calls < 3 ? resp(false, 429, {}, '{"error":{"status":"RESOURCE_EXHAUSTED"}}') : resp(true, 200, { attributes: [] }))) as any;
    try { expect(await getAttributes('t', 'locations/1')).toEqual({ attributes: [] }); } finally { setGoogleRetryDelaysForTests(before); }
    expect(calls).toBe(3);
  });

  it('creating a post is retried on 429 but NOT on a 5xx, which may have landed', async () => {
    const { createLocalPost, setGoogleRetryDelaysForTests } = await import('./google');
    const before = setGoogleRetryDelaysForTests([0, 0, 0]);
    try {
      let calls = 0;
      global.fetch = vi.fn(async () => { calls++; return resp(false, 503, {}, 'bad moment'); }) as any;
      await expect(createLocalPost('t', 'locations/1', 'hello')).rejects.toThrow(/503/);
      expect(calls).toBe(1);
      calls = 0;
      global.fetch = vi.fn(async () => (++calls < 2 ? resp(false, 429, {}, 'slow down') : resp(true, 200, { name: 'p' }))) as any;
      expect(await createLocalPost('t', 'locations/1', 'hello')).toEqual({ name: 'p' });
      expect(calls).toBe(2);
    } finally { setGoogleRetryDelaysForTests(before); }
  });

  it('a busy Google on the sign-in refresh is NOT a dead connection; invalid_grant is', async () => {
    const { refreshAccessToken, isDeadGrant, GoogleAuthError, setGoogleRetryDelaysForTests } = await import('./google');
    const before = setGoogleRetryDelaysForTests([0, 0, 0]);
    try {
      global.fetch = vi.fn(async () => resp(false, 429, {}, '{"error":"rate_limited"}')) as any;
      const busy = await refreshAccessToken('rt').catch((e) => e);
      expect(busy).toBeInstanceOf(GoogleAuthError);
      expect(isDeadGrant(busy)).toBe(false);
      global.fetch = vi.fn(async () => resp(false, 400, {}, '{"error":"invalid_grant"}')) as any;
      const dead = await refreshAccessToken('rt').catch((e) => e);
      expect(isDeadGrant(dead)).toBe(true);
      expect((global.fetch as any).mock.calls).toHaveLength(1); // a refusal is not retried
    } finally { setGoogleRetryDelaysForTests(before); }
  });

  it('nothing marks a shop disconnected without asking isDeadGrant', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['../app/api/audit/route.ts', '../app/api/cron/post-publisher/route.ts', '../app/api/reviews/auto-reply/route.ts', '../app/api/profile-fix/route.ts']) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8');
      if (/token_status: 'invalid'/.test(src)) expect(src).toMatch(/isDeadGrant/);
    }
  });

  it('every call in the file goes through the retrying door', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('./google.ts', import.meta.url), 'utf8');
    expect(src.match(/await fetch\(/g)).toHaveLength(1); // the one inside googleFetch
  });
});

// ── What the lookup saw, for the sign-in log ────────────────────────────────
describe('the lookup summary and the account chooser', () => {
  it('says how many accounts, which were skipped for their role, and how many listings each kept one held', async () => {
    mockGoogle({
      accounts: [
        { name: 'accounts/own', type: 'PERSONAL', role: 'PRIMARY_OWNER' },
        { name: 'accounts/grp', type: 'LOCATION_GROUP' },
      ],
      locationsByAccount: { 'accounts/own': [loc('locations/1', 'My Shop'), loc('locations/2', 'Other Shop')] },
    });
    const lines: string[] = [];
    const out = await getManageableListings('t', (l) => lines.push(l));
    expect(out).toHaveLength(2);
    expect(lines).toEqual(['accounts=2; skipped for role=1; listings=2; each: PERSONAL/PRIMARY_OWNER:2, LOCATION_GROUP/no-role:skipped']);
  });

  it('an account with no accounts at all still reports, and carries no name, id or title', async () => {
    mockGoogle({ accounts: [], locationsByAccount: {} });
    const lines: string[] = [];
    expect(await getManageableListings('t', (l) => lines.push(l))).toHaveLength(0);
    expect(lines).toEqual(['accounts=0; skipped for role=0; listings=0']);
  });

  it('never names the account or the shop', async () => {
    mockGoogle({
      accounts: [{ name: 'accounts/own', accountName: 'Jo Bloggs', type: 'PERSONAL', role: 'OWNER' }],
      locationsByAccount: { 'accounts/own': [loc('locations/1', 'My Shop')] },
    });
    const lines: string[] = [];
    await getManageableListings('t', (l) => lines.push(l));
    expect(lines[0]).not.toMatch(/Jo Bloggs|My Shop|accounts\/own|locations\/1/);
  });

  it('a logger that throws does not break the lookup', async () => {
    mockGoogle({
      accounts: [{ name: 'accounts/own', type: 'PERSONAL', role: 'PRIMARY_OWNER' }],
      locationsByAccount: { 'accounts/own': [loc('locations/1', 'My Shop')] },
    });
    expect(await getManageableListings('t', () => { throw new Error('boom'); })).toHaveLength(1);
  });

  it('the Stellar sign-in link asks Google for the account chooser as well as consent', () => {
    process.env.GOOGLE_CLIENT_ID = 'test-client';
    const url = new URL(getGoogleAuthUrl(undefined, 'https://example.test/cb', true));
    expect(url.searchParams.get('prompt')).toBe('consent select_account');
    expect(url.searchParams.get('access_type')).toBe('offline');
  });

  it("Chocka's sign-in link is unchanged: the whole address, character for character, as it was before the chooser", () => {
    process.env.GOOGLE_CLIENT_ID = 'test-client';
    process.env.GOOGLE_REDIRECT_URI = 'https://app.example.test/api/auth/callback/google';
    const state = JSON.stringify({ action: 'login', plan: null });
    const before =
      'https://accounts.google.com/o/oauth2/v2/auth?client_id=test-client' +
      '&redirect_uri=https%3A%2F%2Fapp.example.test%2Fapi%2Fauth%2Fcallback%2Fgoogle' +
      '&response_type=code' +
      '&scope=openid+email+profile+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fbusiness.manage' +
      '&access_type=offline&prompt=consent' +
      '&state=%7B%22action%22%3A%22login%22%2C%22plan%22%3Anull%7D';
    // Called the way the Chocka sign-in calls it: no redirect address of its own, no chooser.
    expect(getGoogleAuthUrl(state, undefined, false)).toBe(before);
    expect(getGoogleAuthUrl(state)).toBe(before);
    expect(getGoogleAuthUrl(state)).not.toContain('select_account');
  });

  it('the sign-in only asks for the chooser on Stellar', () => {
    const cb = require('fs').readFileSync(require('path').join(__dirname, '../app/api/auth/callback/google/route.ts'), 'utf8');
    expect(cb).toContain("getGoogleAuthUrl(state, redirectUri, tenant.slug === 'stellar')");
    expect(cb.match(/getGoogleAuthUrl\(state/g)).toHaveLength(1);
  });
});
