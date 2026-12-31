import { feature } from "topojson-client";
import { geoArea, geoCentroid } from "d3-geo";
import topology from "world-atlas/countries-50m.json";

export interface Place {
  id: string;
  name: string;
  lat: number;
  lng: number;
  type: "country" | "city";
  /** name of the country polygon this place belongs to (used for highlighting) */
  country?: string;
  aliases?: string[];
}

/** Capital coordinates for well-known countries (falls back to geometric centroid). */
const CAPITALS: Record<string, [number, number]> = {
  India: [28.61, 77.21],
  "United States of America": [38.9, -77.04],
  "United Kingdom": [51.51, -0.13],
  France: [48.86, 2.35],
  Germany: [52.52, 13.4],
  China: [39.9, 116.4],
  Japan: [35.68, 139.69],
  Russia: [55.75, 37.62],
  Brazil: [-15.79, -47.88],
  Australia: [-35.28, 149.13],
  Canada: [45.42, -75.7],
  Italy: [41.9, 12.5],
  Spain: [40.42, -3.7],
  Egypt: [30.04, 31.24],
  "South Africa": [-25.75, 28.19],
  Nigeria: [9.08, 7.4],
  Kenya: [-1.29, 36.82],
  Mexico: [19.43, -99.13],
  Argentina: [-34.6, -58.38],
  Indonesia: [-6.2, 106.85],
  "Saudi Arabia": [24.71, 46.68],
  Turkey: [39.93, 32.86],
  Iran: [35.69, 51.39],
  Pakistan: [33.68, 73.05],
  Bangladesh: [23.81, 90.41],
  Thailand: [13.75, 100.5],
  Vietnam: [21.03, 105.85],
  "South Korea": [37.57, 126.98],
  "North Korea": [39.04, 125.76],
  Philippines: [14.6, 120.98],
  Malaysia: [3.14, 101.69],
  Singapore: [1.35, 103.82],
  "New Zealand": [-41.29, 174.78],
  Sweden: [59.33, 18.07],
  Norway: [59.91, 10.75],
  Finland: [60.17, 24.94],
  Denmark: [55.68, 12.57],
  Greece: [37.98, 23.73],
  Portugal: [38.72, -9.14],
  Netherlands: [52.37, 4.9],
  Belgium: [50.85, 4.35],
  Switzerland: [46.95, 7.45],
  Austria: [48.21, 16.37],
  Poland: [52.23, 21.01],
  Ukraine: [50.45, 30.52],
  Ireland: [53.35, -6.26],
  Iceland: [64.15, -21.94],
  Chile: [-33.45, -70.67],
  Peru: [-12.05, -77.04],
  Colombia: [4.71, -74.07],
  Venezuela: [10.49, -66.88],
  Cuba: [23.11, -82.37],
  Ethiopia: [9.03, 38.74],
  Morocco: [34.02, -6.84],
  Algeria: [36.75, 3.06],
  Ghana: [5.6, -0.19],
  Tanzania: [-6.79, 39.21],
  "United Arab Emirates": [24.45, 54.38],
  Israel: [31.77, 35.21],
  Iraq: [33.31, 44.36],
  Afghanistan: [34.53, 69.17],
  Nepal: [27.7, 85.3],
  "Sri Lanka": [6.93, 79.86],
  Kazakhstan: [51.17, 71.43],
  Mongolia: [47.92, 106.92],
  Qatar: [25.29, 51.53],
  Jordan: [31.95, 35.93],
  Lebanon: [33.89, 35.5],
  Hungary: [47.5, 19.04],
  Czechia: [50.08, 14.44],
  Romania: [44.43, 26.1],
  Bulgaria: [42.7, 23.32],
  Serbia: [44.79, 20.45],
  Croatia: [45.81, 15.98],
  Ecuador: [-0.18, -78.47],
  Bolivia: [-16.5, -68.15],
  Uruguay: [-34.9, -56.16],
  Paraguay: [-25.26, -57.58],
  Panama: [8.98, -79.52],
  Jamaica: [18.0, -76.8],
  Myanmar: [19.76, 96.08],
  Cambodia: [11.56, 104.92],
  Laos: [17.97, 102.6],
  Uganda: [0.35, 32.58],
  Senegal: [14.72, -17.47],
  Tunisia: [36.8, 10.18],
  Libya: [32.89, 13.19],
  Zimbabwe: [-17.83, 31.05],
  Zambia: [-15.39, 28.32],
  Angola: [-8.84, 13.23],
  Madagascar: [-18.88, 47.51],
  Fiji: [-18.14, 178.44],
  Uzbekistan: [41.3, 69.24],
  Greenland: [64.18, -51.72],
};

/** A few aliases to make searching friendlier. */
const ALIASES: Record<string, string[]> = {
  "United States of America": ["USA", "US", "America", "United States"],
  "United Kingdom": ["UK", "Britain", "England", "Great Britain"],
  "United Arab Emirates": ["UAE", "Emirates"],
  Russia: ["Russian Federation"],
  "South Korea": ["Korea"],
  "Dem. Rep. Congo": ["DRC", "Congo"],
  Czechia: ["Czech Republic"],
  eSwatini: ["Swaziland"],
  Myanmar: ["Burma"],
  Turkey: ["Türkiye", "Turkiye"],
};

interface CityDef {
  name: string;
  country: string;
  lat: number;
  lng: number;
}

const CITIES: CityDef[] = [
  { name: "New York", country: "United States of America", lat: 40.64, lng: -73.78 },
  { name: "Los Angeles", country: "United States of America", lat: 33.94, lng: -118.41 },
  { name: "Chicago", country: "United States of America", lat: 41.97, lng: -87.9 },
  { name: "San Francisco", country: "United States of America", lat: 37.62, lng: -122.38 },
  { name: "Miami", country: "United States of America", lat: 25.79, lng: -80.29 },
  { name: "Seattle", country: "United States of America", lat: 47.45, lng: -122.31 },
  { name: "Honolulu", country: "United States of America", lat: 21.32, lng: -157.92 },
  { name: "Anchorage", country: "United States of America", lat: 61.17, lng: -150.0 },
  { name: "Toronto", country: "Canada", lat: 43.68, lng: -79.61 },
  { name: "Vancouver", country: "Canada", lat: 49.19, lng: -123.18 },
  { name: "Mexico City", country: "Mexico", lat: 19.44, lng: -99.07 },
  { name: "São Paulo", country: "Brazil", lat: -23.43, lng: -46.47 },
  { name: "Rio de Janeiro", country: "Brazil", lat: -22.81, lng: -43.25 },
  { name: "Buenos Aires", country: "Argentina", lat: -34.82, lng: -58.54 },
  { name: "Lima", country: "Peru", lat: -12.02, lng: -77.11 },
  { name: "Bogotá", country: "Colombia", lat: 4.7, lng: -74.15 },
  { name: "Santiago", country: "Chile", lat: -33.39, lng: -70.79 },
  { name: "London", country: "United Kingdom", lat: 51.47, lng: -0.45 },
  { name: "Paris", country: "France", lat: 49.01, lng: 2.55 },
  { name: "Berlin", country: "Germany", lat: 52.36, lng: 13.51 },
  { name: "Frankfurt", country: "Germany", lat: 50.03, lng: 8.56 },
  { name: "Madrid", country: "Spain", lat: 40.49, lng: -3.57 },
  { name: "Rome", country: "Italy", lat: 41.8, lng: 12.24 },
  { name: "Amsterdam", country: "Netherlands", lat: 52.31, lng: 4.76 },
  { name: "Zurich", country: "Switzerland", lat: 47.46, lng: 8.55 },
  { name: "Istanbul", country: "Turkey", lat: 41.28, lng: 28.75 },
  { name: "Moscow", country: "Russia", lat: 55.97, lng: 37.41 },
  { name: "Dubai", country: "United Arab Emirates", lat: 25.25, lng: 55.36 },
  { name: "Doha", country: "Qatar", lat: 25.27, lng: 51.61 },
  { name: "Cairo", country: "Egypt", lat: 30.12, lng: 31.41 },
  { name: "Lagos", country: "Nigeria", lat: 6.58, lng: 3.32 },
  { name: "Nairobi", country: "Kenya", lat: -1.32, lng: 36.93 },
  { name: "Johannesburg", country: "South Africa", lat: -26.14, lng: 28.25 },
  { name: "Cape Town", country: "South Africa", lat: -33.97, lng: 18.6 },
  { name: "Delhi", country: "India", lat: 28.56, lng: 77.1 },
  { name: "Mumbai", country: "India", lat: 19.09, lng: 72.87 },
  { name: "Bengaluru", country: "India", lat: 13.2, lng: 77.71 },
  { name: "Kolkata", country: "India", lat: 22.65, lng: 88.45 },
  { name: "Chennai", country: "India", lat: 12.99, lng: 80.17 },
  { name: "Hyderabad", country: "India", lat: 17.24, lng: 78.43 },
  { name: "Bangkok", country: "Thailand", lat: 13.69, lng: 100.75 },
  { name: "Hong Kong", country: "China", lat: 22.31, lng: 113.91 },
  { name: "Shanghai", country: "China", lat: 31.14, lng: 121.81 },
  { name: "Beijing", country: "China", lat: 40.08, lng: 116.58 },
  { name: "Tokyo", country: "Japan", lat: 35.55, lng: 139.78 },
  { name: "Seoul", country: "South Korea", lat: 37.46, lng: 126.44 },
  { name: "Jakarta", country: "Indonesia", lat: -6.13, lng: 106.66 },
  { name: "Sydney", country: "Australia", lat: -33.94, lng: 151.18 },
  { name: "Melbourne", country: "Australia", lat: -37.67, lng: 144.84 },
  { name: "Perth", country: "Australia", lat: -31.94, lng: 115.97 },
  { name: "Auckland", country: "New Zealand", lat: -37.01, lng: 174.79 },
];

type AnyFeature = {
  type: "Feature";
  id?: string | number;
  properties: { name: string };
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  };
};

export interface CountryFeature extends AnyFeature {
  areaSr: number;
  centroid: [number, number];
}

function buildCountries(): CountryFeature[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const topo = topology as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fc = feature(topo, topo.objects.countries) as any;
  const features: AnyFeature[] = fc.features;

  return features
    .filter((f) => f.geometry && f.properties?.name)
    .map((f) => {
      let centroid: [number, number];
      if (f.geometry.type === "MultiPolygon") {
        // use the largest landmass so far-away islands don't skew the centroid
        let best = -1;
        let bestPoly: number[][][] = (f.geometry.coordinates as number[][][][])[0];
        for (const poly of f.geometry.coordinates as number[][][][]) {
          const a = geoArea({ type: "Polygon", coordinates: poly });
          if (a > best) {
            best = a;
            bestPoly = poly;
          }
        }
        centroid = geoCentroid({ type: "Polygon", coordinates: bestPoly });
      } else {
        centroid = geoCentroid(f as never);
      }
      const areaSr = geoArea(f as never);
      return { ...f, areaSr, centroid } as CountryFeature;
    });
}

export const COUNTRY_FEATURES: CountryFeature[] = buildCountries();

function buildPlaces(): Place[] {
  const countries: Place[] = COUNTRY_FEATURES.filter(
    (f) => f.properties.name !== "Antarctica",
  ).map((f) => {
    const name = f.properties.name;
    const cap = CAPITALS[name];
    return {
      id: `c:${name}`,
      name,
      lat: cap ? cap[0] : f.centroid[1],
      lng: cap ? cap[1] : f.centroid[0],
      type: "country" as const,
      country: name,
      aliases: ALIASES[name],
    };
  });

  const countryNames = new Set(countries.map((c) => c.name));
  const cities: Place[] = CITIES.filter((c) => !countryNames.has(c.name)).map((c) => ({
    id: `t:${c.name}`,
    name: c.name,
    lat: c.lat,
    lng: c.lng,
    type: "city" as const,
    country: c.country,
  }));

  return [...countries, ...cities].sort((a, b) => a.name.localeCompare(b.name));
}

export const PLACES: Place[] = buildPlaces();

export function findPlace(name: string, type?: Place["type"]): Place | undefined {
  return PLACES.find((p) => p.name === name && (!type || p.type === type));
}

export function searchPlaces(query: string, limit = 9): Place[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    // popular suggestions when empty
    const popular = ["India", "New York", "London", "Dubai", "Tokyo", "Sydney", "Brazil", "Paris"];
    return popular.map((n) => findPlace(n)).filter(Boolean) as Place[];
  }
  const scored: { p: Place; s: number }[] = [];
  for (const p of PLACES) {
    const n = p.name.toLowerCase();
    let s = -1;
    if (n === q) s = 0;
    else if (n.startsWith(q)) s = 1;
    else if (p.aliases?.some((a) => a.toLowerCase().startsWith(q))) s = 1.5;
    else if (n.includes(q)) s = 2;
    else if (p.aliases?.some((a) => a.toLowerCase().includes(q))) s = 3;
    if (s >= 0) scored.push({ p, s: s + (p.type === "city" ? 0.1 : 0) });
  }
  return scored
    .sort((a, b) => a.s - b.s || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map((x) => x.p);
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
