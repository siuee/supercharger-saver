import { getIndex } from "../lib/browse.js";
import { getStationPrices } from "../lib/db.js";
import { directory } from "../lib/directory.js";
import { corridor } from "../public/route.js";
let next = 0;
export default async function trip(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  const send = (code, body) => {
    res.statusCode = code;
    res.end(JSON.stringify(body));
  };
  if (req.method !== "GET") return send(405, { error: "Use GET." });
  const q = new URL(req.url, "https://localhost").searchParams;
  const points = (q.get("points") || "").split(";");
  const type = q.get("type") || "member";
  if (
    !["member", "public", "subscription"].includes(type) ||
    points.length < 2 ||
    points.length > 7 ||
    points.some(
      (p) =>
        !/^-?\d{1,3}(?:\.\d{1,6})?,-?\d{1,2}(?:\.\d{1,6})?$/.test(p) ||
        Math.abs(+p.split(",")[0]) > 180 ||
        Math.abs(+p.split(",")[1]) > 85,
    )
  )
    return send(400, { error: "Use 2–7 valid route coordinates." });
  if (Date.now() < next)
    return send(429, { error: "Please wait a second and retry." });
  next = Date.now() + 1100;
  try {
    const url =
      (process.env.TRIP_ROUTER ||
        "https://routing.openstreetmap.de/routed-car") +
      "/route/v1/driving/" +
      points.join(";") +
      "?steps=true&overview=false&geometries=geojson&annotations=duration,distance";
    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "SuperchargerSaver/1.0 (https://supercharger-saver.vercel.app/)",
      },
      signal: AbortSignal.timeout(16000),
    });
    if (response.status === 400)
      return send(422, {
        error: "No road route found. Check the places or split the trip.",
      });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (!data.routes?.length || data.waypoints.some((p) => p.distance > 5000))
      return send(422, {
        error: "Choose locations closer to a connected road.",
      });
    const { rows } = await getIndex();
    const route = corridor(data.routes[0].legs, rows, 35);
    if (route.stops.length > 1800)
      return send(422, {
        error:
          "Too many stations for one request. Split the trip into shorter legs.",
      });
    const ids = new Set(route.stops.map((s) => s.id)),
      catalog = rows.filter((r) => ids.has(r.id)),
      stations = [];
    for (let i = 0; i < catalog.length; i += 300) {
      const batch = catalog.slice(i, i + 300),
        prices = await getStationPrices(batch.map((s) => s.id));
      for (const s of directory(batch, prices))
        stations.push({
          id: s.id,
          name: s.name,
          lat: s.lat,
          lng: s.lng,
          power: prices.get(s.id)?.power || null,
          book: s.books[type] || null,
        });
    }
    const stride = Math.ceil(route.line.length / 5000);
    route.line = route.line.filter(
      (_, i, a) => i % stride === 0 || i === a.length - 1,
    );
    send(200, { ...route, stations });
  } catch {
    send(503, {
      error:
        "Route or station data unavailable. Try a shorter trip or retry later.",
    });
  }
}
