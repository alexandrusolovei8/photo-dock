import { geoContains } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countriesTopology from 'world-atlas/countries-50m.json';

/** Country outlines, bundled with the app: no network needed. */
const topology = countriesTopology as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
export const countries = feature(topology, topology.objects.countries);

const cache = new Map<string, string | null>();

/** Country at a position, from the bundled outlines (offline, about 10 km precision). */
export function countryAt(latitude: number, longitude: number): string | null {
  const key = `${latitude.toFixed(1)},${longitude.toFixed(1)}`;
  if (!cache.has(key)) {
    const hit = countries.features.find((country) => geoContains(country, [longitude, latitude]));
    cache.set(key, hit?.properties?.name ?? null);
  }
  return cache.get(key)!;
}
