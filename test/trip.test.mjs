import test from "node:test";
import assert from "node:assert/strict";
import { plan, candidates } from "../public/optimizer.js";
import { corridor, parseTrip } from "../public/route.js";
const opts = {
  battery: 80,
  wh: 200,
  start: 80,
  reserve: 10,
  limit: 80,
  pins: [],
  width: 15,
};
const data = { km: 400, minutes: 240 };
const site = (km, rate) => ({
  key: String(km),
  km,
  minutes: km * 0.6,
  off: 0,
  power: 100,
  book: {
    zone: "UTC",
    currency: "USD",
    updated: new Date().toISOString(),
    schedule: [{ from: "00:00", to: "24:00", rate }],
  },
});
const a = site(150, 0.4),
  b = site(200, 0.2);
test("route grammar keeps ordered intermediate stops", () => {
  assert.deepEqual(parseTrip("New York to Albany via Troy"), [
    "New York",
    "Troy",
    "Albany",
  ]);
  assert.deepEqual(parseTrip("A → B"), ["A", "B"]);
  assert.equal(parseTrip("A"), null);
});
test("round trip keeps both passes by each station", () => {
  const leg = (from, to) => ({
    distance: 100000,
    duration: 3600,
    steps: [
      {
        geometry: {
          coordinates: [
            [from, 0],
            [to, 0],
          ],
        },
      },
    ],
  });
  const r = corridor(
    [leg(0, 1), leg(1, 0)],
    [
      { id: "near", lat: 0.01, lng: 0.25 },
      { id: "far", lat: 2, lng: 0.25 },
    ],
    15,
  );
  assert.deepEqual(
    r.stops.map((s) => s.km),
    [25, 175],
  );
});
test("cost honors the reserve and required stops", () => {
  const p = plan(data, [a, b], opts, 0);
  assert.equal(p.stops[0].site.key, b.key);
  assert.equal(p.cost, 24 * 0.2);
  assert.equal(p.energy, 8);
  assert.equal(
    plan(data, [a, b], { ...opts, pins: [a.key] }, 0).stops[0].site.key,
    a.key,
  );
  assert.equal(plan(data, [], opts, 0), null);
  assert.equal(plan({ ...data, km: 100 }, [], opts, 0).stops.length, 0);
});
test("winter, detours and unavailable prices affect estimates", () => {
  const r = plan(
    data,
    [{ ...b, off: 2, book: null }],
    { ...opts, winter: true },
    0,
  );
  assert.ok(r.unknown > 40);
  assert.equal(r.extra, 4);
  assert.equal(
    plan(data, [{ ...b, off: 2, book: null }, site(225, 0.6)], opts, 0).unknown,
    0,
  );
});
test("arrival uses station time across midnight, expiry and opt-in", () => {
  const s = site(200, 0.2);
  s.book.schedule = [
    { from: "00:00", to: "02:00", rate: 0.1 },
    { from: "02:00", to: "24:00", rate: 0.3 },
  ];
  assert.equal(plan(data, [s], opts, 0).stops[0].rate, 0.3);
  assert.equal(plan(data, [s], opts, 23 * 3600000).stops[0].rate, 0.1);
  s.book.updated = new Date(Date.now() - 3 * 86400000).toISOString();
  const d = {
    stations: [{ id: "1", book: s.book }],
    stops: [{ id: "1", off: 0 }],
  };
  assert.equal(candidates(d, opts)[0].book, null);
  assert.equal(candidates(d, { ...opts, saved: true })[0].book, s.book);
});
test("least time can skip slower charging", () => {
  const slow = { ...a, power: 20 };
  assert.equal(
    plan(data, [slow, site(210, 0.7)], { ...opts, fast: true }, 0).stops[0].site
      .key,
    "210",
  );
});

test("slow first road segment changes the arrival tariff", () => {
  const leg = {
    distance: 400000,
    duration: 14400,
    annotation: { duration: [9000, 5400], distance: [200000, 200000] },
    steps: [
      {
        distance: 400000,
        duration: 14400,
        geometry: {
          coordinates: [
            [0, 0],
            [2, 0],
            [4, 0],
          ],
        },
      },
    ],
  };
  const result = corridor([leg], [{ id: "mid", lat: 0, lng: 2 }], 15);
  assert.equal(result.stops[0].minutes, 150);
  const middle = { ...site(200, 0.1), ...result.stops[0] };
  middle.book.schedule = [
    { from: "00:00", to: "02:30", rate: 0.1 },
    { from: "02:30", to: "24:00", rate: 0.4 },
  ];
  assert.equal(plan(result, [middle], opts, 0).stops[0].rate, 0.4);
});
test("minimum top-up skips tiny sessions but respects a forced charger", () => {
  const short = { km: 285, minutes: 180 },
    mid = site(200, 0.25);
  assert.equal(plan(short, [mid], opts, 0).stops[0].add, 1);
  assert.equal(
    plan(short, [mid], { ...opts, minCharge: 10 }, 0).stops[0].add,
    8,
  );
  assert.equal(
    plan(short, [mid], { ...opts, minCharge: 10, pins: [mid.key] }, 0).stops[0]
      .add,
    1,
  );
});
