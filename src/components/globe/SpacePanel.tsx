import { useMemo } from "react";
import type { Launch } from "@/lib/space/ll2";
import type { Asteroid } from "@/lib/space/types";
import { ASTEROID_COLOR } from "@/lib/markers/categories";

export const SPACEX_RANGES = [
  { id: "1d", label: "1 day", ms: 86400_000 },
  { id: "15d", label: "15 days", ms: 15 * 86400_000 },
  { id: "30d", label: "30 days", ms: 30 * 86400_000 },
  { id: "6m", label: "6 months", ms: 182.5 * 86400_000 },
  { id: "1y", label: "1 year", ms: 365.25 * 86400_000 },
  { id: "5y", label: "5 years", ms: 5 * 365.25 * 86400_000 },
  { id: "10y", label: "10 years", ms: 10 * 365.25 * 86400_000 },
] as const;
export type SpaceXRangeId = (typeof SPACEX_RANGES)[number]["id"];

export function formatTorontoShort(iso: string, withTime = true): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", timeZoneName: "short" } : {}),
  }).format(new Date(t));
}

/** "T-02:13:05" before liftoff, "T+00:05:12" after. */
export function countdown(netIso: string, now: number): string {
  const ms = Date.parse(netIso) - now;
  if (!Number.isFinite(ms) || !now) return "";
  const s = Math.floor(Math.abs(ms) / 1000);
  const d = Math.floor(s / 86400);
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `T${ms > 0 ? "-" : "+"}${d ? `${d}d ` : ""}${hh}:${mm}:${ss}`;
}

export function landingText(l: Launch): { text: string; tone: "ok" | "bad" | "muted" } {
  const b = l.landings[0];
  if (!b) return { text: "No booster data", tone: "muted" };
  if (!b.attempt) return { text: b.type === "EXP" || /expend/i.test(b.typeName ?? "") ? "Booster expended" : "No landing attempt", tone: "muted" };
  const where = b.abbrev ?? b.location ?? b.typeName ?? "landing";
  if (b.success === true) return { text: `Landed · ${where}`, tone: "ok" };
  if (b.success === false) return { text: `Landing failed · ${where}`, tone: "bad" };
  return { text: `Landing planned · ${where}`, tone: "muted" };
}

function shortVehicle(v: string): string {
  return v.replace(/ Block \d+$/i, "");
}

function statusTone(status: string): string {
  if (status === "Success") return "text-[#3ddc84]";
  if (/Failure/.test(status)) return "text-crimson";
  return "text-muted";
}

export function SpaceXSection(props: {
  past: Launch[];
  upcoming: Launch[];
  now: number;
  range: SpaceXRangeId;
  onRange: (id: SpaceXRangeId) => void;
  selectedId: string | null;
  onPick: (l: Launch) => void;
  loading: boolean;
  note: string | null;
}) {
  const { past, upcoming, now, range } = props;
  const ms = SPACEX_RANGES.find((r) => r.id === range)?.ms ?? 30 * 86400_000;
  const list = useMemo(() => past.filter((l) => now - Date.parse(l.net) <= ms && Date.parse(l.net) <= now), [past, now, ms]);
  const pinned = upcoming.slice(0, 2);
  return (
    <div className="space-y-2">
      {pinned.map((l) => (
        <button
          key={l.id}
          type="button"
          onClick={() => props.onPick(l)}
          className={`w-full rounded-md border px-2 py-1.5 text-left text-xs hover:bg-panel-2 ${props.selectedId === l.id ? "border-cream" : "border-[#ff2d2d]/70"}`}
        >
          <span className="flex items-center gap-1.5">
            <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" aria-hidden>
              <path d="M2 3h12L8 14z" fill="#ff2d2d" stroke="#fff" strokeWidth="1" />
            </svg>
            <span className="font-semibold">{Date.parse(l.net) - now < 86400_000 && Date.parse(l.net) > now - 86400_000 ? "Launch day" : "Next launch"}</span>
            <span className="ml-auto font-mono text-cream">{countdown(l.net, now)}</span>
          </span>
          <span className="mt-0.5 block truncate">
            {shortVehicle(l.vehicle)} · {l.mission || l.name}
          </span>
          <span className="block truncate text-[10px] text-muted">
            {formatTorontoShort(l.net)} · {l.pad.name} · {l.statusName}
          </span>
        </button>
      ))}
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Past SpaceX launches range">
        {SPACEX_RANGES.map((r) => (
          <button
            key={r.id}
            type="button"
            role="radio"
            aria-checked={range === r.id}
            onClick={() => props.onRange(r.id)}
            className={`rounded-md border px-2 py-1 text-xs ${range === r.id ? "border-fire bg-fire/20 text-cream" : "border-line text-muted"}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      <p className="text-[10px] text-muted">
        {props.loading ? "Loading launch history…" : `${list.length} SpaceX launch${list.length === 1 ? "" : "es"}`} · tap one to replay its path
        (approx.)
        {props.note ? ` · ${props.note}` : ""}
      </p>
      <ul className="max-h-72 space-y-0.5 overflow-y-auto overscroll-contain rounded-md border border-line p-1">
        {list.length === 0 && !props.loading && <li className="px-1 py-2 text-xs text-muted">No SpaceX launches in this range.</li>}
        {list.map((l) => {
          const land = landingText(l);
          return (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => props.onPick(l)}
                className={`grid w-full grid-cols-[4.6rem_1fr] gap-x-2 rounded px-1.5 py-1 text-left text-xs hover:bg-panel-2 ${props.selectedId === l.id ? "bg-panel-2" : ""}`}
              >
                <span className="font-mono text-[10px] leading-4 text-muted">{formatTorontoShort(l.net, false)}</span>
                <span className="min-w-0">
                  <span className="block truncate">
                    <span className="font-semibold">{shortVehicle(l.vehicle)}</span> · {l.mission || l.name}
                  </span>
                  <span className="block truncate text-[10px] text-muted">
                    {l.pad.name}
                    {" · "}
                    <span className={land.tone === "ok" ? "text-[#3ddc84]" : land.tone === "bad" ? "text-crimson" : ""}>{land.text}</span>
                    {l.status !== "Success" ? <span className={statusTone(l.status)}> · {l.statusName}</span> : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function AsteroidSection({ list, now }: { list: Asteroid[]; now: number }) {
  if (!list.length) return <p className="text-xs text-muted">No close approaches listed for the next 30 days.</p>;
  return (
    <div>
      <p className="mb-1 text-[10px] text-muted">
        Passes within 0.05 au (≈19.5 Moon distances), next 30 days. These never touch a spot on Earth, so they are listed
        here instead of pinned on the globe. 1 LD = Earth–Moon distance.
      </p>
      <ul className="max-h-56 space-y-0.5 overflow-y-auto overscroll-contain">
        {list.map((a) => (
          <li key={`${a.des}-${a.time}`}>
            <a
              href={a.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-start gap-2 rounded px-1.5 py-1 text-xs hover:bg-panel-2"
            >
              <span className="mt-1 size-2 shrink-0 rounded-full" style={{ background: ASTEROID_COLOR }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  <span className="font-semibold">{a.name}</span> · {a.distLd} LD
                </span>
                <span className="block truncate text-[10px] text-muted">
                  {formatTorontoShort(a.time)}
                  {Date.parse(a.time) > now ? "" : " (passed)"} · {a.distKm.toLocaleString()} km · {a.vKms} km/s
                  {a.sizeM ? ` · ~${a.sizeM[0]}–${a.sizeM[1]} m` : ""}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
