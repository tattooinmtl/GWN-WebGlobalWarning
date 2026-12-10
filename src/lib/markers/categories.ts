/**
 * Every marker category the site knows, shared by the 2D map (/) and the 3D globe (/globe):
 * the `type` names the daily X scan may write into public/data/x-markers.json, their legend
 * color, emoji and globe glyph. Add new categories here and both pages pick them up.
 */

export type CategoryId =
  | "quake"
  | "flood"
  | "fire"
  | "storm"
  | "tornado"
  | "volcano"
  | "heat"
  | "cold"
  | "drought"
  | "landslide"
  | "cyber"
  | "fireball"
  | "reentry"
  | "launch"
  | "other";

export type Category = {
  id: CategoryId;
  label: string;
  emoji: string;
  /** Marker/legend color. null = drawn in the warning-level color (classic hazards). */
  color: string | null;
  /** Shown in the legends with this color (new space/volcano categories). */
  legendColor: string;
};

/** New category colors (Dec 2026). Chosen apart from flood blue, storm teal, cyber magenta and the level colors. */
export const VOLCANO_COLOR = "#ff4a1c";
export const FIREBALL_COLOR = "#ffe600";
export const ASTEROID_COLOR = "#8b5cf6";
export const REENTRY_COLOR = "#9ff6ff";
export const LAUNCH_COLOR = "#ffffff";
/** The pad marker of a launch is a red inverted triangle. */
export const LAUNCH_PAD_COLOR = "#ff2d2d";
export const CYBER_COLOR = "#d000ff";

export const CATEGORIES: Category[] = [
  { id: "quake", label: "Earthquakes", emoji: "🌐", color: null, legendColor: "#e23b4a" },
  { id: "flood", label: "Floods", emoji: "🌊", color: null, legendColor: "#3ec6ff" },
  { id: "fire", label: "Wildfires", emoji: "🔥", color: null, legendColor: "#ff8a2a" },
  { id: "storm", label: "Storms", emoji: "🌀", color: null, legendColor: "#2dd4bf" },
  { id: "tornado", label: "Tornadoes", emoji: "🌪️", color: null, legendColor: "#2dd4bf" },
  { id: "volcano", label: "Volcanoes", emoji: "🌋", color: VOLCANO_COLOR, legendColor: VOLCANO_COLOR },
  { id: "heat", label: "Heat", emoji: "🌡️", color: null, legendColor: "#ff8a2a" },
  { id: "cold", label: "Winter / cold", emoji: "❄️", color: null, legendColor: "#e8eef6" },
  { id: "drought", label: "Drought", emoji: "☀️", color: null, legendColor: "#c4a574" },
  { id: "landslide", label: "Landslides", emoji: "⛰️", color: null, legendColor: "#d2c0a0" },
  { id: "cyber", label: "Cyber attacks", emoji: "💻", color: CYBER_COLOR, legendColor: CYBER_COLOR },
  { id: "fireball", label: "Fireballs & meteorites", emoji: "☄️", color: FIREBALL_COLOR, legendColor: FIREBALL_COLOR },
  { id: "reentry", label: "Re-entries", emoji: "🛰️", color: REENTRY_COLOR, legendColor: REENTRY_COLOR },
  { id: "launch", label: "Rocket launches", emoji: "🚀", color: LAUNCH_COLOR, legendColor: LAUNCH_COLOR },
  { id: "other", label: "Other", emoji: "⚠️", color: null, legendColor: "#e8eef6" },
];

export const CATEGORY_BY_ID = new Map<string, Category>(CATEGORIES.map((c) => [c.id, c]));

const ALIASES: Record<string, CategoryId> = {
  earthquake: "quake",
  seismic: "quake",
  tsunami: "flood",
  flooding: "flood",
  rain: "flood",
  wildfire: "fire",
  bushfire: "fire",
  hurricane: "storm",
  cyclone: "storm",
  typhoon: "storm",
  thunderstorm: "storm",
  wind: "storm",
  twister: "tornado",
  eruption: "volcano",
  ash: "volcano",
  heatwave: "heat",
  "heat-wave": "heat",
  snow: "cold",
  winter: "cold",
  ice: "cold",
  blizzard: "cold",
  freeze: "cold",
  mudslide: "landslide",
  avalanche: "landslide",
  meteor: "fireball",
  meteorite: "fireball",
  bolide: "fireball",
  "re-entry": "reentry",
  re_entry: "reentry",
  debris: "reentry",
  rocket: "launch",
  rocket_launch: "launch",
  "rocket-launch": "launch",
  cyberattack: "cyber",
  ransomware: "cyber",
};

/** Normalize a free-form marker `type` (from the X scan or a feed) to a known category id. */
export function normalizeType(raw: unknown): CategoryId {
  const t = String(raw ?? "").trim().toLowerCase();
  if (CATEGORY_BY_ID.has(t)) return t as CategoryId;
  return ALIASES[t] ?? "other";
}

export function categoryColor(type: string, fallback: string): string {
  return CATEGORY_BY_ID.get(type)?.color ?? fallback;
}

/** Types the 2D legend shows with a fixed color (the rest follow the hazard colors already in the legend). */
export const NEW_LEGEND_TYPES: CategoryId[] = ["volcano", "fireball", "reentry", "launch"];
