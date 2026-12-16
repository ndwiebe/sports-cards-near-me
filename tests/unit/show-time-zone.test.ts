import { describe, it, expect } from 'vitest';
import { dateAtVenue, venueTimestamp, venueZone } from '../../src/lib/show-time-zone';
import { isUpcoming, showTimingLabel, showsThisWeekend, showEventLd, type ShowRecord } from '../../src/lib/shows';

const show = (province: ShowRecord['province'], citySlug: string, day = '2026-12-20'): ShowRecord =>
  ({ name: 'Test', slug: 'test', city: citySlug, citySlug, province, startDate: day, hours: '10:00 AM - 4:00 PM' });

describe('Canadian event time', () => {
  it.each([
    ['AB', 'edmonton', '-06:00'], ['BC', 'burnaby', '-07:00'], ['MB', 'winnipeg', '-05:00'],
    ['NT', 'inuvik', '-06:00'], ['ON', 'ottawa', '-05:00'], ['ON', 'scarborough', '-05:00'],
    ['BC', 'golden', '-06:00'], ['BC', 'dawson-creek', '-07:00'], ['NL', 'st-johns', '-03:30'],
  ] as const)('formats %s %s using the Dec 2026 offset', (province, city, offset) => {
    const ld = showEventLd(show(province, city), 'https://example.com/test');
    expect(ld.startDate).toBe('2026-12-20T10:00' + offset);
    expect(ld.endDate).toBe('2026-12-20T16:00' + offset);
  });

  it('preserves historical offsets and ongoing seasonal changes', () => {
    expect(venueTimestamp('2026-01-20', '10:00', 'America/Edmonton')).toBe('2026-01-20T10:00-07:00');
    expect(venueTimestamp('2027-07-20', '10:00', 'America/Toronto')).toBe('2027-07-20T10:00-04:00');
    expect(showEventLd(show('ON', 'kenora', '2027-07-20'), 'https://example.com').startDate)
      .toBe('2027-07-20T10:00-05:00');
    const multiDay = { ...show('ON', 'ottawa', '2027-03-13'), endDate: '2027-03-14' };
    const ld = showEventLd(multiDay, 'https://example.com');
    expect(ld.startDate).toBe('2027-03-13T10:00-05:00');
    expect(ld.endDate).toBe('2027-03-14T16:00-04:00');
    expect(venueTimestamp('2026-11-01', '01:30', 'America/Edmonton')).toBe('2026-11-01T01:30-06:00');
  });

  it('leaves unknown, repeated, and skipped times without a guessed offset', () => {
    expect(venueZone(show('BC', 'unknown-venue'))).toBeUndefined();
    expect(showEventLd(show('BC', 'unknown-venue'), 'https://example.com/test').startDate)
      .toBe('2026-12-20T10:00');
    expect(venueTimestamp('2026-11-01', '01:30', 'America/Toronto')).toBe('2026-11-01T01:30');
    expect(venueTimestamp('2026-03-08', '02:30', 'America/Toronto')).toBe('2026-03-08T02:30');
  });

  it('keeps a show current until venue-local midnight', () => {
    const bc = show('BC', 'burnaby');
    const ab = show('AB', 'edmonton');
    const at = new Date('2026-12-21T06:30:00Z');
    expect(dateAtVenue(at, 'America/Vancouver')).toBe('2026-12-20');
    expect(isUpcoming(bc, at)).toBe(true);
    expect(showTimingLabel(bc, at)).toBe('Today');
    expect(isUpcoming(ab, at)).toBe(false);
    expect(isUpcoming(bc, new Date('2026-12-21T07:00:00Z'))).toBe(false);
  });

  it('keeps the national Sunday until midnight Eastern, then rolls to Friday', () => {
    const oldShow = show('ON', 'ottawa');
    const nextShow = show('ON', 'ottawa', '2026-12-25');
    expect(showsThisWeekend([oldShow, nextShow], new Date('2026-12-21T04:59:00Z'))).toEqual([oldShow]);
    expect(showsThisWeekend([oldShow, nextShow], new Date('2026-12-21T05:00:00Z'))).toEqual([nextShow]);
  });
});
