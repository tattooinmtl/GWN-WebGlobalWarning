/**
 * Server-side space feeds with hard caching (Launch Library 2's free tier is ~15 requests/hour):
 * - NASA/JPL CNEOS fireballs (real lat/lon/time/energy), last 365 days
 * - NASA/JPL close approaches (asteroids, next 30 days, within 0.05 au) — no ground point
 * - Launch Library 2 upcoming launches + launches since the static SpaceX archive ends
 * Each feed keeps its last good result in memory and in /tmp, and serves it when a refresh fails.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { LL2_BASE, compactList, type Launch } from "./ll2";
import { SPACEX_ARCHIVE_END } from "./archive-meta";
import type { Asteroid, SpaceMarker, SpacePayload, SpaceSource } from "./types";

type Entry<T> = { data: T; at: number; error: string | null; tried: number };
const CACHE_FILE = "/tmp/gwn-space-cache.json";
const TTL = { fireballs: 6 * 3600_000, asteroids: 6 * 3600_000, upcoming: 30 * 60_000, recent: 60 * 60_000 };
/** After a failure, wait this long before asking the same API again. */
const RETRY_MS = 10 * 60_000;

type Store = {
  fireballs?: Entry<SpaceMarker[]>;
  asteroids?: Entry<Asteroid[]>;
  upcoming?: Entry<Launch[]>;
  recent?: Entry<Launch[]>;
};
let store: Store | null = null;
const inflight = new Map<string, Promise<void>>();

function load(): Store {
  if (store) return store;
  try {
    store = JSON.parse(readFileSync(CACHE_FILE, "utf8")) as Store;
  } catch {
    store = {};
  }
  return store;
}

function save() {
  try {
    writeFileSync(CACHE_FILE, JSON.stringify(store ?? {}));
  } catch {
    /* read-only FS: memory cache still works */
  }
}

async function getJson(url: string, ms = 20_000): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "user-agent": "GWN-WebGlobalWarning/0.2 (gwn-web-global-warning.vercel.app)", accept: "application/json" },
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function refresh<K extends keyof Store>(key: K, ttl: number, fetcher: () => Promise<NonNullable<Store[K]>["data"]>) {
  const s = load();
  const cur = s[key];
  const now = Date.now();
  if (cur && now - cur.at < ttl && !cur.error) return;
  if (cur && cur.error && now - cur.tried < RETRY_MS) return;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const data = await fetcher();
      (s as Record<string, unknown>)[key] = { data, at: Date.now(), error: null, tried: Date.now() };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      (s as Record<string, unknown>)[key] = { data: cur?.data ?? [], at: cur?.at ?? 0, error: msg, tried: Date.now() };
    } finally {
      inflight.delete(key);
      save();
    }
  })();
  inflight.set(key, p);
  return p;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? n : null;
}

function fireballLevel(kt: number | null): SpaceMarker["level"] {
  if (kt == null) return "green";
  if (kt >= 10) return "red";
  if (kt >= 1) return "orange";
  if (kt >= 0.1) return "yellow";
  return "green";
}

async function fetchFireballs(): Promise<SpaceMarker[]> {
  const since = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10);
  const json = (await getJson(`https://ssd-api.jpl.nasa.gov/fireball.api?date-min=${since}&req-loc=true`)) as {
    fields?: string[];
    data?: (string | null)[][];
  };
  const f = json.fields ?? [];
  const ix = (name: string) => f.indexOf(name);
  const out: SpaceMarker[] = [];
  for (const row of json.data ?? []) {
    const date = row[ix("date")];
    let lat = num(row[ix("lat")]);
    let lon = num(row[ix("lon")]);
    if (!date || lat == null || lon == null) continue;
    if (row[ix("lat-dir")] === "S") lat = -lat;
    if (row[ix("lon-dir")] === "W") lon = -lon;
    const energy = num(row[ix("energy")]);
    const kt = num(row[ix("impact-e")]);
    const alt = num(row[ix("alt")]);
    const vel = num(row[ix("vel")]);
    const iso = new Date(`${date.replace(" ", "T")}Z`).toISOString();
    const bits = [
      kt != null ? `≈${kt} kt TNT impact energy` : null,
      energy != null ? `${energy}×10¹⁰ J radiated` : null,
      alt != null ? `peak brightness at ${alt} km` : null,
      vel != null ? `${vel} km/s` : null,
    ].filter(Boolean);
    out.push({
      id: `cneos:${date}`,
      title: `Fireball (bolide)${kt != null ? ` · ${kt} kt` : ""}`,
      lat,
      lon,
      level: fireballLevel(kt),
      type: "fireball",
      source_url: "https://cneos.jpl.nasa.gov/fireballs/",
      time: iso,
      source: "NASA CNEOS",
      detail: bits.join(" · "),
    });
  }
  return out;
}

const AU_KM = 149_597_870.7;
const LD_AU = 0.00256955529;

async function fetchAsteroids(): Promise<Asteroid[]> {
  const json = (await getJson(
    "https://ssd-api.jpl.nasa.gov/cad.api?date-min=now&date-max=%2B30&dist-max=0.05&fullname=true&sort=date",
  )) as { fields?: string[]; data?: (string | null)[][] };
  const f = json.fields ?? [];
  const ix = (name: string) => f.indexOf(name);
  const months: Record<string, string> = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
  const out: Asteroid[] = [];
  for (const row of json.data ?? []) {
    const des = String(row[ix("des")] ?? "");
    const cd = String(row[ix("cd")] ?? "");
    const m = /^(\d{4})-([A-Za-z]{3})-(\d{2}) (\d{2}:\d{2})$/.exec(cd);
    const dist = num(row[ix("dist")]);
    if (!des || !m || dist == null) continue;
    const h = num(row[ix("h")]);
    const sizeM: [number, number] | null =
      h != null ? [Math.round((1329e3 / Math.sqrt(0.25)) * 10 ** (-h / 5)), Math.round((1329e3 / Math.sqrt(0.05)) * 10 ** (-h / 5))] : null;
    out.push({
      des,
      name: String(row[ix("fullname")] ?? des).trim(),
      time: `${m[1]}-${months[m[2]] ?? "01"}-${m[3]}T${m[4]}:00Z`,
      distKm: Math.round(dist * AU_KM),
      distLd: Math.round((dist / LD_AU) * 100) / 100,
      vKms: Math.round((num(row[ix("v_rel")]) ?? 0) * 10) / 10,
      h,
      sizeM,
      url: `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(des)}`,
    });
  }
  return out.slice(0, 60);
}

async function fetchUpcoming(): Promise<Launch[]> {
  return compactList(await getJson(`${LL2_BASE}/launches/upcoming/?limit=25&mode=detailed`, 30_000));
}

async function fetchRecent(): Promise<Launch[]> {
  const archiveEnd = Date.parse(SPACEX_ARCHIVE_END);
  const since = new Date(Math.min(archiveEnd - 86400_000, Date.now() - 2 * 86400_000)).toISOString();
  let url: string | null = `${LL2_BASE}/launches/previous/?net__gte=${encodeURIComponent(since)}&limit=100&mode=detailed&ordering=-net`;
  const out: Launch[] = [];
  for (let page = 0; url && page < 3; page += 1) {
    const json = (await getJson(url, 30_000)) as { next?: string | null };
    out.push(...compactList(json));
    url = json.next ?? null;
  }
  return out;
}

function source(id: string, label: string, e: Entry<unknown[]> | undefined): SpaceSource {
  return {
    id,
    label,
    ok: Boolean(e && !e.error),
    count: e?.data.length ?? 0,
    error: e?.error ?? (e ? null : "not loaded"),
    at: e?.at ? new Date(e.at).toISOString() : null,
  };
}

export async function getSpacePayload(): Promise<SpacePayload> {
  await Promise.all([
    refresh("fireballs", TTL.fireballs, fetchFireballs),
    refresh("asteroids", TTL.asteroids, fetchAsteroids),
    refresh("upcoming", TTL.upcoming, fetchUpcoming),
    refresh("recent", TTL.recent, fetchRecent),
  ]);
  const s = load();
  return {
    fetchedAt: new Date().toISOString(),
    fireballs: s.fireballs?.data ?? [],
    asteroids: s.asteroids?.data ?? [],
    upcoming: s.upcoming?.data ?? [],
    recent: s.recent?.data ?? [],
    archiveEnd: SPACEX_ARCHIVE_END,
    sources: [
      source("fireballs", "NASA CNEOS fireballs", s.fireballs),
      source("asteroids", "NASA JPL close approaches", s.asteroids),
      source("upcoming", "Launch Library 2 upcoming", s.upcoming),
      source("recent", "Launch Library 2 recent", s.recent),
    ],
  };
}
