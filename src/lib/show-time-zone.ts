import type { ProvinceCode } from './types';

type Venue = { province: ProvinceCode; citySlug: string };
export const NATIONAL_CALENDAR_ZONE = 'America/Toronto';

const singleZone = new Map<string, string>([
  ['AB', 'America/Edmonton'], ['MB', 'America/Winnipeg'], ['NB', 'America/Moncton'],
  ['NS', 'America/Halifax'], ['PE', 'America/Halifax'], ['YT', 'America/Whitehorse'],
]);
const cityGroups: [string, string, string][] = [
  ['BC', 'America/Vancouver', 'abbotsford burnaby chilliwack coquitlam delta kamloops kelowna langley nanaimo new-westminster north-vancouver penticton port-coquitlam port-moody prince-george richmond sidney surrey vancouver vernon victoria west-kelowna west-vancouver'],
  ['BC', 'America/Dawson_Creek', 'dawson-creek fort-st-john'],
  ['BC', 'America/Creston', 'creston'],
  // Golden and East Kootenay align with Alberta; Kenora aligns with Manitoba.
  ['BC', 'America/Edmonton', 'golden cranbrook fernie invermere kimberley sparwood'],
  ['ON', 'America/Winnipeg', 'kenora'],
  ['ON', 'America/Toronto', 'ajax ancaster barrie brampton burlington caledonia cambridge copetown dorchester dundas etobicoke georgetown guelph hamilton hanover kingston kitchener london markham mississauga niagara-falls north-york oakville oshawa ottawa pelham peterborough pickering point-edward sarnia scarborough st-catharines st-catherine-s stratford thorndale thunder-bay toronto vaughan waterloo whitby windsor woodbridge woodstock'],
  ['QC', 'America/Toronto', 'gatineau laval longueuil montreal quebec-city saint-hyacinthe sherbrooke trois-rivieres'],
  ['SK', 'America/Regina', 'moose-jaw prince-albert regina saskatoon'],
  ['SK', 'America/Edmonton', 'lloydminster'],
  ['NT', 'America/Edmonton', 'yellowknife hay-river fort-smith'],
  ['NT', 'America/Inuvik', 'inuvik'],
  ['NL', 'America/St_Johns', 'st-johns mount-pearl corner-brook'],
  ['NU', 'America/Iqaluit', 'iqaluit'],
];
const cityZones = new Map(cityGroups.flatMap(([province, zone, cities]) =>
  cities.split(' ').map((city): [string, string] => [province + '/' + city, zone])));

// For provinces spanning multiple zones, never guess an offset from province alone.
export function venueZone(venue: Venue): string | undefined {
  return cityZones.get(venue.province + '/' + venue.citySlug) ?? singleZone.get(venue.province);
}

// The production Node image can lag tzdb updates. Pin the enacted offsets only
// from the instant an old runtime would have fallen back; preserve historical rules.
const permanent = new Map<string, [number, string]>([
  ['America/Vancouver', [Date.parse('2026-11-01T09:00:00Z'), 'Etc/GMT+7']],
  ['America/Edmonton', [Date.parse('2026-11-01T08:00:00Z'), 'Etc/GMT+6']],
  ['America/Inuvik', [Date.parse('2026-11-01T08:00:00Z'), 'Etc/GMT+6']],
  ['America/Winnipeg', [Date.parse('2026-11-01T07:00:00Z'), 'Etc/GMT+5']],
]);

function zoneAt(zone: string, at: Date): string {
  const rule = permanent.get(zone);
  return rule && at.getTime() >= rule[0] ? rule[1] : zone;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function parts(at: Date, zone: string): Intl.DateTimeFormatPart[] {
  const actual = zoneAt(zone, at);
  let formatter = formatters.get(actual);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: actual, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset',
    });
    formatters.set(actual, formatter);
  }
  return formatter.formatToParts(at);
}

function civil(fields: Intl.DateTimeFormatPart[]): string {
  const get = (name: string) => fields.find((p) => p.type === name)?.value;
  return get('year') + '-' + get('month') + '-' + get('day') + 'T' + get('hour') + ':' + get('minute');
}

export function dateAtVenue(at: Date, zone: string): string {
  return civil(parts(at, zone)).slice(0, 10);
}

export function venueTimestamp(day: string, time: string, zone: string | undefined): string {
  const local = day + 'T' + time;
  if (!zone) return local;
  const guess = Date.parse(local + 'Z');
  if (!Number.isFinite(guess)) return local;
  const offsets = new Set([-24, 0, 24].map((h) => {
    const value = parts(new Date(guess + h * 3_600_000), zone)
      .find((p) => p.type === 'timeZoneName')?.value;
    return value === 'GMT' ? '+00:00' : value?.replace(/^GMT/, '');
  }));
  const matches = [...offsets].filter((offset): offset is string =>
    !!offset && /^[+-]\d{2}:\d{2}$/.test(offset) &&
    civil(parts(new Date(local + offset), zone)) === local);
  // A skipped or repeated wall time is not reliably convertible without more data.
  return matches.length === 1 ? local + matches[0] : local;
}
