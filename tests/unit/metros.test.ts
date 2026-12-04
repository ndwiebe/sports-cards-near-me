import { describe, expect, it } from 'vitest';
import storesJson from '../../src/data/stores.json';
import { METROS, metroAreaResellers, metroAreaStores } from '../../src/lib/metros';
import type { ResellerRecord } from '../../src/lib/resellers';
import type { Store } from '../../src/lib/types';

const stores = storesJson as Store[];

describe('metroAreaStores', () => {
  it('Edmonton includes the Leduc Hobby Spot and the Sherwood Park, St. Albert and Spruce Grove shops', () => {
    const area = metroAreaStores(stores, 'AB', 'edmonton');
    const towns = new Set(area.map((a) => a.store.citySlug));
    expect(area.some((a) => a.store.citySlug === 'leduc' && /hobby spot/i.test(a.store.name))).toBe(true);
    expect(towns.has('sherwood-park')).toBe(true);
    expect(towns.has('st-albert')).toBe(true);
    expect(towns.has('spruce-grove')).toBe(true);
  });

  it('Calgary includes both spellings of Balzac and Airdrie', () => {
    const towns = new Set(metroAreaStores(stores, 'AB', 'calgary').map((a) => a.store.citySlug));
    expect(towns.has('balzac')).toBe(true);
    expect(towns.has('balzac-rocky-view-county')).toBe(true);
    expect(towns.has('airdrie')).toBe(true);
  });

  it('returns nothing for a city that is not one of the six metros', () => {
    expect(metroAreaStores(stores, 'AB', 'red-deer')).toEqual([]);
    expect(metroAreaStores(stores, 'AB', 'leduc')).toEqual([]);
  });

  it('never repeats a shop that is already in the city\'s own list', () => {
    for (const m of METROS) {
      const own = new Set(
        stores.filter((s) => s.province === m.province && s.citySlug === m.citySlug).map((s) => s.slug),
      );
      const area = metroAreaStores(stores, m.province, m.citySlug);
      expect(area.filter((a) => own.has(a.store.slug))).toEqual([]);
      expect(new Set(area.map((a) => a.store.slug)).size).toBe(area.length);
    }
  });

  it('lists nearest first, with a distance for every shop', () => {
    const area = metroAreaStores(stores, 'AB', 'edmonton');
    const kms = area.map((a) => a.km);
    expect(kms).toEqual([...kms].sort((a, b) => a - b));
    expect(kms.every((k) => Number.isFinite(k) && k > 0)).toBe(true);
  });

  it('every configured town has at least one shop in the data', () => {
    for (const m of METROS) {
      for (const t of m.towns) {
        const n = stores.filter((s) => s.province === t.province && s.citySlug === t.citySlug).length;
        expect(n, `${t.province}/${t.citySlug} under ${m.citySlug}`).toBeGreaterThan(0);
      }
    }
  });

  it('Ottawa picks up the Gatineau shops across the river and Carleton Place', () => {
    const area = metroAreaStores(stores, 'ON', 'ottawa');
    const towns = new Set(area.map((a) => `${a.store.province}::${a.store.citySlug}`));
    expect(towns).toEqual(new Set(['QC::gatineau', 'ON::carleton-place']));
  });

  it('never prints an implausible distance (bad coordinates are left out)', () => {
    for (const m of METROS) {
      for (const a of metroAreaStores(stores, m.province, m.citySlug)) expect(a.km).toBeLessThanOrEqual(100);
    }
  });

  it('Edmonton includes Gibbons and Calgary leaves Okotoks out', () => {
    expect(metroAreaStores(stores, 'AB', 'edmonton').some((a) => a.store.citySlug === 'gibbons')).toBe(true);
    expect(metroAreaStores(stores, 'AB', 'calgary').some((a) => a.store.citySlug === 'okotoks')).toBe(false);
  });
});

const reseller = (name: string, city: string, province: ResellerRecord['province']): ResellerRecord => ({
  slug: `${name}-${city}`.toLowerCase().replace(/\s+/g, '-'),
  name,
  city,
  citySlug: city.toLowerCase().replace(/\s+/g, '-'),
  province,
  specialties: [],
});

describe('metroAreaResellers', () => {
  const all = [
    reseller('Zed Cards', 'Sherwood Park', 'AB'),
    reseller('Home Cards', 'Edmonton', 'AB'),
    reseller('Far Cards', 'Red Deer', 'AB'),
    reseller('Wrong Province', 'Sherwood Park', 'ON'),
  ];

  it('returns resellers in the metro\'s member towns, by name, leaving out the city itself', () => {
    expect(metroAreaResellers(all, 'AB', 'edmonton').map((r) => r.name)).toEqual(['Zed Cards']);
  });

  it('matches member towns by citySlug and province together', () => {
    const withStAlbert = [reseller('Alpha Cards', 'St Albert', 'AB'), ...all]; // slugifies to st-albert
    expect(metroAreaResellers(withStAlbert, 'AB', 'edmonton').map((r) => r.name)).toEqual(['Alpha Cards', 'Zed Cards']);
    expect(metroAreaResellers(all, 'ON', 'toronto')).toEqual([]);
  });

  it('returns nothing for a city that is not a metro, including a member town', () => {
    expect(metroAreaResellers(all, 'AB', 'red-deer')).toEqual([]);
    expect(metroAreaResellers(all, 'AB', 'sherwood-park')).toEqual([]);
  });
});
