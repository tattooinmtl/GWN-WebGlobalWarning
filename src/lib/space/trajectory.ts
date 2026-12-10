/**
 * Approximate launch trajectories for the 3D globe.
 *
 * No free source publishes real flown trajectories for every launch, so every track here is an
 * APPROXIMATION built from the pad, an azimuth (from the booster landing zone when it is downrange,
 * otherwise from the target orbit's typical inclination), the published SECO / landing times when
 * Launch Library 2 has them, and a simple ascent profile. The UI must label these "approx".
 */
import type { Launch } from "./ll2";

const R_KM = 6371;
const EARTH_DEG_PER_SEC = 360 / 86164.1;
const toRad = Math.PI / 180;
const toDeg = 180 / Math.PI;

export type TrackPoint = { t: number; lat: number; lon: number; altKm: number };

export type TrackLanding = {
  lat: number;
  lon: number;
  /** Seconds after liftoff. */
  tSec: number;
  label: string;
  success: boolean | null;
  /** True when the spot was estimated (droneships move; LL2 rarely gives their coordinates). */
  approx: boolean;
  timeApprox: boolean;
};

export type LaunchTrack = {
  id: string;
  launchMs: number;
  /** Ascent + up to one orbit (or the suborbital arc), sampled every few seconds. */
  points: TrackPoint[];
  insertionSec: number;
  endSec: number;
  azimuthDeg: number;
  inclinationDeg: number;
  suborbital: boolean;
  /** Where stage separation happens on the drawn path (booster return arc starts here). */
  separationSec: number;
  landing: TrackLanding | null;
  /** Always true today — kept explicit so the UI never presents a track as exact. */
  approx: true;
  basis: string;
  /** Position at any mission time; past the drawn track it keeps following the approximate orbit. */
  at: (tSec: number) => TrackPoint;
};

export function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function destination(lat: number, lon: number, bearingDeg: number, distKm: number): { lat: number; lon: number } {
  const d = distKm / R_KM;
  const b = bearingDeg * toRad;
  const la1 = lat * toRad;
  const lo1 = lon * toRad;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(b));
  const lo2 = lo1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
  return { lat: la2 * toDeg, lon: wrapLon(lo2 * toDeg) };
}

export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const la1 = lat1 * toRad;
  const la2 = lat2 * toRad;
  const dl = (lon2 - lon1) * toRad;
  const y = Math.sin(dl) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dl);
  return (Math.atan2(y, x) * toDeg + 360) % 360;
}

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a =
    Math.sin(((lat2 - lat1) * toRad) / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(((lon2 - lon1) * toRad) / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

type Site = "vandenberg" | "florida" | "starbase" | "other";

function siteOf(l: Launch): Site {
  const { lat, lon } = l.pad;
  if (Math.abs(lat - 34.6) < 0.6 && Math.abs(lon + 120.6) < 0.6) return "vandenberg";
  if (Math.abs(lat - 28.5) < 0.6 && Math.abs(lon + 80.6) < 0.6) return "florida";
  if (Math.abs(lat - 26) < 0.6 && Math.abs(lon + 97.2) < 0.6) return "starbase";
  return "other";
}

/** Typical inclination for the target orbit (degrees). */
function guessInclination(l: Launch, site: Site): number {
  const orbit = (l.orbit?.abbrev ?? "").toUpperCase();
  const text = `${l.name} ${l.mission}`.toLowerCase();
  if (/crew|crs|cargo dragon|axiom|ax-\d|iss|cygnus|polaris/.test(text)) return 51.6;
  if (orbit === "SSO" || /sso|sun-synch/.test(text)) return 97.5;
  if (orbit === "PO" || /polar/.test(text)) return 90;
  if (/GTO|GEO|GSO|MEO|HEO|TLI|HCO|L1|L2|LO|ELLIPTICAL|BEYOND/.test(orbit)) return site === "florida" ? 28.5 : Math.abs(l.pad.lat);
  // Starbase flights head east-southeast between Florida and Cuba.
  if (site === "starbase") return 26.5;
  if (/starlink/.test(text)) return site === "vandenberg" ? 53 : 43;
  return site === "vandenberg" ? 70 : Math.max(Math.abs(l.pad.lat), 51.6);
}

/** Launch azimuth for an inclination from a latitude; southbound from Vandenberg, eastbound otherwise. */
function azimuthFor(incl: number, padLat: number, site: Site, preferNorth: boolean): number {
  const ratio = Math.cos(incl * toRad) / Math.cos(padLat * toRad);
  if (Math.abs(ratio) > 1) return 90;
  const az = Math.asin(ratio) * toDeg; // prograde northeast (or northwest for retrograde when negative)
  if (site === "vandenberg") return (180 - az + 360) % 360; // southbound (SSE for prograde, SSW for retrograde)
  if (az < 0) return 360 + az;
  return preferNorth ? az : 180 - az;
}

const ASDS_DEFAULT_KM = 600;

export function computeTrack(l: Launch): LaunchTrack {
  const site = siteOf(l);
  const pad = l.pad;
  const suborbital = /SUB|TA\b|TRANS/i.test(l.orbit?.abbrev ?? "") || /suborbital|transatmospheric/i.test(l.orbit?.name ?? "");
  const vehicle = l.vehicle.toLowerCase();
  const isStarship = /starship|super heavy/.test(vehicle);
  const incl = guessInclination(l, site);
  const booster = l.landings[0] ?? null;

  // Starship prototype hops (SN8–SN15 era): straight up ~10 km and back down near the pad.
  if (/prototype/.test(vehicle)) {
    const pts: TrackPoint[] = [];
    for (let t = 0; t <= 400; t += 10) {
      const f = t / 400;
      const p = destination(pad.lat, pad.lon, 270, 0.4 * f);
      pts.push({ t, lat: p.lat, lon: p.lon, altKm: 10 * Math.sin(Math.PI * f) });
    }
    const hop: LaunchTrack = {
      id: l.id,
      launchMs: Date.parse(l.net),
      points: pts,
      insertionSec: 200,
      endSec: 400,
      azimuthDeg: 270,
      inclinationDeg: 0,
      suborbital: true,
      separationSec: 400,
      landing: null,
      approx: true,
      basis: "prototype hop (about 10 km up and back)",
      at: (t) => positionAt(hop, t),
    };
    return hop;
  }

  // Azimuth: toward a downrange landing zone with real coordinates, else from inclination.
  let az: number | null = null;
  let basis = "";
  if (booster && booster.lat != null && booster.lon != null) {
    const dist = distanceKm(pad.lat, pad.lon, booster.lat, booster.lon);
    if (dist > 150) {
      az = bearing(pad.lat, pad.lon, booster.lat, booster.lon);
      basis = `heading toward the ${booster.abbrev ?? "landing zone"}`;
    }
  }
  if (az == null) {
    const preferNorth = incl >= 45 && incl < 90;
    az = azimuthFor(incl, pad.lat, site, preferNorth);
    basis = `typical ${incl.toFixed(1)}° inclination for ${l.orbit?.name ?? "this orbit"}`;
  }

  const insertion = l.secoSec && l.secoSec > 200 && l.secoSec < 1500 ? l.secoSec : isStarship ? 525 : 510;
  const downrangeKm = isStarship ? 1600 : /GTO|GEO/i.test(l.orbit?.abbrev ?? "") ? 2100 : 1750;
  const insertAlt = isStarship ? 150 : 210;
  const separationSec = isStarship ? 160 : 155;
  const orbitPeriod = 5310; // ~210 km circular
  const orbitKmPerSec = (2 * Math.PI * (R_KM + insertAlt)) / orbitPeriod * (R_KM / (R_KM + insertAlt));
  // Suborbital Starship flights splash down in the Indian Ocean ~65 min after liftoff.
  const endSec = suborbital ? (isStarship ? 3900 : insertion + 1200) : insertion + orbitPeriod;

  const points: TrackPoint[] = [];
  const sample = (t: number): TrackPoint => {
    if (t <= insertion) {
      const f = t / insertion;
      const d = downrangeKm * f * f;
      const p = destination(pad.lat, pad.lon, az, d);
      return { t, lat: p.lat, lon: p.lon, altKm: insertAlt * (1 - (1 - f) ** 2.4) };
    }
    const dt = t - insertion;
    const p = destination(pad.lat, pad.lon, az, downrangeKm + orbitKmPerSec * dt);
    let altKm = insertAlt;
    if (suborbital) {
      const g = Math.min(1, dt / (endSec - insertion));
      altKm = insertAlt * (1 - Math.max(0, (g - 0.85) / 0.15) ** 1.5);
    }
    // The Earth turns under the orbit after insertion.
    return { t, lat: p.lat, lon: wrapLon(p.lon - EARTH_DEG_PER_SEC * dt), altKm };
  };
  for (let t = 0; t < insertion; t += 6) points.push(sample(t));
  for (let t = insertion; t <= endSec; t += 20) points.push(sample(t));
  if (points[points.length - 1].t < endSec) points.push(sample(endSec));

  let landing: TrackLanding | null = null;
  if (booster && booster.attempt) {
    const type = (booster.type ?? "").toUpperCase();
    let lat = booster.lat;
    let lon = booster.lon;
    let approx = false;
    if (lat == null || lon == null) {
      approx = true;
      const dr =
        booster.downrangeKm && booster.downrangeKm > 1
          ? booster.downrangeKm
          : type === "RTLS" || /catch|tower/i.test(booster.typeName ?? "")
            ? 0.5
            : isStarship
              ? 30
              : ASDS_DEFAULT_KM;
      const p = dr < 2 ? { lat: pad.lat, lon: pad.lon } : destination(pad.lat, pad.lon, az, dr);
      lat = p.lat;
      lon = p.lon;
    }
    const tGuess = type === "RTLS" ? 450 : isStarship ? 420 : 520;
    landing = {
      lat,
      lon,
      tSec: booster.tPlusSec ?? tGuess,
      timeApprox: booster.tPlusSec == null,
      label: booster.location ?? booster.typeName ?? "Booster landing",
      success: booster.success,
      approx,
    };
  }

  return {
    id: l.id,
    launchMs: Date.parse(l.net),
    points,
    insertionSec: insertion,
    endSec,
    azimuthDeg: az,
    inclinationDeg: incl,
    suborbital,
    separationSec,
    landing,
    approx: true,
    basis,
    at: (t) => (suborbital ? sample(Math.min(Math.max(t, 0), endSec)) : sample(Math.max(t, 0))),
  };
}

/** Interpolated position at `tSec` after liftoff (clamped to the drawn track). */
export function positionAt(track: LaunchTrack, tSec: number): TrackPoint {
  const pts = track.points;
  if (tSec <= pts[0].t) return pts[0];
  if (tSec >= pts[pts.length - 1].t) return pts[pts.length - 1];
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].t <= tSec) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const f = (tSec - a.t) / (b.t - a.t || 1);
  let dLon = b.lon - a.lon;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  return { t: tSec, lat: a.lat + (b.lat - a.lat) * f, lon: wrapLon(a.lon + dLon * f), altKm: a.altKm + (b.altKm - a.altKm) * f };
}
