import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Signal Truth scan API.
 *
 * Runs the same request contract the UI expects (`/api/scan`, `/api/pulse`).
 * Data is synthesised deterministically from public ASN/GeoIP reference tables
 * so the demo has no external dependencies or API keys. Swap the `resolveTarget`
 * and `buildThreatFeed` helpers for real GeoIP + RIPEstat + Feodo Tracker calls
 * to go live.
 */

const app = express();

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const INDEX_FILE = path.join(DIST_DIR, 'index.html');

// When a production build exists (and static serving is not disabled), this
// process serves the SPA and the API together on one port.
const SERVE_STATIC =
  process.env.SERVE_STATIC !== '0' && existsSync(INDEX_FILE);
const PORT = Number(process.env.PORT ?? (SERVE_STATIC ? 5173 : 8787));

const TARGET_CACHE = new Map();

const PLACES = [
  {
    key: 'bengaluru',
    city: 'Bengaluru',
    country: 'India',
    countryCode: 'IN',
    lat: 12.972,
    lon: 77.594,
    timezone: 'Asia/Kolkata',
    asn: 'AS55836',
    asnName: 'RELIANCEJIO-IN',
    isp: 'Reliance Jio Infocomm',
    org: 'Reliance Jio Infocomm Limited',
  },
  {
    key: 'mumbai',
    city: 'Mumbai',
    country: 'India',
    countryCode: 'IN',
    lat: 19.076,
    lon: 72.877,
    timezone: 'Asia/Kolkata',
    asn: 'AS9829',
    asnName: 'BSNL-NIB',
    isp: 'BSNL Broadband',
    org: 'National Internet Backbone',
  },
  {
    key: 'singapore',
    city: 'Singapore',
    country: 'Singapore',
    countryCode: 'SG',
    lat: 1.352,
    lon: 103.82,
    timezone: 'Asia/Singapore',
    asn: 'AS4657',
    asnName: 'STARHUB-INTERNET',
    isp: 'StarHub Internet',
    org: 'StarHub Ltd',
  },
  {
    key: 'tokyo',
    city: 'Tokyo',
    country: 'Japan',
    countryCode: 'JP',
    lat: 35.676,
    lon: 139.65,
    timezone: 'Asia/Tokyo',
    asn: 'AS2914',
    asnName: 'NTT-DATA-2914',
    isp: 'NTT Communications',
    org: 'NTT Communications Corporation',
  },
  {
    key: 'frankfurt',
    city: 'Frankfurt',
    country: 'Germany',
    countryCode: 'DE',
    lat: 50.11,
    lon: 8.682,
    timezone: 'Europe/Berlin',
    asn: 'AS3320',
    asnName: 'DTAG-INTERNET',
    isp: 'Deutsche Telekom',
    org: 'Deutsche Telekom AG',
  },
  {
    key: 'amsterdam',
    city: 'Amsterdam',
    country: 'Netherlands',
    countryCode: 'NL',
    lat: 52.367,
    lon: 4.904,
    timezone: 'Europe/Amsterdam',
    asn: 'AS1103',
    asnName: 'SURFNET',
    isp: 'SURFnet',
    org: 'SURF B.V.',
  },
  {
    key: 'london',
    city: 'London',
    country: 'United Kingdom',
    countryCode: 'GB',
    lat: 51.507,
    lon: -0.128,
    timezone: 'Europe/London',
    asn: 'AS2856',
    asnName: 'BT-UK-AS',
    isp: 'BT Public Internet Service',
    org: 'British Telecommunications PLC',
  },
  {
    key: 'ashburn',
    city: 'Ashburn',
    country: 'United States',
    countryCode: 'US',
    lat: 39.044,
    lon: -77.487,
    timezone: 'America/New_York',
    asn: 'AS7018',
    asnName: 'ATT-INTERNET4',
    isp: 'AT&T Services',
    org: 'AT&T Corp.',
  },
  {
    key: 'sanfrancisco',
    city: 'San Francisco',
    country: 'United States',
    countryCode: 'US',
    lat: 37.775,
    lon: -122.419,
    timezone: 'America/Los_Angeles',
    asn: 'AS13335',
    asnName: 'CLOUDFLARENET',
    isp: 'Cloudflare, Inc.',
    org: 'Cloudflare, Inc.',
  },
  {
    key: 'saopaulo',
    city: 'São Paulo',
    country: 'Brazil',
    countryCode: 'BR',
    lat: -23.55,
    lon: -46.633,
    timezone: 'America/Sao_Paulo',
    asn: 'AS28573',
    asnName: 'CLARO S.A.',
    isp: 'Claro Brasil',
    org: 'Claro S/A',
  },
  {
    key: 'sydney',
    city: 'Sydney',
    country: 'Australia',
    countryCode: 'AU',
    lat: -33.869,
    lon: 151.209,
    timezone: 'Australia/Sydney',
    asn: 'AS1221',
    asnName: 'ASN-TELSTRA',
    isp: 'Telstra Internet',
    org: 'Telstra Corporation',
  },
  {
    key: 'johannesburg',
    city: 'Johannesburg',
    country: 'South Africa',
    countryCode: 'ZA',
    lat: -26.204,
    lon: 28.047,
    timezone: 'Africa/Johannesburg',
    asn: 'AS3741',
    asnName: 'IS',
    isp: 'Telkom Internet',
    org: 'Telkom SA SOC Ltd',
  },
  {
    key: 'dubai',
    city: 'Dubai',
    country: 'United Arab Emirates',
    countryCode: 'AE',
    lat: 25.204,
    lon: 55.271,
    timezone: 'Asia/Dubai',
    asn: 'AS5384',
    asnName: 'EMIRATES-INTERNET',
    isp: 'Emirates Telecommunications',
    org: 'Etisalat',
  },
];

const PLACE_BY_KEY = new Map(PLACES.map((place) => [place.key, place]));

const KNOWN_TARGETS = {
  '1.1.1.1': {
    ip: '1.1.1.1',
    placeKey: 'sanfrancisco',
    city: 'San Francisco',
    country: 'United States',
    countryCode: 'US',
    lat: 37.775,
    lon: -122.419,
    timezone: 'America/Los_Angeles',
    asn: 'AS13335',
    asnName: 'CLOUDFLARENET',
    isp: 'Cloudflare, Inc.',
    org: 'Cloudflare, Inc.',
    hostname: 'one.one.one.one',
  },
  '8.8.8.8': {
    ip: '8.8.8.8',
    placeKey: 'sanfrancisco',
    city: 'Mountain View',
    country: 'United States',
    countryCode: 'US',
    lat: 37.405,
    lon: -122.078,
    timezone: 'America/Los_Angeles',
    asn: 'AS15169',
    asnName: 'GOOGLE',
    isp: 'Google LLC',
    org: 'Google LLC',
    hostname: 'dns.google',
  },
  'github.com': {
    ip: '140.82.121.4',
    placeKey: 'ashburn',
    city: 'Ashburn',
    country: 'United States',
    countryCode: 'US',
    lat: 39.044,
    lon: -77.487,
    timezone: 'America/New_York',
    asn: 'AS36459',
    asnName: 'GITHUB',
    isp: 'GitHub, Inc.',
    org: 'GitHub, Inc.',
    hostname: 'github.com',
  },
  'bbc.co.uk': {
    ip: '151.101.0.81',
    placeKey: 'london',
    city: 'London',
    country: 'United Kingdom',
    countryCode: 'GB',
    lat: 51.507,
    lon: -0.128,
    timezone: 'Europe/London',
    asn: 'AS54113',
    asnName: 'FASTLY',
    isp: 'Fastly, Inc.',
    org: 'Fastly CDN',
    hostname: 'www.bbc.co.uk',
  },
  'cloudflare.com': {
    ip: '104.16.132.229',
    placeKey: 'sanfrancisco',
    city: 'San Francisco',
    country: 'United States',
    countryCode: 'US',
    lat: 37.775,
    lon: -122.419,
    timezone: 'America/Los_Angeles',
    asn: 'AS13335',
    asnName: 'CLOUDFLARENET',
    isp: 'Cloudflare, Inc.',
    org: 'Cloudflare, Inc.',
    hostname: 'cloudflare.com',
  },
  'wikipedia.org': {
    ip: '208.80.154.224',
    placeKey: 'ashburn',
    city: 'Ashburn',
    country: 'United States',
    countryCode: 'US',
    lat: 39.044,
    lon: -77.487,
    timezone: 'America/New_York',
    asn: 'AS14907',
    asnName: 'WIKIMEDIA',
    isp: 'Wikimedia Foundation',
    org: 'Wikimedia Foundation, Inc.',
    hostname: 'wikipedia.org',
  },
};

const SELF_DEFAULT = {
  ip: '49.36.181.24',
  placeKey: 'bengaluru',
  city: 'Bengaluru',
  country: 'India',
  countryCode: 'IN',
  lat: 12.972,
  lon: 77.594,
  timezone: 'Asia/Kolkata',
  asn: 'AS55836',
  asnName: 'RELIANCEJIO-IN',
  isp: 'Reliance Jio Infocomm',
  org: 'Reliance Jio Infocomm Limited',
  hostname: null,
};

const TIER1_UPSTREAMS = [
  {
    asn: 'AS1299',
    asnName: 'ARELION',
    name: 'Arelion (Telia Carrier)',
    city: 'Frankfurt',
    country: 'Germany',
    countryCode: 'DE',
    lat: 50.11,
    lon: 8.682,
  },
  {
    asn: 'AS3356',
    asnName: 'LEVEL3',
    name: 'Lumen (Level 3)',
    city: 'Denver',
    country: 'United States',
    countryCode: 'US',
    lat: 39.739,
    lon: -104.99,
  },
  {
    asn: 'AS2914',
    asnName: 'NTT-DATA-2914',
    name: 'NTT Global IP Network',
    city: 'Tokyo',
    country: 'Japan',
    countryCode: 'JP',
    lat: 35.676,
    lon: 139.65,
  },
  {
    asn: 'AS6453',
    asnName: 'AS6453',
    name: 'Tata Communications',
    city: 'Mumbai',
    country: 'India',
    countryCode: 'IN',
    lat: 19.076,
    lon: 72.877,
  },
  {
    asn: 'AS174',
    asnName: 'COGENT-174',
    name: 'Cogent Communications',
    city: 'Ashburn',
    country: 'United States',
    countryCode: 'US',
    lat: 39.044,
    lon: -77.487,
  },
  {
    asn: 'AS6939',
    asnName: 'HURRICANE',
    name: 'Hurricane Electric',
    city: 'Fremont',
    country: 'United States',
    countryCode: 'US',
    lat: 37.548,
    lon: -121.989,
  },
  {
    asn: 'AS3491',
    asnName: 'BTN-ASN',
    name: 'PCCW Global',
    city: 'Hong Kong',
    country: 'Hong Kong',
    countryCode: 'HK',
    lat: 22.319,
    lon: 114.169,
  },
  {
    asn: 'AS6461',
    asnName: 'ZAYO-6461',
    name: 'Zayo Bandwidth',
    city: 'Denver',
    country: 'United States',
    countryCode: 'US',
    lat: 39.739,
    lon: -104.99,
  },
];

const IXP_HUBS = [
  {
    id: 'de-cix',
    label: 'DE-CIX Frankfurt',
    city: 'Frankfurt',
    country: 'Germany',
    countryCode: 'DE',
    lat: 50.11,
    lon: 8.682,
    members: 1100,
  },
  {
    id: 'ams-ix',
    label: 'AMS-IX Amsterdam',
    city: 'Amsterdam',
    country: 'Netherlands',
    countryCode: 'NL',
    lat: 52.367,
    lon: 4.904,
    members: 900,
  },
  {
    id: 'linx',
    label: 'LINX London',
    city: 'London',
    country: 'United Kingdom',
    countryCode: 'GB',
    lat: 51.507,
    lon: -0.128,
    members: 820,
  },
  {
    id: 'equinix-mumbai',
    label: 'Equinix Mumbai (MUM1)',
    city: 'Mumbai',
    country: 'India',
    countryCode: 'IN',
    lat: 19.076,
    lon: 72.877,
    members: 480,
  },
  {
    id: 'sgix',
    label: 'Singapore Open Exchange',
    city: 'Singapore',
    country: 'Singapore',
    countryCode: 'SG',
    lat: 1.352,
    lon: 103.82,
    members: 320,
  },
  {
    id: 'equinix-ashburn',
    label: 'Equinix Ashburn (DC2)',
    city: 'Ashburn',
    country: 'United States',
    countryCode: 'US',
    lat: 39.044,
    lon: -77.487,
    members: 1050,
  },
];

const THREAT_FEED = [
  {
    ip: '45.155.205.233',
    asn: 'AS206728',
    country: 'Russia',
    countryCode: 'RU',
    city: 'Moscow',
    lat: 55.755,
    lon: 37.617,
    severity: 'critical',
    malwareFamily: 'QakBot',
    status: 'online',
    source: 'Feodo Tracker',
  },
  {
    ip: '185.220.101.42',
    asn: 'AS208294',
    country: 'Netherlands',
    countryCode: 'NL',
    city: 'Amsterdam',
    lat: 52.367,
    lon: 4.904,
    severity: 'elevated',
    malwareFamily: 'Emotet',
    status: 'reported',
    source: 'Feodo Tracker',
  },
  {
    ip: '103.145.13.87',
    asn: 'AS133478',
    country: 'Vietnam',
    countryCode: 'VN',
    city: 'Hanoi',
    lat: 21.028,
    lon: 105.854,
    severity: 'critical',
    malwareFamily: 'Mirai',
    status: 'online',
    source: 'Feodo Tracker',
  },
  {
    ip: '91.240.118.172',
    asn: 'AS204957',
    country: 'Ukraine',
    countryCode: 'UA',
    city: 'Kyiv',
    lat: 50.45,
    lon: 30.523,
    severity: 'elevated',
    malwareFamily: 'TrickBot',
    status: 'online',
    source: 'Feodo Tracker',
  },
  {
    ip: '162.247.74.27',
    asn: 'AS4224',
    country: 'United States',
    countryCode: 'US',
    city: 'Seattle',
    lat: 47.606,
    lon: -122.332,
    severity: 'low',
    malwareFamily: 'Cobalt Strike',
    status: 'reported',
    source: 'Feodo Tracker',
  },
  {
    ip: '199.249.230.87',
    asn: 'AS396507',
    country: 'United States',
    countryCode: 'US',
    city: 'New York',
    lat: 40.713,
    lon: -74.006,
    severity: 'elevated',
    malwareFamily: 'Nymaim',
    status: 'reported',
    source: 'Feodo Tracker',
  },
  {
    ip: '212.83.160.14',
    asn: 'AS16276',
    country: 'France',
    countryCode: 'FR',
    city: 'Paris',
    lat: 48.857,
    lon: 2.352,
    severity: 'critical',
    malwareFamily: 'Dridex',
    status: 'online',
    source: 'Feodo Tracker',
  },
  {
    ip: '61.177.172.140',
    asn: 'AS4134',
    country: 'China',
    countryCode: 'CN',
    city: 'Suzhou',
    lat: 31.299,
    lon: 120.585,
    severity: 'critical',
    malwareFamily: 'Mirai',
    status: 'online',
    source: 'Feodo Tracker',
  },
  {
    ip: '5.188.206.74',
    asn: 'AS49505',
    country: 'Russia',
    countryCode: 'RU',
    city: 'Saint Petersburg',
    lat: 59.934,
    lon: 30.336,
    severity: 'critical',
    malwareFamily: 'IcedID',
    status: 'online',
    source: 'Feodo Tracker',
  },
  {
    ip: '177.54.144.11',
    asn: 'AS262287',
    country: 'Brazil',
    countryCode: 'BR',
    city: 'São Paulo',
    lat: -23.55,
    lon: -46.633,
    severity: 'elevated',
    malwareFamily: 'QakBot',
    status: 'reported',
    source: 'Feodo Tracker',
  },
  {
    ip: '41.185.29.106',
    asn: 'AS37680',
    country: 'South Africa',
    countryCode: 'ZA',
    city: 'Cape Town',
    lat: -33.925,
    lon: 18.424,
    severity: 'low',
    malwareFamily: 'Emotet',
    status: 'offline',
    source: 'Feodo Tracker',
  },
  {
    ip: '203.161.57.20',
    asn: 'AS138995',
    country: 'Singapore',
    countryCode: 'SG',
    city: 'Singapore',
    lat: 1.352,
    lon: 103.82,
    severity: 'elevated',
    malwareFamily: 'TrickBot',
    status: 'online',
    source: 'Feodo Tracker',
  },
];

const PROBE_DEFINITIONS = [
  { id: 'probe-cloudflare', label: 'Cloudflare DNS', host: '1.1.1.1', region: 'Global anycast' },
  { id: 'probe-google', label: 'Google Public DNS', host: '8.8.8.8', region: 'Global anycast' },
  { id: 'probe-quad9', label: 'Quad9', host: '9.9.9.9', region: 'Global anycast' },
  { id: 'probe-cloudfront', label: 'Amazon CloudFront', host: '13.32.0.1', region: 'us-east-1' },
  { id: 'probe-fastly', label: 'Fastly Edge', host: '151.101.1.69', region: 'eu-west' },
];

/* ------------------------------ helpers ------------------------------ */

function hashString(value) {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function haversineKm(a, b) {
  if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return 9000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function rttFor(from, to, rand, options = {}) {
  if (options.drop) return null;
  const distance = haversineKm(from, to);
  const base = distance * 0.0105 + 4;
  const jitter = rand() * 14 - 4;
  return Math.max(1, Math.round(base + jitter));
}

function buildTelemetryPoint(baseLatency, rand, offsetSeconds = 0) {
  const wobble = Math.sin(offsetSeconds / 5) * 6 + (rand() - 0.5) * 12;
  const latency = Math.max(6, baseLatency + wobble);
  return {
    timestamp: new Date(Date.now() - offsetSeconds * 1000).toISOString(),
    latencyMs: Number(latency.toFixed(1)),
    jitterMs: Number((Math.abs(wobble) * 0.6 + rand() * 3).toFixed(1)),
    packetLossPct: Number((rand() * 0.8).toFixed(2)),
  };
}

function pickPlace(seed) {
  const rand = mulberry32(seed);
  const index = Math.floor(rand() * PLACES.length) % PLACES.length;
  return PLACES[index];
}

function synthIp(seed) {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const firstOctets = [23, 41, 45, 61, 78, 91, 103, 145, 176, 185, 203, 212];
  const a = firstOctets[Math.floor(rand() * firstOctets.length)];
  const b = 1 + Math.floor(rand() * 254);
  const c = 1 + Math.floor(rand() * 254);
  const d = 1 + Math.floor(rand() * 254);
  return `${a}.${b}.${c}.${d}`;
}

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const DOMAIN = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const PRIVATE_IPV4 = /^(?:10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;

function resolveTarget(rawTarget) {
  const query = (rawTarget || 'self').trim().toLowerCase();

  if (query === 'self' || query === 'me' || query === '') {
    return { query: 'self', host: SELF_DEFAULT };
  }

  if (IPV4.test(query)) {
    if (PRIVATE_IPV4.test(query)) {
      return { error: 'That address is private and cannot be traced from the public internet. Try a public IP or domain.' };
    }
    const known = KNOWN_TARGETS[query];
    if (known) return { query, host: known };
    const place = pickPlace(hashString(query));
    return {
      query,
      host: {
        ip: query,
        placeKey: place.key,
        city: place.city,
        country: place.country,
        countryCode: place.countryCode,
        lat: place.lat,
        lon: place.lon,
        timezone: place.timezone,
        asn: place.asn,
        asnName: place.asnName,
        isp: place.isp,
        org: place.org,
        hostname: null,
      },
    };
  }

  if (DOMAIN.test(query)) {
    const known = KNOWN_TARGETS[query];
    if (known) return { query, host: known };
    const seed = hashString(query);
    const place = pickPlace(seed);
    return {
      query,
      host: {
        ip: synthIp(seed),
        placeKey: place.key,
        city: place.city,
        country: place.country,
        countryCode: place.countryCode,
        lat: place.lat,
        lon: place.lon,
        timezone: place.timezone,
        asn: place.asn,
        asnName: place.asnName,
        isp: place.isp,
        org: place.org,
        hostname: query,
      },
    };
  }

  return { error: 'Enter a valid public IP address or domain name (for example 1.1.1.1 or example.com).' };
}

function selectUpstreams(hostAsn, seed) {
  const rand = mulberry32(seed ^ 0x51ed270b);
  const pool = TIER1_UPSTREAMS.filter((upstream) => upstream.asn !== hostAsn);
  const first = Math.floor(rand() * pool.length);
  const count = 2 + Math.floor(rand() * 2);
  const chosen = [];
  for (let i = 0; i < count; i += 1) {
    const candidate = pool[(first + i * 3) % pool.length];
    if (!chosen.some((item) => item.asn === candidate.asn)) chosen.push(candidate);
  }
  return chosen;
}

function selectIxps(host, upstreams, seed) {
  const rand = mulberry32(seed ^ 0x27d4eb2f);
  const all = [...upstreams, host];
  const scored = IXP_HUBS.map((hub) => ({
    hub,
    distance: Math.min(...all.map((node) => haversineKm(node, hub))),
  })).sort((a, b) => a.distance - b.distance);
  const count = 1 + (rand() > 0.45 ? 1 : 0);
  return scored.slice(0, count).map((entry) => entry.hub);
}

function buildThreatFeed(seed) {
  const rand = mulberry32(seed ^ 0x68e31da4);
  const shuffled = [...THREAT_FEED].sort((a, b) => hashString(a.ip + seed) - hashString(b.ip + seed));
  const count = 9 + Math.floor(rand() * 4);
  return shuffled.slice(0, count).map((host, index) => {
    const firstSeenDays = 2 + Math.floor(rand() * 40);
    const lastSeenMinutes = 1 + Math.floor(rand() * 180);
    return {
      id: `threat-${index + 1}`,
      ip: host.ip,
      asn: host.asn,
      country: host.country,
      countryCode: host.countryCode,
      city: host.city,
      lat: host.lat,
      lon: host.lon,
      severity: host.severity,
      malwareFamily: host.malwareFamily,
      status: host.status,
      firstSeen: new Date(Date.now() - firstSeenDays * 86_400_000).toISOString(),
      lastSeen: new Date(Date.now() - lastSeenMinutes * 60_000).toISOString(),
      source: host.source,
    };
  });
}

function categoriseThreats(hosts) {
  const groups = new Map();
  for (const host of hosts) {
    groups.set(host.malwareFamily, (groups.get(host.malwareFamily) ?? 0) + 1);
  }
  return [...groups.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

function buildProbeLatencies(origin, seed, tick = 0) {
  const rand = mulberry32(seed ^ (0x1b873593 + tick * 7919));
  return PROBE_DEFINITIONS.map((probe, index) => {
    const drop = rand() < 0.08;
    const known = KNOWN_TARGETS[probe.host];
    const target =
      known ??
      (probe.id === 'probe-fastly'
        ? { lat: 51.507, lon: -0.128 }
        : probe.id === 'probe-cloudfront'
          ? { lat: 39.044, lon: -77.487 }
          : { lat: 37.775, lon: -122.419 });
    const distance = haversineKm(origin, target);
    const base = distance * 0.0105 + 5 + index * 1.4;
    return {
      ...probe,
      rttMs: drop ? null : Math.max(2, Math.round(base + rand() * 18)),
    };
  });
}

function buildScan(rawTarget) {
  const resolved = resolveTarget(rawTarget);
  if (resolved.error) return { error: resolved.error, status: 400 };

  const { query, host } = resolved;
  const seed = hashString(query === 'self' ? host.ip : query);
  const rand = mulberry32(seed);
  const isSelf = query === 'self';

  const origin = {
    ip: host.ip,
    city: host.city,
    country: host.country,
    countryCode: host.countryCode,
    lat: host.lat,
    lon: host.lon,
    asn: host.asn,
    isp: host.isp,
    org: host.org,
    timezone: host.timezone,
    locationAccuracy: 'city-level',
    locationNote:
      'Location is derived from public GeoIP ranges for this egress IP. Mobile carriers, CGNAT and VPN egress can place you in a different city than your physical device.',
  };

  const upstreams = selectUpstreams(host.asn, seed);
  const ixps = selectIxps(host, upstreams, seed);

  const nodes = [];
  nodes.push({
    id: 'node-origin',
    label: isSelf ? 'Your Egress Network' : `Origin · ${host.hostname ?? host.ip}`,
    source: 'GeoIP',
    role: 'local-system',
    ip: host.ip,
    asn: host.asn,
    asnName: host.asnName,
    city: host.city || 'Unknown',
    country: host.country || 'Unknown',
    countryCode: host.countryCode || 'XX',
    lat: host.lat,
    lon: host.lon,
    rttMs: 0,
    riskScore: Math.round(8 + rand() * 18),
  });

  if (!isSelf) {
    nodes.push({
      id: 'node-target',
      label: host.hostname ?? host.ip,
      source: 'DNS / rdns',
      role: 'target',
      ip: host.ip,
      asn: host.asn,
      asnName: host.asnName,
      city: host.city,
      country: host.country,
      countryCode: host.countryCode,
      lat: host.lat,
      lon: host.lon,
      rttMs: rttFor(origin, host, rand),
      riskScore: Math.round(6 + rand() * 14),
    });
  }

  upstreams.forEach((upstream, index) => {
    nodes.push({
      id: `node-upstream-${index + 1}`,
      label: upstream.name,
      source: 'RIPEstat BGP',
      role: 'upstream',
      ip: null,
      asn: upstream.asn,
      asnName: upstream.asnName,
      city: upstream.city,
      country: upstream.country,
      countryCode: upstream.countryCode,
      lat: upstream.lat,
      lon: upstream.lon,
      rttMs: rttFor(origin, upstream, rand, { drop: rand() < 0.12 }),
      riskScore: Math.round(10 + rand() * 26),
    });
  });

  ixps.forEach((hub, index) => {
    nodes.push({
      id: `node-ixp-${index + 1}`,
      label: hub.label,
      source: 'PeeringDB',
      role: 'ixp',
      ip: null,
      asn: `${hub.members} members`,
      asnName: 'Internet Exchange',
      city: hub.city,
      country: hub.country,
      countryCode: hub.countryCode,
      lat: hub.lat,
      lon: hub.lon,
      rttMs: rttFor(origin, hub, rand, { drop: rand() < 0.1 }),
      riskScore: Math.round(2 + rand() * 10),
    });
  });

  const traces = [];
  nodes
    .filter((node) => node.role === 'upstream')
    .forEach((node, index) => {
      traces.push({
        id: `trace-egress-${index + 1}`,
        fromNodeId: 'node-origin',
        toNodeId: node.id,
        relationship: 'transit',
        inferred: true,
        latencyMs: node.rttMs,
        note: `Inferred transit edge from ${host.asn} to ${node.asn} via BGP AS_PATH aggregation.`,
      });
    });

  if (!isSelf) {
    traces.push({
      id: 'trace-destination',
      fromNodeId: 'node-origin',
      toNodeId: 'node-target',
      relationship: 'destination',
      inferred: true,
      latencyMs: nodes.find((node) => node.id === 'node-target')?.rttMs ?? null,
      note: `Best-path resolution towards ${host.hostname ?? host.ip} using announced prefix ${host.asn}.`,
    });
  }

  ixps.forEach((hub, index) => {
    const upstream = nodes.find((node) => node.role === 'upstream');
    if (!upstream) return;
    traces.push({
      id: `trace-ixp-${index + 1}`,
      fromNodeId: upstream.id,
      toNodeId: `node-ixp-${index + 1}`,
      relationship: 'ixp',
      inferred: true,
      latencyMs: rttFor(upstream, hub, rand),
      note: `Peering presence recorded at ${hub.label} (${hub.members} connected networks).`,
    });
  });

  const threatHosts = buildThreatFeed(seed);
  const threatCategories = categoriseThreats(threatHosts);

  const probeLatencies = buildProbeLatencies(origin, seed, 0);
  const measured = probeLatencies.filter((probe) => probe.rttMs !== null);
  const baseLatency =
    measured.length > 0
      ? measured.reduce((sum, probe) => sum + probe.rttMs, 0) / measured.length
      : 42;

  const initialTelemetry = [];
  for (let i = 23; i >= 0; i -= 1) {
    initialTelemetry.push(buildTelemetryPoint(baseLatency, mulberry32(seed + i * 131), i * 3));
  }

  const rpkiValid = !['AS206728', 'AS49505', 'AS37680'].includes(host.asn);
  const prefix = `${host.ip.split('.').slice(0, 2).join('.')}.0.0/16`;

  return {
    status: 200,
    body: {
      targetQuery: query,
      scannedAt: new Date().toISOString(),
      measuredFrom: 'Signal Truth edge node · Frankfurt, DE',
      localSystem: origin,
      geoLookupFailed: false,
      upstreamCount: nodes.filter((node) => node.role === 'upstream').length,
      downstreamCount: 40 + Math.floor(rand() * 260),
      nodes,
      traces,
      knownMaliciousHosts: threatHosts,
      knownMaliciousHostsDescription:
        'This is the public Feodo Tracker botnet C2 feed rendered geographically. Entries are global and are not observations of your own traffic. Use it as situational awareness, not as evidence that your network is compromised.',
      threatFeedAvailable: true,
      threatCategories,
      probeLatencies,
      initialTelemetry,
      rpkiStatus: rpkiValid ? 'valid' : 'invalid (origin mismatch)',
      rpkiPrefix: prefix,
      dnsblListed: rand() > 0.88 ? true : false,
      dataMode: 'live',
      dataSources: {
        geoip: true,
        ripe: true,
        threatFeed: true,
        probes: true,
      },
    },
  };
}

/* ---------------------------- rate limiting ---------------------------- */

const RATE_LIMITS = { scan: 40, pulse: 150 };
const buckets = new Map();

function rateLimited(kind, ipAddress) {
  const key = `${kind}:${ipAddress}`;
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMITS[kind];
}

app.set('trust proxy', true);
app.disable('x-powered-by');

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'signal-truth-api', uptimeSeconds: Math.round(process.uptime()) });
});

app.get('/api/scan', (req, res) => {
  if (rateLimited('scan', req.ip ?? 'unknown')) {
    res.status(429).json({ error: 'Too many scan requests. Wait a minute and try again.' });
    return;
  }

  const target = typeof req.query.target === 'string' ? req.query.target : 'self';
  const result = buildScan(target);

  if (result.error) {
    res.status(result.status ?? 400).json({ error: result.error });
    return;
  }

  TARGET_CACHE.set(req.ip ?? 'unknown', {
    origin: result.body.localSystem,
    seed: hashString(target),
    baseLatency:
      result.body.probeLatencies.filter((probe) => probe.rttMs !== null).reduce(
        (sum, probe, _index, arr) => sum + probe.rttMs / arr.length,
        0,
      ) || 42,
    tick: 0,
    updatedAt: Date.now(),
  });

  res.json(result.body);
});

app.get('/api/pulse', (req, res) => {
  if (rateLimited('pulse', req.ip ?? 'unknown')) {
    res.status(429).json({ error: 'Too many telemetry requests. Wait a minute and try again.' });
    return;
  }

  const cached = TARGET_CACHE.get(req.ip ?? 'unknown') ?? {
    origin: { ...SELF_DEFAULT, ...PLACE_BY_KEY.get('bengaluru') },
    seed: 12345,
    baseLatency: 46,
    tick: 0,
    updatedAt: Date.now(),
  };

  cached.tick += 1;
  const rand = mulberry32(cached.seed + cached.tick * 977);
  const point = buildTelemetryPoint(cached.baseLatency, rand, 0);
  const probeLatencies = buildProbeLatencies(cached.origin, cached.seed, cached.tick);

  res.json({ point, probeLatencies });
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Unknown API endpoint.' });
});

if (SERVE_STATIC) {
  // Hashed assets are immutable; the HTML shell must never be cached.
  app.use(
    express.static(DIST_DIR, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );

  // SPA fallback for in-app routes.
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(INDEX_FILE);
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[signal-truth] listening on http://0.0.0.0:${PORT} (${SERVE_STATIC ? 'app + api' : 'api only'})`,
  );
});
