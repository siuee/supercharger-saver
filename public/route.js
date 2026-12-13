export function parseTrip(text) {
  const [ends, ...via] = text.trim().split(/\s+(?:via|über)\s+/i);
  const pair = ends.split(/\s*(?:→|->)\s*|\s+(?:to|naar|nach|vers|-)\s+/i);
  if (pair.length !== 2 || [...pair, ...via].some((x) => !x.trim()))
    return null;
  return [pair[0], ...via.flatMap((x) => x.split(";")), pair[1]].map((x) =>
    x.trim(),
  );
}
// Project a station on each leg separately so a return journey can revisit it.
export function corridor(legs, rows, width) {
  const stops = [],
    line = [];
  let km = 0,
    minutes = 0;
  for (const [legIndex, leg] of legs.entries()) {
    const segments = [];
    let time = 0,
      meters = 0,
      offset = 0;
    for (const step of leg.steps) {
      const points = step.geometry.coordinates;
      const start = segments.length;
      let length = 0,
        seconds = 0,
        distance = 0;
      for (const [i, [lng, lat]] of points.entries()) {
        const last = line.at(-1);
        if (!last || last[0] !== lat || last[1] !== lng) line.push([lat, lng]);
        if (!i) continue;
        const [x, y] = points[i - 1];
        const scale = Math.cos((lat * Math.PI) / 180);
        const dx = (lng - x) * scale,
          dy = lat - y,
          size = Math.hypot(dx, dy);
        const dt = leg.annotation?.duration?.[offset] || 0;
        const dm = leg.annotation?.distance?.[offset] || 0;
        offset++;
        if (!size) continue;
        segments.push({ x, y, dx, dy, scale, size, dt, dm });
        seconds += dt;
        distance += dm;
        length += size;
      }
      // Include turn penalties in the time budget of the corresponding step.
      const stepTime = step.duration ?? leg.duration,
        stepDistance = step.distance ?? leg.distance;
      for (let i = start; i < segments.length; i++) {
        const seg = segments[i];
        seg.time = time;
        seg.meters = meters;
        seg.dt = stepTime * (seconds ? seg.dt / seconds : seg.size / length);
        seg.dm =
          stepDistance * (distance ? seg.dm / distance : seg.size / length);
        time += seg.dt;
        meters += seg.dm;
      }
    }
    if (!meters || !time) continue;
    const buckets = new Map();
    for (const seg of segments) {
      const a = Math.floor((Math.min(seg.y, seg.y + seg.dy) - 0.33) * 2),
        b = Math.floor((Math.max(seg.y, seg.y + seg.dy) + 0.33) * 2);
      for (let j = a; j <= b; j++) {
        if (!buckets.has(j)) buckets.set(j, []);
        buckets.get(j).push(seg);
      }
    }
    for (const row of rows) {
      let off = Infinity,
        ratio,
        timeRatio;
      for (const s of buckets.get(Math.floor(row.lat * 2)) || []) {
        const x = (row.lng - s.x) * s.scale,
          y = row.lat - s.y;
        if (Math.abs(x) > Math.abs(s.dx) + 0.33) continue;
        const t = Math.max(
          0,
          Math.min(1, (x * s.dx + y * s.dy) / (s.size * s.size)),
        );
        const d = 111.2 * Math.hypot(x - t * s.dx, y - t * s.dy);
        if (d < off) {
          off = d;
          ratio = (s.meters + t * s.dm) / meters;
          timeRatio = (s.time + t * s.dt) / time;
        }
      }
      if (off <= width)
        stops.push({
          id: row.id,
          key: legIndex + ":" + row.id,
          km: km + (ratio * leg.distance) / 1000,
          minutes: minutes + (timeRatio * leg.duration) / 60,
          off: off * 1.25,
        });
    }
    km += leg.distance / 1000;
    minutes += leg.duration / 60;
  }
  if (!km || km > 12000 || !Number.isFinite(minutes))
    throw Error("Unsupported distance");
  return { km, minutes, line, stops: stops.sort((a, b) => a.km - b.km) };
}
