/**
 * Markers shared by the 2D map and the 3D globe beyond the live hazard feeds:
 * every row of the daily X scan file, NASA CNEOS fireballs, and launch-day pins from Launch Library 2.
 * Both pages build their extra markers with `extraMarkers`, so their totals match.
 */
import type { Launch } from "@/lib/space/ll2";
import type { SpaceMarker, SpacePayload } from "@/lib/space/types";
import { normalizeType } from "./categories";

export const X_MARKERS_URL = "/data/x-markers.json";

const LEVELS = new Set(["green", "yellow", "orange", "red"]);

/** Validate rows of public/data/x-markers.json (bad rows are skipped). Types are normalized to category ids. */
export function parseXFile(json: unknown): SpaceMarker[] {
  const rows = Array.isArray(json)
    ? json
    : json && typeof json === "object" && Array.isArray((json as { markers?: unknown }).markers)
      ? (json as { markers: unknown[] }).markers
      : [];
  const out: SpaceMarker[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const lat = Number(r.lat);
    const lon = Number(r.lon);
    const level = String(r.level ?? "").toLowerCase();
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    if (typeof r.id !== "string" || typeof r.title !== "string") continue;
    const time = typeof r.time === "string" && !Number.isNaN(Date.parse(r.time)) ? r.time : new Date().toISOString();
    out.push({
      id: `x:${r.id}`,
      title: r.title.slice(0, 200),
      lat,
      lon,
      level: LEVELS.has(level) ? (level as SpaceMarker["level"]) : "yellow",
      type: normalizeType(r.type),
      source_url: typeof r.source_url === "string" && /^https?:\/\//.test(r.source_url) ? r.source_url : "",
      time,
      source: "X scan",
    });
  }
  return out;
}

export async function loadXFile(): Promise<SpaceMarker[]> {
  const res = await fetch(`${X_MARKERS_URL}?t=${Math.floor(Date.now() / 300_000)}`);
  if (!res.ok) return [];
  return parseXFile(await res.json());
}

export async function loadSpace(): Promise<SpacePayload | null> {
  const res = await fetch("/api/space");
  if (!res.ok) return null;
  return (await res.json()) as SpacePayload;
}

const DAY = 86400_000;

/** A launch is "launch day" from 24 h before liftoff until 24 h after. */
export function isLaunchDay(l: Launch, now: number): boolean {
  const t = Date.parse(l.net);
  return Number.isFinite(t) && t - now <= DAY && now - t <= DAY;
}

export function dedupeLaunches(...lists: Launch[][]): Launch[] {
  const byId = new Map<string, Launch>();
  // Later lists win (fresher status).
  for (const list of lists) for (const l of list) byId.set(l.id, l);
  return [...byId.values()].sort((a, b) => Date.parse(b.net) - Date.parse(a.net));
}

export function launchMarker(l: Launch): SpaceMarker {
  const landing = l.landings[0];
  return {
    id: `launch:${l.id}`,
    title: `${l.vehicle} · ${l.mission || l.name}`,
    lat: l.pad.lat,
    lon: l.pad.lon,
    level: l.status === "Failure" ? "red" : "orange",
    type: "launch",
    source_url: l.webcast ?? l.info ?? "",
    time: l.net,
    source: l.provider || "Launch Library 2",
    detail: [
      `${l.pad.name}${l.pad.location ? `, ${l.pad.location}` : ""}`,
      l.statusName,
      l.orbit?.name,
      landing?.attempt ? `booster: ${landing.location ?? landing.typeName ?? "landing"}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

export function launchDayMarkers(space: SpacePayload | null | undefined, now: number): SpaceMarker[] {
  if (!space) return [];
  return dedupeLaunches(space.recent, space.upcoming)
    .filter((l) => isLaunchDay(l, now))
    .map(launchMarker);
}

/** X scan rows + CNEOS fireballs + launch-day pins: the markers both pages add on top of the live hazard feeds. */
export function extraMarkers(x: SpaceMarker[] | undefined, space: SpacePayload | null | undefined, now: number): SpaceMarker[] {
  return [...(x ?? []), ...(space?.fireballs ?? []), ...launchDayMarkers(space, now)];
}
