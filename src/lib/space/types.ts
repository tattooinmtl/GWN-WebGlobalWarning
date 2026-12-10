import type { Launch } from "./ll2";

/** A map/globe pin from a space feed. Same shape as the globe's markers and x-markers.json rows. */
export type SpaceMarker = {
  id: string;
  title: string;
  lat: number;
  lon: number;
  level: "green" | "yellow" | "orange" | "red";
  type: string;
  source_url: string;
  time: string;
  source: string;
  detail?: string;
};

export type Asteroid = {
  des: string;
  name: string;
  /** Close-approach time, ISO (JPL gives TDB; within ~70 s of UTC). */
  time: string;
  distKm: number;
  distLd: number;
  vKms: number;
  h: number | null;
  /** Rough size range from absolute magnitude (albedo 0.25–0.05), meters. */
  sizeM: [number, number] | null;
  url: string;
};

export type SpaceSource = { id: string; label: string; ok: boolean; count: number; error: string | null; at: string | null };

export type SpacePayload = {
  fetchedAt: string;
  fireballs: SpaceMarker[];
  asteroids: Asteroid[];
  /** Next launches, all providers (Launch Library 2). */
  upcoming: Launch[];
  /** Launches since the static SpaceX archive ends, all providers. */
  recent: Launch[];
  archiveEnd: string;
  sources: SpaceSource[];
};

export const SPACE_URL = "/api/space";
export const SPACEX_ARCHIVE_URL = "/data/spacex-launches.json";
