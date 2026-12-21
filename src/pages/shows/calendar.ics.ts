// Every tracked show in Canada as one subscribable calendar.
import type { APIRoute } from 'astro';
import showsJson from '../../data/shows.json';
import type { ShowRecord } from '../../lib/shows';
import { showCalendarResponse } from '../../lib/show-calendar';

export const GET: APIRoute = ({ site }) =>
  showCalendarResponse(showsJson as ShowRecord[], {
    name: 'Card Shows in Canada',
    origin: (site ?? new URL('https://sportscardsnearme.ca')).origin,
    buildDate: new Date(),
  });
