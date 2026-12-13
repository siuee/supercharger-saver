import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { worldPage } from "../lib/render.js";
test("same brand and primary navigation across all page types", () => {
  const header = (f) =>
    readFileSync(f, "utf8")
      .match(/<header class="site-header">.*?<\/header>/s)[0]
      .replace(' aria-current="page"', "");
  for (const f of [
    "lib/places.js",
    "views/world.html",
    "public/trip.html",
    ...["cheapest-time", "charging-cost", "reading-rates"].map(
      (name) => "public/guides/" + name + ".html",
    ),
  ])
    assert.equal(header(f), header("public/index.html"));
});
test("each worldwide result keeps its own details, map and verification actions", () => {
  const rows = ["1", "2", "3"].map((id) => ({
    id,
    name: "Site " + id,
    lat: 31,
    lng: -97,
    books: {},
  }));
  const html = worldPage(
    { countries: [], offset: 0, count: 3, page: 1, total: 3, show: "all" },
    rows,
  );
  for (const { id } of rows) {
    assert.ok(html.includes('href="/station/' + id + '"'));
    assert.ok(html.includes("&amp;station=" + id + '"'));
  }
  assert.equal(html.split("Verify on Tesla").length - 1, 3);
});
