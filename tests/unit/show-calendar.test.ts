import { describe, expect, it } from 'vitest';
import showsJson from '../../src/data/shows.json';
import type { ShowRecord } from '../../src/lib/shows';
import {
  calendarLinks,
  calendarLocation,
  calendarShows,
  provinceCalendarPath,
  showCalendar,
} from '../../src/lib/show-calendar';

const buildDate = new Date('2026-12-21T09:00:00Z');
const options = { name: 'Card Shows in Ontario', origin: 'https://sportscardsnearme.ca', buildDate };
const base: ShowRecord = {
  slug: 'example-show-ottawa-2027-01-10',
  name: 'Example Show',
  city: 'Ottawa',
  citySlug: 'ottawa',
  province: 'ON',
  venue: 'Curling Rink',
  address: '1701 Woodroffe Ave, Ottawa, ON K2G 1W2',
  startDate: '2027-01-10',
  hours: '10am-3pm',
};

/** Undoes line folding, the way a calendar app does before reading a feed. */
const unfold = (ics: string): string[] => ics.replace(/\r\n /g, '').split('\r\n');
const lines = (over: Partial<ShowRecord> = {}): string[] => unfold(showCalendar([{ ...base, ...over }], options));

describe('show calendar times', () => {
  it('writes a single-day show as the UTC instant of its local hours', () => {
    expect(lines()).toEqual(expect.arrayContaining(['DTSTART:20270110T150000Z', 'DTEND:20270110T200000Z']));
    // Daylight time in Ontario, and Alberta's permanent UTC-6 in January.
    expect(lines({ startDate: '2027-07-10' })).toContain('DTSTART:20270710T140000Z');
    expect(lines({ province: 'AB', city: 'Calgary', citySlug: 'calgary' })).toContain('DTSTART:20270110T160000Z');
  });

  it('makes a multi-day show one all-day event ending the day after its last day', () => {
    const out = lines({ endDate: '2027-01-11' });
    expect(out).toEqual(expect.arrayContaining(['DTSTART;VALUE=DATE:20270110', 'DTEND;VALUE=DATE:20270112']));
    expect(out.join('\n')).toContain('Hours: 10am-3pm');
  });

  it.each([
    ['hours are missing', { hours: undefined }],
    ['hours do not parse', { hours: 'Fri 4-8pm, Sat 10-5' }],
    ['the time zone is unknown', { province: 'BC', city: 'Nowhere', citySlug: 'nowhere' }],
    ['the wall time is skipped by a clock change', { startDate: '2027-03-14', hours: '2:30 AM - 4:00 AM' }],
  ] as const)('falls back to all-day when %s', (_why, over) => {
    const out = lines(over);
    expect(out.some((l) => l.startsWith('DTSTART;VALUE=DATE:'))).toBe(true);
    expect(out.some((l) => l.startsWith('DTSTART:'))).toBe(false);
  });

  it('crosses a month and year end', () => {
    expect(lines({ startDate: '2026-12-31', hours: undefined })).toContain('DTEND;VALUE=DATE:20270101');
  });
});

describe('show calendar contents', () => {
  it('names the city once and keeps the address whole', () => {
    expect(lines()).toContain('SUMMARY:Example Show (Ottawa)');
    expect(lines({ name: 'Ottawa Card Show' })).toContain('SUMMARY:Ottawa Card Show');
    expect(calendarLocation(base)).toBe('Curling Rink, 1701 Woodroffe Ave, Ottawa, ON K2G 1W2, Canada');
    expect(calendarLocation({ ...base, address: '2066 dorchester rd', city: 'Dorchester' }))
      .toBe('Curling Rink, 2066 dorchester rd, Dorchester, ON, Canada');
    expect(calendarLocation({ ...base, address: undefined })).toBe('Curling Rink, Ottawa, ON, Canada');
  });

  it('escapes text and folds every line to 75 bytes without splitting a character', () => {
    const name = 'Salon; cartes, jouets \\ collectionnés — édition spéciale été 🏒🏒🏒 à Montréal';
    const ics = showCalendar([{ ...base, name }], options);
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(ics).not.toContain('\uFFFD');
    expect(unfold(ics)).toContain(
      'SUMMARY:Salon\\; cartes\\, jouets \\\\ collectionnés — édition spéciale été 🏒🏒🏒 à Montréal (Ottawa)',
    );
  });

  it('leaves out held shows and shows finished over a year ago, and keeps recent past ones', () => {
    const held = { ...base, slug: 'uxbridge-sports-card-show-stouffville-2026-10-03', startDate: '2026-10-03' };
    const recent = { ...base, slug: 'recent', startDate: '2026-08-01' };
    const old = { ...base, slug: 'old', startDate: '2025-12-01' };
    expect(calendarShows([base, held, old, recent], buildDate).map((s) => s.slug)).toEqual(['recent', base.slug]);
  });

  it('is still a complete calendar with no shows', () => {
    const out = unfold(showCalendar([], options));
    expect(out[0]).toBe('BEGIN:VCALENDAR');
    expect(out.slice(-2)).toEqual(['END:VCALENDAR', '']);
  });
});

describe('subscribe links', () => {
  it('hands Google and the device a webcal address', () => {
    const links = calendarLinks(`https://sportscardsnearme.ca${provinceCalendarPath('ontario')}`);
    expect(links.webcal).toBe('webcal://sportscardsnearme.ca/shows/ontario/calendar.ics');
    expect(new URL(links.google).searchParams.get('cid')).toBe(links.webcal);
  });
});

describe('the baked calendar', () => {
  const shows = showsJson as ShowRecord[];
  const events = unfold(showCalendar(shows, { ...options, buildDate: new Date() })).join('\n').split('BEGIN:VEVENT').slice(1);

  it('has one event with a unique id for every show it should carry', () => {
    const uids = events.map((e) => /^UID:(.+)$/m.exec(e)?.[1]);
    expect(uids).toEqual(calendarShows(shows, new Date()).map((s) => `${s.slug}@sportscardsnearme.ca`));
    expect(new Set(uids).size).toBe(uids.length);
  });

  it('ends every event after it starts', () => {
    for (const e of events) {
      const start = /^DTSTART[^:]*:(\S+)$/m.exec(e)?.[1] ?? '';
      const end = /^DTEND[^:]*:(\S+)$/m.exec(e)?.[1] ?? '';
      expect(start).not.toBe('');
      expect(end > start, e).toBe(true);
    }
  });
});
