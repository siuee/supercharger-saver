export function distance(a, b) {
  const r = Math.PI / 180;
  const dlat = (b.lat - a.lat) * r,
    dlng = (b.lng - a.lng) * r;
  return (
    3958.7613 *
    2 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(dlat / 2) ** 2 +
            Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dlng / 2) ** 2,
        ),
      ),
    )
  );
}
const formatters = new Map();
export function minuteAt(date, zone) {
  if (!formatters.has(zone))
    formatters.set(
      zone,
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    );
  const p = formatters.get(zone).formatToParts(date);
  return (
    Number(p.find((x) => x.type === "hour").value) * 60 +
    Number(p.find((x) => x.type === "minute").value)
  );
}
export function parseTime(t) {
  if (!/^\d\d:\d\d$/.test(t)) return NaN;
  const [h, m] = t.split(":").map(Number);
  return h <= 24 && m < 60 && (h !== 24 || m === 0) ? h * 60 + m : NaN;
}
const currencies = new Set(Intl.supportedValuesOf("currency"));
export function validateSchedule(rows, currency = "USD") {
  if (!currencies.has(currency)) throw Error("Unknown currency");
  const limit = currency === "USD" ? 10 : 1000000;
  if (!rows.length) throw Error("Add at least one price window.");
  const slots = new Uint8Array(1440);
  for (const w of rows) {
    const a = parseTime(w.from),
      b = parseTime(w.to);
    if (
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      a === 1440 ||
      a === b ||
      !Number.isFinite(w.rate) ||
      w.rate < 0 ||
      w.rate > limit
    )
      throw Error(
        "Use valid times and prices within the supported currency range per kWh. Use 24:00 for the end of the day.",
      );
    for (let m = 0; m < 1440; m++) {
      if (a < b ? m >= a && m < b : m >= a || m < b) slots[m]++;
    }
  }
  if (slots.some((n) => n !== 1))
    throw Error("Windows must cover all 24 hours without gaps or overlaps.");
  return rows;
}
export function rateAt(schedule, m) {
  return (
    schedule.find((w) => {
      const a = parseTime(w.from),
        b = parseTime(w.to);
      return a < b ? m >= a && m < b : m >= a || m < b;
    })?.rate ?? null
  );
}
// Share local-minute lookups across stations in a zone, including DST transitions.
const clocks = new Map();
function localMinutes(zone, now, length) {
  const key = zone + "|" + Math.floor(now.getTime() / 60000) + "|" + length;
  if (!clocks.has(key)) {
    if (clocks.size >= 32) clocks.clear();
    clocks.set(
      key,
      Array.from({ length }, (_, i) =>
        minuteAt(new Date(now.getTime() + i * 60000), zone),
      ),
    );
  }
  return clocks.get(key);
}
export function evaluate(pricing, now = new Date(), hours = 24) {
  if (!pricing?.schedule?.length || !pricing.zone) return null;
  try {
    validateSchedule(pricing.schedule, pricing.currency);
    const minutes = localMinutes(pricing.zone, now, hours * 60);
    const current = rateAt(pricing.schedule, minutes[0]);
    let low = Infinity,
      start = null;
    const points = [],
      windows = [];
    for (let i = 0; i < hours * 60; i++) {
      const rate = rateAt(pricing.schedule, minutes[i]);
      if (windows.at(-1)?.rate !== rate) windows.push({ offset: i, rate });
      if (rate !== null && rate < low) {
        low = rate;
        start = new Date(now.getTime() + i * 60000);
      }
      if (i % 60 === 0) points.push(rate);
    }
    return {
      current,
      low: Number.isFinite(low) ? low : null,
      start,
      points,
      windows,
    };
  } catch {
    return null;
  }
}

// Rank the earliest occurrence of each station's minimum daily rate.
// Compare whole minutes so evaluation timing cannot break equal-time price ties.
export function compareEarliest(a, b) {
  if (!a.e || !b.e) return (a.e ? -1 : b.e ? 1 : 0) || a.d - b.d;
  if (a.p.currency !== b.p.currency)
    return a.p.currency.localeCompare(b.p.currency);
  return compareStops({ ...a, book: a.p }, { ...b, book: b.p }, "earliest");
}

export function teslaMapUrl(id) {
  const url = new URL("https://www.tesla.com/findus");
  url.searchParams.set("location", id);
  url.searchParams.set("functionType", "supercharger");
  return url.href;
}

export function ageLabel(updated, now = Date.now()) {
  const age = now - Date.parse(updated);
  if (!(age >= 0) || age >= 30 * 86400000) return "missing";
  if (age < 86400000) return "recent";
  return age <= 7 * 86400000 ? "last-known" : "historical";
}

// Recommendations use recent books only. Saved schedules may be compared
// separately or interleaved by explicit choice. Ranges have no known hour.
export function compareStops(a, b, mode, includeSaved = false) {
  const byDistance = () =>
    a.d - b.d || String(a.id).localeCompare(String(b.id));
  if (mode === "distance") return byDistance();
  const left = a.e || a.saved,
    right = b.e || b.saved;
  if (!left || !right) return (left ? -1 : right ? 1 : 0) || byDistance();
  if (!includeSaved && !!a.e !== !!b.e) return a.e ? -1 : 1;
  const currency = a.book.currency.localeCompare(b.book.currency);
  if (currency) return currency;
  if (mode === "earliest") {
    const delta =
      Math.floor(left.start.getTime() / 60000) -
      Math.floor(right.start.getTime() / 60000);
    if (delta) return delta;
  }
  const key = mode === "now" ? "current" : "low";
  return left[key] - right[key] || byDistance();
}
