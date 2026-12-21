// One subscribable calendar per province show page. The paths mirror index.astro
// in this folder: every page there links to a feed here, including a province
// with nothing upcoming, so a subscriber gets the next show when it is added.
import type { APIRoute, GetStaticPaths } from 'astro';
import showsJson from '../../../data/shows.json';
import type { ShowRecord } from '../../../lib/shows';
import { showsInProvince } from '../../../lib/shows';
import { provinceCalendarName, showCalendarResponse } from '../../../lib/show-calendar';
import { PROVINCES } from '../../../lib/types';
import type { ProvinceCode } from '../../../lib/types';

export const getStaticPaths = (() => {
  const codes = new Set((showsJson as ShowRecord[]).map((s) => s.province));
  return [...codes]
    .filter((code) => PROVINCES[code] !== undefined)
    .map((code) => ({ params: { provinceHub: PROVINCES[code].slug }, props: { code } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props, site }) => {
  const { code } = props as { code: ProvinceCode };
  return showCalendarResponse(showsInProvince(showsJson as ShowRecord[], code), {
    name: provinceCalendarName(code),
    origin: (site ?? new URL('https://sportscardsnearme.ca')).origin,
    buildDate: new Date(),
  });
};
