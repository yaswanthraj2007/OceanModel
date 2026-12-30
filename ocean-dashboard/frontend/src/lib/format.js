export const NOT_AVAILABLE = "Not available in this file";

export const fmtLat = (v, digits = 2) => `${Math.abs(v).toFixed(digits)}° ${v < 0 ? "S" : "N"}`;
export const fmtLon = (v, digits = 2) => {
  const lon = ((((v + 180) % 360) + 360) % 360) - 180;     // files may count 0–360
  return `${Math.abs(lon).toFixed(digits)}° ${lon < 0 ? "W" : "E"}`;
};
export const fmtPoint = (p) => `${fmtLat(p.lat)}, ${fmtLon(p.lon)}`;
export const fmtDepth = (m) => `${m.toLocaleString("en", { maximumFractionDigits: m < 100 ? 1 : 0 })} m`;

// "2026-12-21T00:00" -> "21 December 2026", with the time only when it is not midnight
export function fmtDate(iso) {
  const d = new Date(`${iso}Z`);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return iso.endsWith("T00:00") ? day : `${day}, ${iso.slice(11, 16)} UTC`;
}

// Text typed by a person -> number, or null. A comma is accepted as the decimal sign.
export function readNumber(text) {
  const t = text.trim().replace(",", ".").replace("−", "-");
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}
// The same for "14.5", "-14.5", "14.5 S" or "14.5° S".
export function readAngle(text, positive, negative) {
  const m = text.trim().toUpperCase().match(/^(.*?)\s*°?\s*([NSEW]?)$/);
  const n = readNumber(m[1]);
  if (n == null || !m[2]) return n;
  if (m[2] !== positive && m[2] !== negative) return null;
  if (n < 0) return null;       // "-14.5 S" could mean either side
  return m[2] === negative ? -n : n;
}

export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
