import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const asset = (path) =>
  readFileSync(new URL("../public/" + path, import.meta.url), "utf8");

test("charging hub preserves four direct, usable destinations without JavaScript", () => {
  const hub = asset("index.html")
    .split('<section class="drive-hub">')[1]
    .split("</section>")[0];
  const paths = [...hub.matchAll(/href="\/([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(paths, [
    "trip.html",
    "guides/charging-cost.html",
    "guides/cheapest-time.html",
    "guides/reading-rates.html",
  ]);
  for (const path of paths) assert.match(asset(path), /<h1[ >]/);
});

test("shared planner art stays local and motion requires user preference support", () => {
  for (const page of ["index.html", "trip.html"]) {
    assert.match(asset(page), /href="\/planning.css"/);
    assert.match(
      asset(page),
      page === "index.html"
        ? /class="ridge" aria-hidden="true"/
        : /class="showcar" aria-hidden="true"/,
    );
  }
  const css = asset("planning.css");
  const [base, motion] = css.split(
    "@media (prefers-reduced-motion: no-preference)",
  );
  assert.doesNotMatch(base, /animation:/);
  assert.match(motion, /animation: drive/);
  for (const [, path] of css.matchAll(/url\(\/([^)]+)\)/g))
    assert.match(asset(path), /<svg/);
});

test("planner exposes both route priorities and matched battery limits", () => {
  const page = asset("trip.html");
  assert.match(page, /name="priority" value="cost" checked/);
  assert.match(page, /name="priority" value="time"/);
  for (const id of ["start", "level"]) {
    const input = page.match(
      new RegExp('<input [^>]*id="' + id + '"[^>]*>'),
    )[0];
    for (const setting of ['min="1"', 'max="100"', 'value="80"'])
      assert.ok(input.includes(setting));
  }
  assert.match(page, /class="launch" role="status"/);
  assert.match(asset("cockpit.css"), /@keyframes dismiss/);
});

test("standard RWD presets use rounded highway estimates and preserve the initial long range selection", () => {
  const html = asset("trip.html");
  for (const [model, km] of [
    ["3", 445],
    ["Y", 355],
  ]) {
    const wh = Math.round(60000 / km);
    assert.ok(
      html.includes(
        `<option value="60,${wh}">Model ${model} Standard</option>`,
      ),
    );
  }
  assert.match(html, /value="75,165" selected>Model 3 Long Range/);
});

import { buildRouteQuery } from "../public/trip-places.js";
test("distance preview and search preserve waypoint order, longitude first, and round trips", () => {
  const points = [
    { lat: 32.814, lng: -96.9489 },
    { lat: 31.55, lng: -97.143 },
    { lat: 30.267, lng: -97.743 },
  ];
  const path = "-96.94890,32.81400;-97.14300,31.55000;-97.74300,30.26700";
  for (const round of [false, true]) {
    const query = new URLSearchParams(buildRouteQuery(points, round, "member"));
    assert.equal(
      query.get("points"),
      round ? path + ";-96.94890,32.81400" : path,
    );
    assert.equal(query.get("type"), "member");
    assert.equal(points.length, 3);
  }
});

test("trip entry uses location fields without a separate quick plan", () => {
  const page = asset("trip.html");
  assert.doesNotMatch(page, /id="(quick|parse)"|Quick plan/);
  assert.match(page, /id="places"/);
  assert.match(page, /id="planTitle"/);
});

test("nearby and trip maps handle desktop wheel zoom at the pointer", () => {
  for (const script of ["app.js", "trip.js"]) {
    assert.match(asset(script), /L\.map\([^,]+,\s*\{\s*scrollWheelZoom:\s*true/);
  }
});
