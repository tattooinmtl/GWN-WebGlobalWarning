const FALLBACK_CITY = "Montreal";
const FALLBACK_REGION = "QC";
export const FALLBACK_LABEL = `${FALLBACK_CITY}, ${FALLBACK_REGION}`;

export type VisitorPlace = {
  city: string;
  label: string;
  source: "vercel-geo" | "ip" | "fallback";
};

function decodeHeader(value: string | null): string {
  if (!value) return "";
  try {
    return decodeURIComponent(value.replace(/\+/g, " ")).trim();
  } catch {
    return value.trim();
  }
}

/** Keep letters (including accents), numbers, and ordinary place punctuation. */
export function sanitizePlacePart(value: string): string {
  return value
    .replace(/[^\p{L}\p{N} .,'()\-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function formatPlaceLabel(city: string, region?: string, country?: string): string {
  const cleanCity = sanitizePlacePart(city);
  if (!cleanCity) return FALLBACK_LABEL;
  const place = sanitizePlacePart(region || country || "");
  return place ? `${cleanCity}, ${place}` : cleanCity;
}

function clientIp(request: Request): string | null {
  const raw =
    request.headers.get("x-forwarded-for") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-vercel-forwarded-for") ||
    "";
  const ip = raw.split(",")[0]?.trim() ?? "";
  if (!ip) return null;
  if (ip === "::1" || ip === "127.0.0.1" || ip.startsWith("127.")) return null;
  return ip;
}

async function placeFromIp(ip: string | null): Promise<VisitorPlace | null> {
  const url = ip ? `https://ipwho.is/${encodeURIComponent(ip)}` : "https://ipwho.is/";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      success?: boolean;
      city?: string;
      region_code?: string;
      region?: string;
      country_code?: string;
    };
    if (!body.success || !body.city) return null;
    const label = formatPlaceLabel(body.city, body.region_code || body.region, body.country_code);
    const city = sanitizePlacePart(body.city);
    if (!city) return null;
    return { city, label, source: "ip" };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function visitorPlaceFromRequest(request: Request): Promise<VisitorPlace> {
  const headers = request.headers;
  const city = sanitizePlacePart(decodeHeader(headers.get("x-vercel-ip-city")));
  if (city) {
    const region = decodeHeader(headers.get("x-vercel-ip-country-region"));
    const country = decodeHeader(headers.get("x-vercel-ip-country"));
    return { city, label: formatPlaceLabel(city, region, country), source: "vercel-geo" };
  }
  const fromIp = await placeFromIp(clientIp(request));
  if (fromIp) return fromIp;
  return { city: FALLBACK_CITY, label: FALLBACK_LABEL, source: "fallback" };
}
