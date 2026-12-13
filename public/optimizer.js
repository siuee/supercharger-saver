import { ageLabel, minuteAt, rateAt } from "./logic.js";
export function candidates(data, options) {
  const stations = new Map(data.stations.map((s) => [s.id, s]));
  return data.stops
    .map((stop) => {
      const site = stations.get(stop.id);
      const b = site.book,
        age = ageLabel(b?.updated);
      const usable =
        b &&
        !b.reference &&
        b.schedule?.length &&
        (age === "recent" || (options.saved && age !== "missing"));
      return {
        ...site,
        ...stop,
        book: usable ? b : null,
        saved: usable && age !== "recent",
      };
    })
    .filter(
      (s) => options.pins.includes(s.key) || s.off <= options.width * 1.25,
    );
}
const chargeTime = (from, to, kw, capacity) => {
  const fast = Math.min(kw, 120),
    slow = Math.min(kw, 55),
    knee = 0.65 * capacity;
  return (
    5 +
    60 *
      (Math.max(0, Math.min(to, knee) - from) / fast +
        Math.max(0, to - Math.max(from, knee)) / slow)
  );
};
export function plan(data, rows, opt, departure) {
  const cap = opt.battery,
    buffer = (cap * opt.reserve) / 100,
    max = (cap * opt.limit) / 100,
    consumption = (opt.wh / 1000) * (opt.winter ? 1.2 : 1);
  if (
    opt.start < opt.reserve ||
    opt.limit <= opt.reserve ||
    !consumption ||
    !cap
  )
    return null;
  const route = [
    { km: 0, minutes: 0, off: 0 },
    ...rows,
    { km: data.km, minutes: data.minutes, off: 0 },
  ];
  const states = route.map(() => []);
  states[0].push({
    energy: (cap * opt.start) / 100,
    cost: 0,
    unknown: 0,
    time: 0,
    extra: 0,
    prev: null,
  });
  const compare = opt.fast
    ? (a, b) => a.time - b.time || a.unknown - b.unknown || a.cost - b.cost
    : (a, b) => a.unknown - b.unknown || a.cost - b.cost || a.time - b.time;
  // Keep several distinct charge levels at each stop to bound long-trip work.
  const keep = (list, label) => {
    const bucket = Math.round((label.energy / cap) * 20);
    const index = list.findIndex((x) => x.bucket === bucket);
    if (index >= 0 && compare(list[index], label) <= 0) return;
    label.bucket = bucket;
    if (index >= 0) list[index] = label;
    else list.push(label);
  };
  for (let i = 0; i < route.length - 1; i++) {
    const s = route[i];
    for (const state of states[i]) {
      const arrival = departure + state.time * 60000;
      const rate = s.book
        ? rateAt(s.book.schedule, minuteAt(new Date(arrival), s.book.zone))
        : null;
      for (let j = i + 1; j < route.length; j++) {
        const next = route[j],
          delta = next.km - s.km;
        if (delta * consumption + buffer > Math.max(max, state.energy) + 1e-8)
          break;
        const detour = s.off + next.off,
          need = (delta + detour) * consumption;
        const duration = next.minutes - s.minutes + detour * 1.5;
        const minAdded =
          i && !opt.pins.includes(s.key)
            ? (cap * (opt.minCharge || 0)) / 100
            : 0;
        const minimum = Math.max(state.energy + minAdded, need + buffer);
        const levels =
          i === 0
            ? [state.energy]
            : [minimum, state.energy + cap * 0.1, cap * 0.65, max];
        for (const level of levels) {
          if (level + 1e-8 < minimum || (i && level > max + 1e-8)) continue;
          const add = level - state.energy;
          if (i && add < 0.001) continue;
          const wait = i
            ? chargeTime(state.energy, level, s.power || 100, cap)
            : 0;
          keep(states[j], {
            energy: level - need,
            cost: state.cost + (rate ?? 0) * add,
            unknown: state.unknown + (rate == null ? add : 0),
            time: state.time + duration + wait,
            extra: state.extra + detour,
            prev: state,
            stop: i
              ? {
                  site: s,
                  arrival,
                  rate,
                  add,
                  wait,
                  before: state.energy,
                  after: level,
                }
              : null,
          });
        }
        if (opt.pins.includes(next.key)) break;
      }
    }
  }
  const winner = states.at(-1).sort(compare)[0];
  if (!winner) return null;
  const stops = [];
  for (let node = winner; node; node = node.prev)
    if (node.stop) stops.unshift(node.stop);
  return {
    cost: winner.cost,
    unknown: winner.unknown,
    time: winner.time,
    extra: winner.extra,
    energy: winner.energy,
    stops,
    departure,
  };
}
