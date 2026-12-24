-- metric_period_sums: Google's daily figures added up over many periods in one
-- question, for the console's month by month history (lib/console-figures.ts).
-- Before this the server fetched every single day from the database only to add
-- them up: over a thousand reads, and some 30 MB, with 98 shops connected.
--
-- In:  [[profile id, first day, last day], ...]
-- Out: [[days held in full, views, calls, directions, website clicks], ...], in the same order.
--
-- A day is "held in full" only when all seven figures are there for it. That is
-- lib/shop-figures.ts daysHeld, and the seven names are its list; the two are
-- checked against each other by scripts/scale-check/history-sql.pg.ts.
--
-- ADDITIVE ONLY: one new function. It reads and never writes, nothing is stored, and
-- only server code (the service role) may call it.
create or replace function public.metric_period_sums(p_periods jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(s.days, s.views, s.calls, s.directions, s.website) order by x.n), '[]'::jsonb)
  from jsonb_array_elements(p_periods) with ordinality as x(ask, n)
  cross join lateral (
    select count(*) filter (where d.figures = 7) as days,
           coalesce(sum(d.views), 0) as views, coalesce(sum(d.calls), 0) as calls,
           coalesce(sum(d.directions), 0) as directions, coalesce(sum(d.website), 0) as website
    from (
      select m.date, count(*) as figures,
             sum(m.value) filter (where m.metric like 'BUSINESS\_IMPRESSIONS\_%') as views,
             sum(m.value) filter (where m.metric = 'CALL_CLICKS') as calls,
             sum(m.value) filter (where m.metric = 'BUSINESS_DIRECTION_REQUESTS') as directions,
             sum(m.value) filter (where m.metric = 'WEBSITE_CLICKS') as website
      from public.daily_metrics m
      where m.profile_id = (x.ask->>0)::uuid and m.date between (x.ask->>1)::date and (x.ask->>2)::date
        and m.metric in ('BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH', 'BUSINESS_IMPRESSIONS_DESKTOP_MAPS',
                         'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'CALL_CLICKS', 'BUSINESS_DIRECTION_REQUESTS', 'WEBSITE_CLICKS')
      group by m.date
    ) d
  ) s;
$$;
revoke all on function public.metric_period_sums(jsonb) from public, anon, authenticated;
grant execute on function public.metric_period_sums(jsonb) to service_role;
