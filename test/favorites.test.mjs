import test from "node:test";
import assert from "node:assert/strict";
import {
  favoriteRecord,
  readFavorites,
  saveControl,
} from "../public/favorite-data.js";
const site = {
  id: "network:nrel:225056",
  name: "Example",
  address: "Irving",
  lat: 32.83,
  lng: -96.94,
};
test("saved stations exclude rates, search and driver coordinates", () => {
  const record = favoriteRecord({
    ...site,
    rates: { min: 1 },
    search: "city",
    center: { lat: 1, lng: 2 },
  });
  assert.deepEqual(record, site);
  assert.deepEqual(readFavorites(JSON.stringify([record])), [site]);
});
test("malformed or invalid favorites do not break the page", () => {
  for (const raw of ["null", "bad", "{}", "[null]"])
    assert.deepEqual(readFavorites(raw), []);
  assert.deepEqual(
    readFavorites(JSON.stringify([{ ...site, lat: 91 }, site])),
    [site],
  );
  assert.equal(saveControl({ ...site, id: null }), "");
});
test("network label is safe in HTML and keyed separately from Tesla", () => {
  const network = 'Sample "<b>EV</b>"';
  const html = saveControl({ ...site, network });
  assert.ok(!html.includes("<b>"));
  const record = JSON.parse(decodeURIComponent(html.split('"')[1]));
  assert.equal(record.name, network);
  assert.equal(record.id, site.id);
});
