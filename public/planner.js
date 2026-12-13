export function energyFor(capacity, from, to) {
  if (
    ![capacity, from, to].every(Number.isFinite) ||
    capacity <= 0 ||
    capacity > 200 ||
    from < 0 ||
    to > 100 ||
    to <= from
  )
    return null;
  const energy = Math.round((capacity * (to - from)) / 10) / 10;
  return energy >= 1 ? energy : null;
}
export function trip(row, kwh, options = {}) {
  const { e, d, power } = row;
  if (!e) return null;
  const { factor = 1.25, mph = 30, efficiency = 0.28, kw = 90 } = options;
  const miles = options.roadMiles ?? d * factor;
  const minutes = options.roadTime ?? Math.ceil((miles / mph) * 60);
  const duration = Math.ceil((kwh / Math.min(power || kw, kw)) * 60);
  const window = e.windows.findLast((w) => w.offset <= minutes);
  if (!window || minutes >= 1440) return null;
  const end = e.windows.find((w) => w.offset > minutes)?.offset ?? 1440;
  const rate = window.rate;
  const drive = miles * efficiency * rate;
  return {
    minutes,
    miles,
    duration,
    rate,
    drive,
    total: kwh * rate + drive,
    crosses: minutes + duration > end,
  };
}
export function valueOrder(a, b) {
  if (!a.trip || !b.trip) return (a.trip ? -1 : b.trip ? 1 : 0) || a.d - b.d;
  return (
    a.p.currency.localeCompare(b.p.currency) ||
    a.trip.total - b.trip.total ||
    a.trip.minutes + a.trip.duration - (b.trip.minutes + b.trip.duration) ||
    a.d - b.d ||
    String(a.id).localeCompare(String(b.id))
  );
}
export function savingsSummary(entries) {
  const groups = new Map();
  for (const { month, currency, kwh, rate, baseline } of entries) {
    const key = month + " · " + currency;
    const item = groups.get(key) || {
      count: 0,
      energy: 0,
      cost: 0,
      saved: 0,
      currency,
    };
    item.count++;
    item.energy += kwh;
    item.cost += rate * kwh;
    item.saved += (baseline - rate) * kwh;
    groups.set(key, item);
  }
  return [...groups].sort(([a], [b]) => b.localeCompare(a));
}
