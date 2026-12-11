export type NodeRole = 'local-system' | 'upstream' | 'ixp' | 'target';

export type DataSourceKey = 'geoip' | 'ripe' | 'threatFeed' | 'probes';

export interface DataSources {
  geoip: boolean;
  ripe: boolean;
  threatFeed: boolean;
  probes: boolean;
}

export interface LocalSystem {
  ip: string;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  lat: number | null;
  lon: number | null;
  asn: string;
  isp: string | null;
  org: string | null;
  timezone: string | null;
  locationAccuracy:
    | 'city-level'
    | 'region-level'
    | 'country-level'
    | 'unavailable';
  locationNote: string;
}

export interface NetworkNode {
  id: string;
  label: string;
  source: string;
  role: NodeRole;
  ip: string | null;
  asn: string;
  asnName?: string;
  city: string;
  country: string;
  countryCode?: string;
  lat: number | null;
  lon: number | null;
  rttMs: number | null;
  riskScore: number | null;
}

export type TraceRelationship = 'local-egress' | 'transit' | 'peer' | 'ixp' | 'destination';

export interface NetworkTrace {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  relationship: TraceRelationship;
  inferred: boolean;
  latencyMs: number | null;
  note: string;
}

export type ThreatSeverity = 'critical' | 'elevated' | 'low';
export type ThreatStatus = 'online' | 'reported' | 'offline';

export interface MaliciousHost {
  id: string;
  ip: string;
  asn: string;
  country: string;
  countryCode: string;
  city: string;
  lat: number | null;
  lon: number | null;
  severity: ThreatSeverity;
  malwareFamily: string;
  status: ThreatStatus;
  firstSeen: string;
  lastSeen: string;
  source: string;
}

export interface ProbeLatency {
  id: string;
  label: string;
  host: string;
  region: string;
  rttMs: number | null;
}

export interface TelemetryPoint {
  timestamp: string;
  latencyMs: number;
  jitterMs: number;
  packetLossPct: number;
}

export interface ThreatCategory {
  name: string;
  count: number;
}

export type DataMode = 'live' | 'partial';

export interface NetworkScanResult {
  targetQuery: string;
  scannedAt: string;
  measuredFrom: string;
  localSystem: LocalSystem;
  geoLookupFailed: boolean;
  upstreamCount: number;
  downstreamCount: number;
  nodes: NetworkNode[];
  traces: NetworkTrace[];
  knownMaliciousHosts: MaliciousHost[];
  knownMaliciousHostsDescription: string;
  threatFeedAvailable: boolean;
  threatCategories: ThreatCategory[];
  probeLatencies: ProbeLatency[];
  initialTelemetry: TelemetryPoint[];
  rpkiStatus: 'valid' | 'invalid (origin mismatch)' | 'unknown' | 'not checked';
  rpkiPrefix: string | null;
  dnsblListed: boolean | null;
  dataMode: DataMode;
  dataSources: DataSources;
}

export interface PulsePayload {
  point: TelemetryPoint;
  probeLatencies: ProbeLatency[];
}
