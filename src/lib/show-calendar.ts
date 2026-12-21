// Subscribable show calendars (iCalendar, RFC 5545), one per province plus one
// for all of Canada. Built from the same baked shows the pages use, so a feed
// can never disagree with the page it is linked from. Hand-written rather than a
// package: the format needed here is a few lines, and none of it is dynamic.
import { parseShowHours, provinceShowsPath, showScheduleWarning, type ShowRecord } from './shows';
import { venueTimestamp, venueZone } from './show-time-zone';
import { PROVINCES } from './types';

export const NATIONAL_CALENDAR_PATH = '/shows/calendar.ics';

/** The feed for one province sits under its show page: /shows/ontario/calendar.ics */
export function provinceCalendarPath(provinceSlug: string): string {
  return `${provinceShowsPath(provinceSlug)}calendar.ics`;
}

export interface CalendarLinks {
  /** Plain address, for pasting into any other calendar app. */
  https: string;
  /** Opens the device's own calendar app (Apple Calendar, desktop Outlook) on its subscribe prompt. */
  webcal: string;
  /** Google only offers "subscribe" from a link when the feed address uses the webcal scheme. */
  google: string;
}

export function calendarLinks(httpsUrl: string): CalendarLinks {
  const webcal = httpsUrl.replace(/^https?:/, 'webcal:');
  return {
    https: httpsUrl,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
  };
}

// Past shows stay in the feed for a year. Dropping one the morning after would
// delete it from a subscriber's own calendar, including a show they went to. The
// cap stops the file growing without end.
const KEEP_PAST_DAYS = 365;

const DAY_MS = 86_400_000;
const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const compactDate = (iso: string): string => iso.replaceAll('-', '');
const compactUtc = (at: Date): string => `${at.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;

/** Escapes a TEXT value (RFC 5545 §3.3.11). */
function text(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Wraps a content line at 75 bytes (§3.1), never inside a multi-byte character. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      out.push(current);
      current = ' '; // the leading space marks a continuation and counts toward the 75
      bytes = 1;
    }
    current += char;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n');
}

/**
 * Start and end lines for one show.
 *
 * Timed only when it is a single day, the hours parse, and the venue's time zone
 * is known. Everything else is all-day, with the listed hours in the notes: a
 * wrong time in someone's calendar is worse than no time. A two-day show listed
 * as "10am-3pm" would otherwise become one 29-hour block.
 *
 * Timed shows are written as UTC instants. Naming a zone would leave the offset
 * to each subscriber's device, and older ones still move the provinces that
 * stopped changing their clocks in 2026 (see `permanent` in show-time-zone.ts).
 */
function timing(show: ShowRecord): string[] {
  const lastDay = show.endDate ?? show.startDate;
  const zone = venueZone(show);
  const hours = parseShowHours(show.hours);
  if (lastDay === show.startDate && hours !== undefined && zone !== undefined) {
    const start = venueTimestamp(show.startDate, hours.start, zone);
    const end = venueTimestamp(show.startDate, hours.end, zone);
    // venueTimestamp leaves the offset off when a wall time is skipped or repeated.
    if (/[+-]\d{2}:\d{2}$/.test(start) && /[+-]\d{2}:\d{2}$/.test(end)) {
      return [`DTSTART:${compactUtc(new Date(start))}`, `DTEND:${compactUtc(new Date(end))}`];
    }
  }
  return [
    `DTSTART;VALUE=DATE:${compactDate(show.startDate)}`,
    // An all-day DTEND is the day AFTER the last day (§3.6.1).
    `DTEND;VALUE=DATE:${compactDate(isoDay(Date.parse(lastDay) + DAY_MS))}`,
  ];
}

/** Venue, street address, city and province, without repeating a city the address already carries. */
export function calendarLocation(show: ShowRecord): string {
  const address = show.address?.trim();
  const town = `${show.city}, ${show.province}`;
  const hasTown = address !== undefined && address.toLowerCase().includes(town.toLowerCase());
  return [show.venue, address, hasTown ? undefined : town, 'Canada']
    .filter((part): part is string => part !== undefined && part !== '')
    .join(', ');
}

function event(show: ShowRecord, origin: string, stamp: string): string[] {
  const url = new URL(`/shows/${show.slug}/`, origin).href;
  const namesCity = show.name.toLowerCase().includes(show.city.toLowerCase());
  const notes = [
    show.hours !== undefined ? `Hours: ${show.hours}` : undefined,
    show.admission !== undefined ? `Admission: ${show.admission}` : undefined,
    'Plans can change. Confirm the date, hours and venue with the organizer before travelling.',
    `Details: ${url}`,
  ].filter((line): line is string => line !== undefined);
  return [
    'BEGIN:VEVENT',
    `UID:${show.slug}@sportscardsnearme.ca`,
    `DTSTAMP:${stamp}`,
    ...timing(show),
    `SUMMARY:${text(namesCity ? show.name : `${show.name} (${show.city})`)}`,
    `LOCATION:${text(calendarLocation(show))}`,
    `DESCRIPTION:${text(notes.join('\n'))}`,
    `URL:${url}`,
    // A listing is not a commitment: never mark the subscriber busy for it.
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ];
}

export interface ShowCalendarOptions {
  name: string;
  /** Site origin, e.g. https://sportscardsnearme.ca */
  origin: string;
  buildDate: Date;
}

/** Shows a feed carries: not on editorial hold, and not finished more than a year ago. */
export function calendarShows(shows: ShowRecord[], buildDate: Date): ShowRecord[] {
  const oldest = isoDay(buildDate.getTime() - KEEP_PAST_DAYS * DAY_MS);
  return shows
    .filter((s) => showScheduleWarning(s) === undefined && (s.endDate ?? s.startDate) >= oldest)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.slug.localeCompare(b.slug));
}

export function showCalendar(shows: ShowRecord[], { name, origin, buildDate }: ShowCalendarOptions): string {
  const stamp = compactUtc(buildDate);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sports Cards Near Me//Card Show Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    // NAME and REFRESH-INTERVAL are the standard forms (RFC 7986); Apple, Google
    // and Outlook still read the older X- ones. The site rebuilds once a day.
    `NAME:${text(name)}`,
    `X-WR-CALNAME:${text(name)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:P1D',
    'X-PUBLISHED-TTL:P1D',
    ...calendarShows(shows, buildDate).flatMap((s) => event(s, origin, stamp)),
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

export function showCalendarResponse(shows: ShowRecord[], options: ShowCalendarOptions): Response {
  return new Response(showCalendar(shows, options), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
  });
}

export const provinceCalendarName = (code: ShowRecord['province']): string => `Card Shows in ${PROVINCES[code].name}`;
