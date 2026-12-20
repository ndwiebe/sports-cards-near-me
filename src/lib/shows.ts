import type { GvizCell, GvizRow } from './sheet';
import type { ProvinceCode } from './types';
import { PROVINCES } from './types';
import { sanitizeText, slugify } from './transform';
import { httpUrl } from './stores-build';
import { dateAtVenue, NATIONAL_CALENDAR_ZONE, venueTimestamp, venueZone } from './show-time-zone';

export interface ShowRecord {
  slug: string;
  name: string;
  city: string;
  citySlug: string;
  province: ProvinceCode;
  venue?: string | undefined;
  address?: string | undefined;
  startDate: string;
  endDate?: string | undefined;
  hours?: string | undefined;
  admission?: string | undefined;
  website?: string | undefined;
  sourceUrl?: string | undefined;
  recurring?: string | undefined;
  /**
   * Where a dealer books a table, as a URL.
   *
   * A promoter's actual problem is filling tables, and until this existed the
   * site told collectors a show was happening while giving a dealer no way in.
   *
   * Deliberately a URL and not free text: promoter contact details reach us as
   * personal mobile numbers and personal email addresses (see the private
   * contacts note in the vault), and appearing on a hobby database is not
   * consent to be republished. `httpUrl` rejects anything that isn't a link, so
   * a pasted phone number cannot reach a public page through this field.
   */
  tableBooking?: string | undefined;
  /** Public promoter or organisation NAME — never a person's contact details. */
  organizer?: string | undefined;
}

// Editorial hold survives the sheet bake. Remove only after the schedule is verified.
// An attendee reported no apparent event on arrival; cancellation and a replacement
// date are unconfirmed. On October 3 at 20:16 UTC, TCDB 32430 marked its
// listing removed or cancelled; that does not confirm what happened at the venue.
export function showScheduleWarning(show: ShowRecord): string | undefined {
  if (show.slug === 'stampede-city-card-show-calgary-2026-11-22') {
    return 'November 22 is unconfirmed. The organizer advertises December 5–6.';
  }
  return show.slug === 'uxbridge-sports-card-show-stouffville-2026-10-03'
    ? 'Schedule unconfirmed — verify before travelling. An attendee reported no apparent event at Goodwood Community Centre on October 3. As of October 3, 2026 at 20:16 UTC, the TCDB source listing is marked “Show has been removed or cancelled.” The reason and actual event status remain unconfirmed; no replacement date has been confirmed.'
    : undefined;
}

/** Only verified schedules belong in recommendations; retain the dated source page. */
export function isRecommendedShow(show: ShowRecord, buildDate: Date): boolean {
  return showScheduleWarning(show) === undefined && isUpcoming(show, buildDate);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GVIZ_DATE_RE = /^Date\((\d{4}),(\d{1,2}),(\d{1,2})/;

// Start/End Date sheet cells are native Sheets date cells: gviz reports `v`
// as a locale-independent "Date(y,m0,d)" constructor string (month
// 0-indexed) — the ground truth — while `f` is the sheet's locale-formatted
// display text (e.g. "7/10/2026" vs "10/7/2026" depending on locale), which
// is NOT guaranteed to be ISO. Parse `v`'s Date(...) constructor first, as
// the primary path; fall back to ISO text on `f` then `v` for cells that
// are plain text instead of native Sheets dates.
export const isoDate = (cell: GvizCell | null | undefined): string | undefined => {
  const raw = sanitizeText(cell?.v);
  const match = raw?.match(GVIZ_DATE_RE);
  const year = match?.[1];
  const month = match?.[2];
  const day = match?.[3];
  if (year !== undefined && month !== undefined && day !== undefined) {
    const mm = String(Number(month) + 1).padStart(2, '0');
    const dd = day.padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  }
  const formatted = sanitizeText(cell?.f);
  if (formatted !== undefined && ISO_DATE_RE.test(formatted)) return formatted;
  return raw !== undefined && ISO_DATE_RE.test(raw) ? raw : undefined;
};

const provinceCode = (raw: unknown): ProvinceCode | null => {
  const text = sanitizeText(raw);
  if (text === undefined) return null;
  const code = text.toUpperCase();
  return code in PROVINCES ? (code as ProvinceCode) : null;
};

// Parses an ISO `YYYY-MM-DD` string as a local calendar date rather than
// UTC midnight. `new Date('2026-07-10')` is parsed as UTC and can render as
// the previous day in negative-offset timezones (e.g. all of Canada) — so
// every date shown to visitors goes through this instead.
export function parseLocalDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

// "Upcoming" is a build-time snapshot: it compares each show's last day
// (endDate, or startDate for single-day shows) to the venue-local date when the static site
// was generated, not the visitor's request time. A multi-day show stays
// upcoming through its last day rather than dropping out the morning after
// it starts. That's acceptable here because the site rebuilds daily
// (scheduled GitHub Actions run + pushes to `main`), so the
// upcoming/past boundary is never more than a day stale — a page can't
// recompute this itself since there's no server, only pre-rendered HTML.
export function isUpcoming(show: ShowRecord, buildDate: Date): boolean {
  return (show.endDate ?? show.startDate) >= dateAtVenue(buildDate, venueZone(show) ?? NATIONAL_CALENDAR_ZONE);
}

export interface ShowMonthGroup {
  label: string;
  shows: ShowRecord[];
}

export function groupShowsByMonth(shows: ShowRecord[]): ShowMonthGroup[] {
  const monthFormat = new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' });
  const groups: ShowMonthGroup[] = [];
  const index = new Map<string, ShowMonthGroup>();
  for (const show of shows) {
    const date = parseLocalDate(show.startDate);
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    let group = index.get(key);
    if (!group) {
      group = { label: monthFormat.format(date), shows: [] };
      index.set(key, group);
      groups.push(group);
    }
    group.shows.push(show);
  }
  return groups;
}

export interface ShowSeries {
  slug: string;
  name: string;
  city: string;
  citySlug: string;
  province: ProvinceCode;
  /** Every show in the series, chronological ascending. Always 2+. */
  shows: ShowRecord[];
}

/**
 * Groups shows into recurring series using ONLY fields the sheet already carries
 * (name + province + city) — no new sheet column. `recurring` (monthly/annual/...)
 * is cadence metadata, not identity: two different sub-series at the same venue
 * ("Card & Comic Show" vs "Pokemon Show") can share the same recurring value, so
 * grouping on it alone would merge them. Checked against the live dataset
 * 2026-09-23: 42 of 95 unique (name, city) combinations have 2+ dates.
 */
export function seriesKey(show: ShowRecord): string {
  // Keyed on the slugified name, the same form the series URL is built from.
  // Lowercasing alone let "The Woodstock Toy & Collectibles Expo" and "...Expo!"
  // become two series with one slug (2026-12-20): the pinned uniqueness test
  // went red and blocked that day's deploy. Names that only differ in
  // punctuation are the same show to a reader, so they are one series here.
  return `${slugify(show.name)}|${show.province}|${show.citySlug}`;
}

export function groupShowsIntoSeries(shows: ShowRecord[]): ShowSeries[] {
  const groups = new Map<string, ShowRecord[]>();
  for (const show of shows) {
    const key = seriesKey(show);
    const list = groups.get(key);
    if (list) list.push(show);
    else groups.set(key, [show]);
  }
  const series: ShowSeries[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue; // a single date isn't a series worth its own page
    const sorted = [...group].sort((a, b) => parseLocalDate(a.startDate).getTime() - parseLocalDate(b.startDate).getTime());
    const first = sorted[0]!;
    series.push({
      slug: `${slugify(first.name)}-${first.citySlug}`,
      name: first.name,
      city: first.city,
      citySlug: first.citySlug,
      province: first.province,
      shows: sorted,
    });
  }
  return series;
}

/** First not-yet-passed date in a series, or undefined once every date has happened. */
export function nextInSeries(series: ShowSeries, buildDate: Date): ShowRecord | undefined {
  return series.shows.find((s) => isRecommendedShow(s, buildDate));
}

/** Every show on record in a province, chronological. */
export function showsInProvince(shows: ShowRecord[], province: ProvinceCode): ShowRecord[] {
  return shows
    .filter((s) => s.province === province)
    .sort((a, b) => parseLocalDate(a.startDate).getTime() - parseLocalDate(b.startDate).getTime());
}

/**
 * One show calendar per province, at a URL that never changes. It replaced the
 * per-year pages (/shows/ontario-2026/ + /shows/ontario-2027/) on 2026-10-15:
 * Search Console had ontario-2026 as "Crawled – currently not indexed", and
 * "ontario card shows" was being answered by the national /shows/ page instead.
 * Splitting one province's calendar across years split its signals too, and the
 * year in the URL went stale every January. The old URLs redirect here
 * (src/data/redirects.json).
 */
export function provinceShowsPath(provinceSlug: string): string {
  return `/shows/${provinceSlug}/`;
}

// A hub with one or two shows is the "intermediate page not as useful as the
// final destination" in Google's doorway-abuse policy — the show page itself
// is the destination. Below this it still renders for people (province pages
// link to it) but is noindexed and kept out of the sitemap. Mirrored as a
// literal in astro.config.mjs, which cannot import from src/lib.
export const MIN_SHOWS_TO_INDEX_PROVINCE_HUB = 3;

export interface WeekendWindow {
  start: Date;
  end: Date;
}

// The Friday-Sunday window that counts as "this weekend" relative to
// buildDate. Mon-Thu roll forward to the upcoming Friday; Fri/Sat/Sun use
// the weekend already under way, so the page never skips the weekend it's
// published during. Both ends are local-calendar midnight, inclusive.
// Use one Eastern window for the Canada-wide page so its heading and list agree.
// Single-show labels instead pass the event’s local zone.
export function weekendWindow(buildDate: Date, zone = NATIONAL_CALENDAR_ZONE): WeekendWindow {
  const today = parseLocalDate(dateAtVenue(buildDate, zone));
  const daysSinceFriday = (today.getDay() - 5 + 7) % 7;
  const fridayOffset = daysSinceFriday <= 2 ? -daysSinceFriday : 7 - daysSinceFriday;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() + fridayOffset);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 2);
  return { start, end };
}

/** True when a show's date range (startDate..endDate, or just startDate for a
 * single-day show) overlaps the given weekend window at all. */
export function isInWeekend(show: ShowRecord, window: WeekendWindow): boolean {
  const start = parseLocalDate(show.startDate).getTime();
  const end = parseLocalDate(show.endDate ?? show.startDate).getTime();
  return start <= window.end.getTime() && end >= window.start.getTime();
}

/** Shows overlapping this weekend (see weekendWindow), chronological by start date. */
export function showsThisWeekend(shows: ShowRecord[], buildDate: Date): ShowRecord[] {
  const window = weekendWindow(buildDate);
  return shows
    .filter((s) => showScheduleWarning(s) === undefined && isInWeekend(s, window))
    .sort((a, b) => parseLocalDate(a.startDate).getTime() - parseLocalDate(b.startDate).getTime());
}

/**
 * Short time-urgency label for a show's title/meta copy: "Today", "Tomorrow",
 * "This Weekend", or a short dated fallback ("Aug 22, 2026"). The 07-23 keyword
 * research found every show query carries a time modifier, so show page titles
 * lead with one instead of the show name. Returns undefined for a show that has
 * already finished — none of the urgency framings would be true then, and
 * isUpcoming is already the one place that boundary is decided.
 */
export function showTimingLabel(show: ShowRecord, buildDate: Date): string | undefined {
  if (!isRecommendedShow(show, buildDate)) return undefined;
  const zone = venueZone(show) ?? NATIONAL_CALENDAR_ZONE;
  const today = dateAtVenue(buildDate, zone);
  const daysUntilStart = (Date.parse(show.startDate) - Date.parse(today)) / 86_400_000;
  if (daysUntilStart <= 0) return 'Today';
  if (daysUntilStart === 1) return 'Tomorrow';
  if (isInWeekend(show, weekendWindow(buildDate, zone))) return 'This Weekend';
  return new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }).format(parseLocalDate(show.startDate));
}

export function rowToShow(cells: GvizRow): ShowRecord | null {
  const name = sanitizeText(cells[0]?.v);
  const city = sanitizeText(cells[1]?.v);
  const province = provinceCode(cells[2]?.v);
  const startDate = isoDate(cells[5]);
  if (name === undefined || city === undefined || province === null || startDate === undefined) return null;

  return {
    slug: slugify(`${name}-${city}-${startDate}`),
    name,
    city,
    citySlug: slugify(city),
    province,
    venue: sanitizeText(cells[3]?.v),
    address: sanitizeText(cells[4]?.v),
    startDate,
    endDate: isoDate(cells[6]),
    hours: sanitizeText(cells[7]?.v),
    admission: sanitizeText(cells[8]?.v),
    website: httpUrl(cells[9]?.v),
    sourceUrl: httpUrl(cells[10]?.v),
    recurring: sanitizeText(cells[11]?.v),
    tableBooking: httpUrl(cells[12]?.v),
    organizer: sanitizeText(cells[13]?.v),
  };
}

/* ------------------------------------------------------------------------- *
 * Event structured data
 *
 * Added 2026-08-27. Event markup already existed inline on the show page, but
 * emitted `location.address` ONLY when a street address was known — and Google
 * requires `location.address` for a physical event. 168 of 207 shows had no
 * street address, so 81% of the calendar was shipping Event markup ineligible
 * for the rich result. A city, province and country IS a valid PostalAddress;
 * withholding it bought nothing.
 *
 * Lives here rather than inline in the .astro page so it can be tested at all —
 * the same reason the store title moved into seo.ts.
 * ------------------------------------------------------------------------- */

/** `10:00 AM - 4:00 PM`, `9-3`, `10am-5pm` -> 24h start/end. */
const HOURS_RE = /^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:[-–—]|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/i;

/**
 * Start and end clock times parsed from a free-text hours string.
 *
 * Returns undefined for anything it does not fully understand — notably the
 * multi-day forms ("Fri 4-8pm, Sat 10-5, Sun 10-4"), where a single start time
 * would be a guess. A wrong time in structured data is worse than no time.
 */
export function parseShowHours(hours: string | undefined): { start: string; end: string } | undefined {
  if (hours === undefined) return undefined;
  const m = HOURS_RE.exec(hours.replace(/([ap])\.m\./gi, '$1m'));
  if (m === null) return undefined;

  const to24 = (h: string, mer: string | undefined, other: string | undefined): number | undefined => {
    let n = Number(h);
    if (n > 23 || ((mer ?? other) !== undefined && (n < 1 || n > 12))) return undefined;
    // "10-4" with no meridiem anywhere: a card show runs daytime, and an end
    // hour lower than the start means the afternoon. Only ever applied to the
    // END of a pair, never to invent an AM/PM the string did not carry.
    const mm = (mer ?? other)?.toLowerCase();
    if (mm === 'pm' && n < 12) n += 12;
    else if (mm === 'am' && n === 12) n = 0;
    return n;
  };

  const sh = to24(m[1]!, m[3], m[6]);
  let eh = to24(m[4]!, m[6], m[3]);
  const sm = Number(m[2] ?? '0');
  const em = Number(m[5] ?? '0');
  if (sh === undefined || eh === undefined || sm > 59 || em > 59) return undefined;
  if (!m[3] && !m[6] && eh < sh && eh + 12 <= 23) eh += 12; // 10-4 -> 10:00-16:00
  if (eh * 60 + em <= sh * 60 + sm) return undefined;

  const pad = (n: number): string => String(n).padStart(2, '0');
  return { start: `${pad(sh)}:${m[2] ?? '00'}`, end: `${pad(eh)}:${m[5] ?? '00'}` };
}

/** Only unambiguous general-admission prices; never turn a child/VIP price into admission. */
export function admissionPrice(admission: string | undefined): number | undefined {
  if (admission === undefined) return undefined;
  const text = admission.trim();
  if (/^free(?: general admission(?:; optional paid VIP tickets)?)?$/i.test(text)) return 0;
  const match = text.match(/^\$(\d+(?:\.\d{1,2})?)(?: at the door)?$/i);
  return match === null ? undefined : Number(match[1]);
}

/**
 * Event JSON-LD for a show page.
 *
 * Preserve wall-clock hours; add a date-specific offset only when the venue zone and time are unambiguous.
 */
export function showEventLd(show: ShowRecord, canonicalUrl: string): Record<string, unknown> {
  const t = parseShowHours(show.hours);
  const price = admissionPrice(show.admission);
  const zone = venueZone(show);
  const start = t !== undefined ? venueTimestamp(show.startDate, t.start, zone) : show.startDate;
  const endDay = show.endDate ?? show.startDate;
  const end = t !== undefined ? venueTimestamp(endDay, t.end, zone) : show.endDate;

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: show.name,
    startDate: start,
    ...(end !== undefined && { endDate: end }),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: canonicalUrl,
    description:
      `${show.name} is a sports card and collectibles show in ${show.city}, ${show.province}` +
      `${show.venue !== undefined ? ` at ${show.venue}` : ''}.`,
    location: {
      '@type': 'Place',
      name: show.venue ?? show.name,
      // Always present. Street address only when we actually hold one — the
      // absence-of-data rule applies to structured data as much as to prose.
      address: {
        '@type': 'PostalAddress',
        ...(show.address !== undefined && { streetAddress: show.address }),
        addressLocality: show.city,
        addressRegion: show.province,
        addressCountry: 'CA',
      },
    },
    ...(show.admission !== undefined && {
      offers: {
        '@type': 'Offer',
        description: show.admission,
        url: canonicalUrl,
        // Canadian directory admission amounts are CAD. Do not extract the first
        // amount from tiered/day-dependent prices, or imply tickets are in stock.
        ...(price !== undefined && { price, priceCurrency: 'CAD' }),
      },
    }),
    // Organizer is a named party Google shows in the event result. Only the
    // public promoter/business name ever lands here — the sheet column holds no
    // contact details, by design (see ShowRecord.organizer).
    ...(show.organizer !== undefined && {
      organizer: {
        '@type': 'Organization',
        name: show.organizer,
        ...(show.tableBooking !== undefined && { url: show.tableBooking }),
      },
    }),
  };
}
