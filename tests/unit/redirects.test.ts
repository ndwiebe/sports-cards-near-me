import { describe, expect, it } from 'vitest';
import redirectMap from '../../src/data/redirects.json';
import storesJson from '../../src/data/stores.json';
import showsJson from '../../src/data/shows.json';
import resellersJson from '../../src/data/resellers.json';
import type { ProvinceCode, Store } from '../../src/lib/types';
import { PROVINCES } from '../../src/lib/types';
import type { ShowRecord } from '../../src/lib/shows';
import { groupShowsIntoSeries, provinceShowsPath } from '../../src/lib/shows';

const stores = storesJson as Store[];
const shows = showsJson as ShowRecord[];
const liveStoreSlugs = new Set(stores.map((s) => s.slug));
const liveShowSlugs = new Set(shows.map((s) => s.slug));
// /resellers/<slug>/ -- a shop that became a reseller redirects to its own reseller page.
const liveResellerSlugs = new Set((resellersJson as { slug: string }[]).map((r) => r.slug));
// /shows/series/<slug>/ is a second show-related route (Q4 Phase 2a, added
// 2026-09-23) with its own slug space, generated the same way the live show
// pages are -- guarded here so a future series redirect can't shadow one, the
// same failure mode that made the /shows/ branch below necessary in the first
// place.
const liveSeriesSlugs = new Set(groupShowsIntoSeries(shows).map((s) => s.slug));
// /shows/<province>/ — the evergreen province calendars (2026-10-15), one per
// province with any show on record, generated the same way the route does.
const liveProvinceHubPaths = new Set(
  [...new Set(shows.map((s) => s.province as ProvinceCode))]
    .filter((code) => PROVINCES[code] !== undefined)
    .map((code) => provinceShowsPath(PROVINCES[code].slug)),
);
const liveCityPaths = new Set(stores.map((s) => {
  const provinceSlugs: Record<string, string> = {
    AB: 'alberta', BC: 'british-columbia', MB: 'manitoba', NB: 'new-brunswick',
    NL: 'newfoundland-and-labrador', NS: 'nova-scotia', NT: 'northwest-territories',
    ON: 'ontario', PE: 'prince-edward-island', QC: 'quebec', SK: 'saskatchewan',
  };
  return `/${provinceSlugs[s.province]}/${s.citySlug}/`;
}));

const entries = Object.entries(redirectMap).filter(([from]) => !from.startsWith('_'));

describe('redirect map', () => {
  it('has entries (the slug trap has already fired once in production)', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  // 2026-08-27: this check used to look only at /store/ paths. A Plan-14 redirect keyed
  // on a show's CURRENT slug while the sheet hadn't been re-baked yet — Astro's redirects
  // config wins over the generated page, so the build silently swapped a live show page
  // (one of them that weekend) for a redirect stub. Caught by an Opus review before push,
  // not by this test, because /shows/ paths weren't covered. Extending rather than routing
  // around it, per that review.
  it('never shadows a live page — a redirect from a URL that exists would hide a real shop or show', () => {
    for (const [from] of entries) {
      const storeSlug = from.match(/^\/store\/(.+)\/$/)?.[1];
      if (storeSlug !== undefined) {
        expect(liveStoreSlugs.has(storeSlug), `${from} is a LIVE store page and must not be redirected`).toBe(false);
      }
      const showSlug = from.match(/^\/shows\/(.+)\/$/)?.[1];
      if (showSlug !== undefined) {
        expect(liveShowSlugs.has(showSlug), `${from} is a LIVE show page and must not be redirected`).toBe(false);
      }
      const seriesSlug = from.match(/^\/shows\/series\/(.+)\/$/)?.[1];
      if (seriesSlug !== undefined) {
        expect(liveSeriesSlugs.has(seriesSlug), `${from} is a LIVE show-series page and must not be redirected`).toBe(false);
      }
      expect(liveProvinceHubPaths.has(from), `${from} is a LIVE province show calendar and must not be redirected`).toBe(false);
    }
  });

  it('every target resolves to a live store, reseller, show, or city page — a redirect into a 404 is worse than the 404', () => {
    for (const [from, to] of entries) {
      const storeSlug = (to as string).match(/^\/store\/(.+)\/$/)?.[1];
      const resellerSlug = (to as string).match(/^\/resellers\/(.+)\/$/)?.[1];
      const seriesSlug = (to as string).match(/^\/shows\/series\/(.+)\/$/)?.[1];
      const showSlug = (to as string).match(/^\/shows\/(.+)\/$/)?.[1];
      const ok = storeSlug !== undefined
        ? liveStoreSlugs.has(storeSlug)
        : resellerSlug !== undefined
          ? liveResellerSlugs.has(resellerSlug)
          : seriesSlug !== undefined
          ? liveSeriesSlugs.has(seriesSlug)
          : liveProvinceHubPaths.has(to as string)
            ? true
            : showSlug !== undefined
              ? liveShowSlugs.has(showSlug)
              : liveCityPaths.has(to as string) || to === '/';
      expect(ok, `${from} -> ${to} points at nothing that exists`).toBe(true);
    }
  });

  it('no redirect chains — every hop must land in one step', () => {
    const froms = new Set(entries.map(([from]) => from));
    for (const [from, to] of entries) {
      expect(froms.has(to as string), `${from} -> ${to} would need a second hop`).toBe(false);
    }
  });
});
