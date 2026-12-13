import test from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../public/logic.js";
import {
  energyFor,
  trip,
  valueOrder,
  savingsSummary,
} from "../public/planner.js";
import { prepareIndex } from "../lib/browse.js";
const e = evaluate(
  {
    zone: "Asia/Kathmandu",
    currency: "NPR",
    schedule: [
      { from: "00:00", to: "05:50", rate: 30 },
      { from: "05:50", to: "05:57", rate: 15 },
      { from: "05:57", to: "24:00", rate: 40 },
    ],
  },
  new Date("2026-12-01T00:00:00Z"),
);
const row = { e, d: 2, power: 250, p: { currency: "NPR" } };
test("a seven minute low window is preserved at arrival including exact edges", () => {
  assert.deepEqual(
    e.windows.map((w) => w.offset),
    [0, 5, 12, 1095],
  );
  for (const [roadTime, price] of [
    [4, 30],
    [5, 15],
    [11, 15],
    [12, 40],
  ])
    assert.equal(trip(row, 40, { roadTime }).rate, price);
  assert.equal(trip(row, 40).crosses, true);
  assert.equal(trip(row, 40, { roadMiles: 10, roadTime: 6 }).total, 642);
  assert.equal(trip({ ...row, e: null }, 40), null);
});
test("value separates currencies and unavailable schedules", () => {
  const candidate = { ...row, trip: trip(row, 40) };
  assert.ok(valueOrder(candidate, row) < 0);
  assert.ok(
    valueOrder(candidate, {
      ...candidate,
      p: { currency: "USD" },
      trip: { total: 1 },
    }) < 0,
  );
  assert.ok(valueOrder(candidate, { ...candidate, trip: { total: 1000 } }) < 0);
});
test("vehicle estimates validate boundaries", () => {
  assert.equal(energyFor(75, 20, 80), 45);
  for (const args of [
    [75, 99, 90],
    [0, 0, 90],
    [Infinity, 0, 100],
    [75, 0, 101],
  ])
    assert.equal(energyFor(...args), null);
});
test("estimated savings separate currencies and months", () => {
  const log = {
    month: "2026-12",
    kwh: 40,
    rate: 0.19,
    baseline: 0.35,
    currency: "USD",
  };
  const groups = savingsSummary([
    log,
    log,
    { ...log, currency: "EUR" },
    { ...log, month: "2026-11" },
  ]);
  assert.equal(groups.length, 3);
  assert.equal(groups[0][1].saved.toFixed(2), "12.80");
});
test("country aliases retain station coverage", () => {
  const index = prepareIndex(
    ["USA", "United States", "Czech Republic", "Czechia"].map(
      (country, id) => ({ country, id }),
    ),
  );
  assert.deepEqual(index.countries, ["Czechia", "USA"]);
  assert.equal(index.rows.length, 4);
});
