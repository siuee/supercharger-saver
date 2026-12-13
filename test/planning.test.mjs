import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const asset = path => readFileSync(new URL("../public/" + path, import.meta.url), "utf8");

test("charging hub preserves four direct, usable destinations without JavaScript", () => {
  const hub = asset("index.html").split('<section class="drive-hub">')[1].split("</section>")[0];
  const paths = [...hub.matchAll(/href="\/([^"]+)"/g)].map(match => match[1]);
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
    assert.match(asset(page), /class="ridge" aria-hidden="true"/);
  }
  const css = asset("planning.css");
  const [base, motion] = css.split("@media (prefers-reduced-motion: no-preference)");
  assert.doesNotMatch(base, /animation:/);
  assert.match(motion, /animation: drive/);
  for (const [, path] of css.matchAll(/url\(\/([^)]+)\)/g)) assert.match(asset(path), /<svg/);
});
