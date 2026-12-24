import { ModuleSimulationState } from '../types/console';

/** Unit sphere, y = north pole, +x = 0°N 0°E */
export type Vec3 = [x: number, y: number, z: number];

export type ArcSet = ModuleSimulationState['globe']['activeArcSet'];

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface GeoNode extends GeoPoint {
  id: string;
  label: string;
  role: string;
  /** Private-use range (RFC 6996): never a real operator */
  asn: string;
  color: string;
}

export interface Route {
  from: string;
  to: string;
  color: string;
}

export interface GlobeStop extends GeoPoint {
  zoom: number;
}

const CYAN = '#00f0ff';
const AMBER = '#ffb020';
const CRIMSON = '#ff2a4b';
const EMERALD = '#00ff88';

export const GEO_NODES: Record<string, GeoNode> = {
  tokyo: { id: 'tokyo', label: 'TOKYO', role: 'HQ GATEWAY', asn: 'AS64512', lat: 35.68, lon: 139.76, color: CYAN },
  singapore: { id: 'singapore', label: 'SG-RELAY', role: 'TRANSIT RELAY', asn: 'AS64530', lat: 1.35, lon: 103.82, color: CYAN },
  cayman: { id: 'cayman', label: 'CAYMAN-FIN', role: 'OFFSHORE LEDGER', asn: 'AS64771', lat: 19.31, lon: -81.25, color: AMBER },
  balkan: { id: 'balkan', label: 'BALKAN-CLEARING', role: 'CLEARING HOUSE', asn: 'AS64904', lat: 42.7, lon: 23.32, color: CRIMSON },
  ulaanbaatar: { id: 'ulaanbaatar', label: 'STEPPE-IXP', role: 'CARRIER EXCHANGE', asn: 'AS64810', lat: 47.92, lon: 106.91, color: AMBER },
  almaty: { id: 'almaty', label: 'ALMATY-TAP', role: 'SIGINT TAP', asn: 'AS64655', lat: 43.22, lon: 76.85, color: CYAN },
  sector09: { id: 'sector09', label: 'HQ9-SECTOR-09', role: 'AIR DEFENSE NET', asn: 'AS64999', lat: 44.85, lon: 93.5, color: CRIMSON },
  istanbul: { id: 'istanbul', label: 'IST-PROXY', role: 'TRANSIT PROXY', asn: 'AS64590', lat: 41.01, lon: 28.97, color: CYAN },
  baku: { id: 'baku', label: 'BAKU-GRID', role: 'TRAFFIC SCADA [HVT]', asn: 'AS64880', lat: 40.41, lon: 49.87, color: EMERALD },
};

export const ROUTES: Record<ArcSet, Route[]> = {
  marubishi: [
    { from: 'tokyo', to: 'singapore', color: CYAN },
    { from: 'singapore', to: 'balkan', color: AMBER },
    { from: 'tokyo', to: 'cayman', color: CYAN },
    { from: 'cayman', to: 'balkan', color: CRIMSON },
  ],
  silent_night: [
    { from: 'tokyo', to: 'ulaanbaatar', color: CYAN },
    { from: 'almaty', to: 'ulaanbaatar', color: AMBER },
    { from: 'balkan', to: 'almaty', color: CRIMSON },
  ],
  hq9: [
    { from: 'tokyo', to: 'ulaanbaatar', color: CYAN },
    { from: 'ulaanbaatar', to: 'sector09', color: CRIMSON },
    { from: 'almaty', to: 'sector09', color: AMBER },
  ],
  baku: [
    { from: 'tokyo', to: 'istanbul', color: CYAN },
    { from: 'istanbul', to: 'baku', color: EMERALD },
    { from: 'almaty', to: 'baku', color: AMBER },
  ],
};

/** Where the camera dwells in each theatre; it follows the traffic from stop to stop */
export const STOPS: Record<ArcSet, GlobeStop[]> = {
  marubishi: [
    { lat: 20, lon: 122, zoom: 1.08 },
    { lat: 28, lon: 66, zoom: 1.05 },
    { lat: 36, lon: -28, zoom: 1.05 },
    { lat: 42, lon: -140, zoom: 1.02 },
  ],
  silent_night: [
    { lat: 44, lon: 114, zoom: 1.3 },
    { lat: 46, lon: 66, zoom: 1.25 },
  ],
  hq9: [
    { lat: 44, lon: 108, zoom: 1.4 },
    { lat: 44, lon: 90, zoom: 1.6 },
  ],
  baku: [
    { lat: 44, lon: 92, zoom: 1.15 },
    { lat: 40, lon: 52, zoom: 1.6 },
  ],
};

const RAD = Math.PI / 180;
const EARTH_KM = 6371;

export function geoToVec({ lat, lon }: GeoPoint, radius = 1): Vec3 {
  const ring = radius * Math.cos(lat * RAD);
  return [ring * Math.cos(lon * RAD), radius * Math.sin(lat * RAD), -ring * Math.sin(lon * RAD)];
}

export function angleBetween(a: Vec3, b: Vec3): number {
  return Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
}

/** Point on the great circle from a to b, lifted off the ground the longer the hop is */
export function arcPoint(a: Vec3, b: Vec3, t: number): Vec3 {
  const angle = angleBetween(a, b);
  const s = Math.sin(angle) || 1;
  const wa = Math.sin((1 - t) * angle) / s;
  const wb = Math.sin(t * angle) / s;
  const lift = 1.004 + (0.05 + 0.13 * angle) * Math.sin(Math.PI * t);
  return [
    (a[0] * wa + b[0] * wb) * lift,
    (a[1] * wa + b[1] * wb) * lift,
    (a[2] * wa + b[2] * wb) * lift,
  ];
}

export function routeKm({ from, to }: Route): number {
  return angleBetween(geoToVec(GEO_NODES[from]), geoToVec(GEO_NODES[to])) * EARTH_KM;
}

/** Round trip through fibre (about 200 km per ms) that never runs as the crow flies */
export const routeRttMs = (route: Route) => (routeKm(route) * 2 * 1.4) / 200;

/** Reads "47.6373°N, 106.4857°E" or a place name out of a target label */
export function locateTarget(label: string | null): GeoPoint | null {
  if (!label) return null;
  const coords = label.match(/([\d.]+)°\s*([NS]),?\s*([\d.]+)°\s*([EW])/);
  if (coords) {
    return {
      lat: Number(coords[1]) * (coords[2] === 'S' ? -1 : 1),
      lon: Number(coords[3]) * (coords[4] === 'W' ? -1 : 1),
    };
  }
  const text = label.toLowerCase();
  const match = Object.values(GEO_NODES).find((n) => text.includes(n.id));
  if (match) return match;
  return text.includes('airbase') ? GEO_NODES.baku : null;
}

export interface Satellite {
  name: string;
  /** Orbit radius in earth radii (raised for readability) */
  radius: number;
  altitudeKm: number;
  inclination: number;
  /** Longitude of the ascending node */
  node: number;
  periodSec: number;
  phase: number;
  imaging: boolean;
}

export const SATELLITES: Satellite[] = [
  { name: 'USA-314', radius: 1.2, altitudeKm: 412, inclination: 97.4, node: 62, periodSec: 46, phase: 0.05, imaging: true },
  { name: 'SAR-03', radius: 1.27, altitudeKm: 560, inclination: 63.4, node: 20, periodSec: 58, phase: 0.42, imaging: false },
  { name: 'RELAY-7', radius: 1.36, altitudeKm: 1414, inclination: 52, node: 150, periodSec: 74, phase: 0.7, imaging: false },
];

/** Position at orbit fraction u (0..1), counted from the ascending node */
export function orbitPoint(sat: Satellite, u: number): Vec3 {
  const o = sat.node * RAD;
  const i = sat.inclination * RAD;
  const c = Math.cos(u * Math.PI * 2) * sat.radius;
  const s = Math.sin(u * Math.PI * 2) * sat.radius;
  return [
    Math.cos(o) * c - Math.sin(o) * Math.cos(i) * s,
    Math.sin(i) * s,
    -Math.sin(o) * c - Math.cos(o) * Math.cos(i) * s,
  ];
}

export const orbitFraction = (sat: Satellite, tMs: number) =>
  (sat.phase + tMs / 1000 / sat.periodSec) % 1;

/** Direction of the sun right now: the day side on the globe is the real one */
export function sunDirection(date = new Date()): Vec3 {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const day = (date.getTime() - start) / 86_400_000;
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60;
  return geoToVec({
    lat: -23.44 * Math.cos(((day + 10) / 365.25) * Math.PI * 2),
    lon: (12 - hours) * 15,
  });
}
