import type { NetworkNode } from '../types/network';

/** Projection constants shared by the WebGL globe, the poster and the HTML marker. */
export const POSTER = {
  size: 1600,
  radius: 620,
  centerLat: 15,
  centerLon: 77,
} as const;

export const DEFAULT_VIEW = { lat: 15, lon: 40 } as const;

export interface LatLon {
  lat: number;
  lon: number;
}

export interface PosterPoint {
  /** Percentage of the poster width, 0–100. */
  xPct: number;
  /** Percentage of the poster height, 0–100. */
  yPct: number;
  visible: boolean;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0 || 1));
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export function mapRange(value: number, inMin: number, inMax: number, outMin = 0, outMax = 1): number {
  return lerp(outMin, outMax, smoothstep(inMin, inMax, value));
}

/**
 * Same spherical convention used by the dashboard's EarthRadar3D so both views
 * agree on where a coordinate lands.
 */
export function latLonToXYZ(lat: number, lon: number, radius = 1): [number, number, number] {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return [
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  ];
}

/**
 * Orthographic placement of a coordinate on the baked poster (or any square
 * container showing it with `object-fit: contain`). Returns percentages so the
 * marker can be laid out with CSS.
 */
export const POSTER_VIEW: LatLon = { lat: POSTER.centerLat, lon: POSTER.centerLon };

export function projectOnPoster(lat: number, lon: number, view: LatLon = POSTER_VIEW): PosterPoint {
  const lat0 = (view.lat * Math.PI) / 180;
  const latR = (lat * Math.PI) / 180;
  const dLon = ((lon - view.lon) * Math.PI) / 180;

  const cosC = Math.sin(lat0) * Math.sin(latR) + Math.cos(lat0) * Math.cos(latR) * Math.cos(dLon);
  const x = POSTER.radius * Math.cos(latR) * Math.sin(dLon);
  const y =
    POSTER.radius *
    (Math.cos(lat0) * Math.sin(latR) - Math.sin(lat0) * Math.cos(latR) * Math.cos(dLon));

  return {
    xPct: ((POSTER.size / 2 + x) / POSTER.size) * 100,
    yPct: ((POSTER.size / 2 - y) / POSTER.size) * 100,
    visible: cosC > 0.02,
  };
}

/** Y-rotation (radians) that brings a coordinate to face a camera on +Z. */
export function facingRotation(lat: number, lon: number): number {
  const [x, , z] = latLonToXYZ(lat, lon);
  return Math.atan2(-x, z);
}

export function haversineKm(a: LatLon, b: LatLon): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Deterministic RNG so the sample mesh is identical between renders. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(value: string): number {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export interface RouteSegment {
  from: LatLon;
  to: LatLon;
  label: string;
}

/**
 * Turns the current scan into drawable route segments. Only nodes with real
 * coordinates participate; everything else is skipped rather than guessed.
 */
export function buildRouteSegments(
  nodes: NetworkNode[] | undefined,
  traces: { fromNodeId: string; toNodeId: string }[] | undefined,
): RouteSegment[] {
  if (!nodes || nodes.length === 0) return [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const segments: RouteSegment[] = [];

  for (const trace of traces ?? []) {
    const from = byId.get(trace.fromNodeId);
    const to = byId.get(trace.toNodeId);
    if (from?.lat == null || from.lon == null || to?.lat == null || to.lon == null) continue;
    segments.push({
      from: { lat: from.lat, lon: from.lon },
      to: { lat: to.lat, lon: to.lon },
      label: `${from.label} → ${to.label}`,
    });
  }

  return segments.slice(0, 8);
}
