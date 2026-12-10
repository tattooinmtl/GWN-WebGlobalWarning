/**
 * Launch Library 2 (The Space Devs) → compact launch records used by the globe and the 2D map.
 * Pure module (no path aliases, no DOM) so scripts/fetch-spacex-archive.ts can import it with Node.
 */

export const LL2_BASE = "https://ll.thespacedevs.com/2.3.0";

export type LaunchLanding = {
  /** Booster serial, e.g. "B1095". */
  serial: string | null;
  attempt: boolean;
  success: boolean | null;
  /** "RTLS" | "ASDS" | "ATL" | "Catch" … */
  type: string | null;
  typeName: string | null;
  location: string | null;
  abbrev: string | null;
  /** Fixed landing zones have coordinates; droneships usually do not. */
  lat: number | null;
  lon: number | null;
  downrangeKm: number | null;
  /** Seconds after liftoff the booster touched down (from the LL2 timeline), if published. */
  tPlusSec: number | null;
  description: string | null;
};

export type Launch = {
  id: string;
  name: string;
  mission: string;
  missionType: string | null;
  /** ISO 8601 UTC — liftoff (or the current NET for upcoming). */
  net: string;
  /** LL2 status abbrev: Go, TBD, TBC, Success, Failure, Partial Failure, In Flight, Hold. */
  status: string;
  statusName: string;
  provider: string;
  vehicle: string;
  pad: { name: string; lat: number; lon: number; location: string };
  orbit: { name: string; abbrev: string } | null;
  landings: LaunchLanding[];
  /** Second-stage engine cutoff (orbit insertion) in seconds after liftoff, if published. */
  secoSec: number | null;
  webcast: string | null;
  info: string | null;
};

/** ISO 8601 duration like "PT8M23S", "-PT3S", "P0D", "PT1H2M" → seconds. */
export function durationSec(s: unknown): number | null {
  if (typeof s !== "string") return null;
  const m = /^(-)?P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(s.trim());
  if (!m) return null;
  const sec = Number(m[2] ?? 0) * 86400 + Number(m[3] ?? 0) * 3600 + Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0);
  return m[1] ? -sec : sec;
}

type Raw = Record<string, any>;

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function timelineSec(timeline: Raw[] | undefined, match: RegExp): number | null {
  for (const t of timeline ?? []) {
    const abbrev = String(t?.type?.abbrev ?? "");
    if (match.test(abbrev)) {
      const s = durationSec(t.relative_time);
      if (s != null && s > 0) return s;
    }
  }
  return null;
}

/** One LL2 2.3.0 "detailed" launch → compact record; null if it lacks a usable pad or time. */
export function compactLaunch(r: Raw): Launch | null {
  const lat = num(r?.pad?.latitude);
  const lon = num(r?.pad?.longitude);
  const net = str(r?.net);
  if (lat == null || lon == null || !net || Number.isNaN(Date.parse(net))) return null;
  const timeline = Array.isArray(r.timeline) ? (r.timeline as Raw[]) : [];
  const landingSec = timelineSec(timeline, /(stage 1|booster|first stage).*(landing$|landing burn shutdown|catch)|^booster catch|^stage 1 landing$/i);
  const stages = Array.isArray(r?.rocket?.launcher_stage) ? (r.rocket.launcher_stage as Raw[]) : [];
  const landings: LaunchLanding[] = stages
    .filter((st) => st?.landing)
    .map((st) => {
      const l = st.landing as Raw;
      const loc = (l.landing_location ?? l.location ?? {}) as Raw;
      return {
        serial: str(st?.launcher?.serial_number),
        attempt: Boolean(l.attempt),
        success: typeof l.success === "boolean" ? l.success : null,
        type: str(l?.type?.abbrev),
        typeName: str(l?.type?.name),
        location: str(loc.name),
        abbrev: str(loc.abbrev),
        lat: num(loc.latitude),
        lon: num(loc.longitude),
        downrangeKm: num(l.downrange_distance),
        tPlusSec: landingSec,
        description: str(l.description)?.slice(0, 240) ?? null,
      };
    });
  const vid = Array.isArray(r.vid_urls) ? str(r.vid_urls[0]?.url) : null;
  const info = Array.isArray(r.info_urls) ? str(r.info_urls[0]?.url) : null;
  const orbit = r?.mission?.orbit;
  return {
    id: String(r.id),
    name: String(r.name ?? "Launch").slice(0, 160),
    mission: String(r?.mission?.name ?? String(r.name ?? "").split("|").pop() ?? "").trim().slice(0, 120),
    missionType: str(r?.mission?.type),
    net: new Date(net).toISOString(),
    status: String(r?.status?.abbrev ?? "TBD"),
    statusName: String(r?.status?.name ?? r?.status?.abbrev ?? ""),
    provider: String(r?.launch_service_provider?.name ?? ""),
    vehicle: String(r?.rocket?.configuration?.name ?? r?.rocket?.configuration?.full_name ?? "Rocket"),
    pad: {
      name: String(r?.pad?.name ?? ""),
      lat,
      lon,
      location: String(r?.pad?.location?.name ?? ""),
    },
    orbit: orbit && str(orbit.name) ? { name: String(orbit.name), abbrev: String(orbit.abbrev ?? "") } : null,
    landings,
    secoSec: timelineSec(timeline, /^SECO(-1)?$/i),
    webcast: vid,
    info,
  };
}

export function compactList(json: unknown): Launch[] {
  const results = json && typeof json === "object" && Array.isArray((json as Raw).results) ? ((json as Raw).results as Raw[]) : [];
  return results.map(compactLaunch).filter((l): l is Launch => l != null);
}

export function isSpaceX(l: Pick<Launch, "provider">): boolean {
  return /spacex/i.test(l.provider);
}
