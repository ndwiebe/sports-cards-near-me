import { nearestStoresToCityWithDistance, type NearbyStore } from './nearby';
import type { ResellerRecord } from './resellers';
import type { ProvinceCode, Store } from './types';

/**
 * Metro areas: which surrounding towns count as part of a big city.
 *
 * Why this exists: /alberta/edmonton/ listed only shops whose address says
 * "Edmonton", so The Hobby Spot (Leduc) and the shops in Sherwood Park,
 * St. Albert and Spruce Grove never appeared on a page a shopper in Edmonton
 * would reasonably expect them on. Nathan's call (2026-12-03): shops in the
 * surrounding towns count as part of the metro.
 *
 * A defined list, not a distance radius. A radius would pull in the wrong
 * towns (Red Deer is not "Calgary") and would silently change as shops are
 * added; a list changes only when someone edits it. Membership follows
 * Statistics Canada's census metropolitan area (CMA) for each city, limited to
 * towns that have a shop in src/data/stores.json. A town whose CMA membership
 * is doubtful is LEFT OUT, never guessed in -- see the "left out" notes below.
 *
 * Towns are keyed by (province, citySlug) because citySlug alone is not unique
 * across provinces (see cityCentres in ./nearby). Variant spellings in the
 * data ("Balzac" and "Balzac (Rocky View County)") have different citySlugs,
 * so each variant is listed on its own.
 *
 * Left out on purpose (not in the CMA):
 * - Calgary: Okotoks (in the wider Calgary Metropolitan Region, not the CMA).
 * - Toronto: Whitby, Port Perry and Oshawa belong to the separate Oshawa CMA;
 *   Burlington belongs to Hamilton's.
 *
 * Checked 2026-12-03 against the CMA municipality tables on Wikipedia (which
 * cite Statistics Canada's 2021 census) and added: Gibbons (Edmonton),
 * Orangeville and Alliston / New Tecumseth (Toronto), Carleton Place (Ottawa),
 * Saint-Jean-sur-Richelieu (Montreal).
 */
export interface MetroTown {
  province: ProvinceCode;
  citySlug: string;
}

export interface MetroDefinition {
  province: ProvinceCode;
  citySlug: string;
  towns: MetroTown[];
}

const ab = (citySlug: string): MetroTown => ({ province: 'AB', citySlug });
const bc = (citySlug: string): MetroTown => ({ province: 'BC', citySlug });
const on = (citySlug: string): MetroTown => ({ province: 'ON', citySlug });
const qc = (citySlug: string): MetroTown => ({ province: 'QC', citySlug });

export const METROS: MetroDefinition[] = [
  {
    province: 'ON',
    citySlug: 'toronto',
    towns: [
      // Etobicoke is a district of the City of Toronto that the data files as its own city.
      'etobicoke', 'mississauga', 'brampton', 'markham', 'vaughan', 'richmond-hill', 'oakville',
      'milton', 'ajax', 'aurora', 'newmarket', 'bolton', 'orangeville', 'alliston-new-tecumseth',
    ].map(on),
  },
  {
    province: 'BC',
    citySlug: 'vancouver',
    towns: [
      'burnaby', 'richmond', 'surrey', 'coquitlam', 'port-coquitlam', 'new-westminster',
      'north-vancouver', 'delta-ladner', 'langley', 'aldergrove', 'maple-ridge',
    ].map(bc),
  },
  {
    province: 'AB',
    citySlug: 'calgary',
    towns: ['airdrie', 'balzac', 'balzac-rocky-view-county', 'chestermere', 'cochrane'].map(ab),
  },
  {
    province: 'AB',
    citySlug: 'edmonton',
    towns: ['sherwood-park', 'st-albert', 'spruce-grove', 'leduc', 'fort-saskatchewan', 'gibbons'].map(ab),
  },
  {
    province: 'ON',
    citySlug: 'ottawa',
    // The Ottawa-Gatineau CMA spans the river; the only Quebec-side town with shops is Gatineau.
    towns: [qc('gatineau'), on('carleton-place')],
  },
  {
    province: 'QC',
    citySlug: 'montreal',
    towns: [
      // Boroughs of the City of Montreal that the data files as their own cities.
      'anjou-montreal', 'lachine-montreal', 'saint-laurent-montreal', 'verdun-montreal',
      'laval', 'longueuil', 'saint-hubert-longueuil', 'brossard', 'boucherville', 'pointe-claire',
      'dollard-des-ormeaux', 'kahnawake', 'chateauguay', 'candiac', 'saint-bruno-de-montarville',
      'sainte-julie', 'sainte-catherine', 'beloeil', 'mcmasterville', 'saint-amable', 'blainville',
      'terrebonne', 'mascouche', 'repentigny', 'l-assomption', 'mirabel', 'saint-eustache',
      'sainte-therese', 'saint-jerome', 'vaudreuil-dorion', 'saint-jean-sur-richelieu',
    ].map(qc),
  },
];

/** No member town is this far from its metro city. A member-town shop measured
 * beyond it has wrong coordinates in the sheet (a Brampton shop sat 1,018 km
 * from Toronto on 2026-12-03), so it is left out instead of printing a false distance. */
const MAX_PLAUSIBLE_KM = 100;

/** Shops in a metro's surrounding towns, nearest first, each with its straight-line
 * distance in km from the metro city. Empty for any city that is not a metro.
 *
 * Distance and ordering come from nearestStoresToCityWithDistance rather than a
 * second copy of the maths. That function drops the origin city's own shops, so a
 * shop can never appear both in the city's list and in this one. */
export function metroAreaStores(
  all: Store[],
  province: ProvinceCode,
  citySlug: string,
): NearbyStore[] {
  const metro = METROS.find((m) => m.province === province && m.citySlug === citySlug);
  if (metro === undefined) return [];
  const members = new Set(metro.towns.map((t) => `${t.province}::${t.citySlug}`));
  return nearestStoresToCityWithDistance(all, province, citySlug, {
    limit: Number.POSITIVE_INFINITY,
    maxKm: MAX_PLAUSIBLE_KM,
  }).filter(({ store }) => members.has(`${store.province}::${store.citySlug}`));
}

/** Verified resellers based in a metro's surrounding towns, by name. Uses the same member
 * list as metroAreaStores, so a reseller in Sherwood Park shows on the Edmonton page. Empty
 * for any city that is not a metro. Resellers in the metro city itself are excluded: the page
 * already lists those on their own. */
export function metroAreaResellers(
  all: ResellerRecord[],
  province: ProvinceCode,
  citySlug: string,
): ResellerRecord[] {
  const metro = METROS.find((m) => m.province === province && m.citySlug === citySlug);
  if (metro === undefined) return [];
  const members = new Set(metro.towns.map((t) => `${t.province}::${t.citySlug}`));
  return all
    .filter((r) => members.has(`${r.province}::${r.citySlug}`))
    .sort((a, b) => a.name.localeCompare(b.name));
}
