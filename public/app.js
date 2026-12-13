import { energyFor, trip, valueOrder, savingsSummary } from "./planner.js";
import {
  distance,
  evaluate,
  compareStops,
  teslaMapUrl,
  ageLabel,
} from "/logic.js";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
let area = "",
  center = null,
  stations = [],
  sort = "now",
  limit = 15,
  request = 0;
const profile = { favorites: {}, alerts: {}, log: [] };
try {
  Object.assign(profile, JSON.parse(localStorage.getItem("saver-v2")));
} catch {}
const settings = {
  factor: 1.25,
  mph: 30,
  efficiency: 0.28,
  kw: 90,
  ...profile.settings,
};
const money = (n, c = "USD") =>
  n == null
    ? "—"
    : new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: c,
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      }).format(n);
const currentType = () => $("#rateType").value;
const zoneTime = (d, z) =>
  new Intl.DateTimeFormat(undefined, {
    hourCycle: $("#clock").value === "24" ? "h23" : "h12",
    timeZone: z,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    month: "short",
    day: "numeric",
  }).format(d);
function price(s, now) {
  const book = s.prices?.[currentType()];
  return book &&
    !book.reference &&
    ageLabel(book.updated, now.getTime()) === "recent"
    ? book
    : null;
}
function freshnessLabel(s, p) {
  return (
    (p.via === "price-api"
      ? "Kilowatt Index · "
      : p.via === "niek"
        ? "Niek · "
        : "") +
    "Checked " +
    new Date(p.updated).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  );
}
function cardRate(s) {
  const later = sort === "later" || sort === "earliest";
  const b = s.book;
  if (!b) return "<strong>—</strong><span>Price unavailable</span>";
  if (s.saved)
    return (
      "<strong>~" +
      money(later ? s.saved.low : s.saved.current, b.currency) +
      "</strong><span>Saved " +
      (later ? "low" : "for this hour") +
      " / kWh</span>"
    );
  if (s.e)
    return (
      "<strong>" +
      money(later ? s.e.low : s.e.current, b.currency) +
      "</strong><span>" +
      esc(b.currency) +
      " / kWh</span>"
    );
  const low = Math.min(...(b.range || b.schedule.map((w) => w.rate)));
  const label = b.reference
    ? "Reference low"
    : ageLabel(b.updated) === "last-known"
      ? "Last known low"
      : "Historical low";
  return (
    "<strong>" +
    money(low, b.currency) +
    "</strong><span>" +
    label +
    " / kWh</span>"
  );
}
function lastKnown(s) {
  const book = s.book;
  if (!book || (!book.reference && ageLabel(book.updated) === "recent"))
    return "";
  const rates = book.range || book.schedule.map((w) => w.rate);
  const lo = Math.min(...rates),
    hi = Math.max(...rates);
  return (
    "<b>" +
    esc(
      book.reference ||
        (ageLabel(book.updated) === "last-known" ? "Last known" : "Historical"),
    ) +
    " · " +
    money(lo, book.currency) +
    (lo === hi ? "" : " – " + money(hi, book.currency)) +
    "/kWh</b><br>" +
    '<span class="meta">' +
    esc(freshnessLabel(s, book)) +
    " · For reference</span><br>"
  );
}
function historyFor(s) {
  const book = s.book;
  if (!book || (!book.reference && ageLabel(book.updated) === "recent"))
    return "";
  if (book.reference) return lastKnown(s);
  const rows = book.schedule
    .map(
      (w) =>
        "<li>" +
        esc(w.from) +
        " – " +
        esc(w.to) +
        " · " +
        money(w.rate, book.currency) +
        "/kWh</li>",
    )
    .join("");
  return (
    "<p>" +
    (ageLabel(book.updated) === "last-known"
      ? "Last known · for reference"
      : "Historical only") +
    " · " +
    esc(freshnessLabel(s, book)) +
    " · " +
    esc(book.zone) +
    "</p><ul>" +
    rows +
    "</ul>"
  );
}
const energy = () =>
  $("#energy").checkValidity() ? Number($("#energy").value) : null;
const total = (rate, currency) =>
  energy() ? money(rate * energy(), currency) : "Enter kWh";
const dist = (m) =>
  $("#units").value === "km"
    ? (m * 1.609344).toFixed(1) + " km"
    : m.toFixed(1) + " mi";
const arrival = (offset, zone) =>
  zoneTime(new Date((Math.floor(Date.now() / 60000) + offset) * 60000), zone);
const lowTime = (s) => {
  const w = s.e.windows.find((w) => w.rate === s.e.low),
    next = s.e.windows.find((x) => x.offset > w.offset);
  return (
    (w.offset ? arrival(w.offset, s.p.zone) : "Now") +
    " – " +
    (next ? arrival(next.offset, s.p.zone) : "end of 24h view")
  );
};
function comparison(priced) {
  if (!priced.length)
    return "<p>No recent schedules in this selection. Verify any reference prices in Tesla before driving.</p>";
  if (new Set(priced.map((s) => s.p.currency)).size > 1)
    return "<p>Rates grouped by currency. No exchange rates applied.</p>";
  const winner = (key) =>
    priced.reduce((a, b) =>
      a.e[key] < b.e[key] || (a.e[key] === b.e[key] && a.d <= b.d) ? a : b,
    );
  const now = winner("current"),
    later = winner("low"),
    c = now.p.currency;
  const tile = (title, s, amount, when) =>
    '<div class="deal"><b>' +
    title +
    "</b><strong>" +
    total(amount, c) +
    "</strong><span>" +
    money(amount, c) +
    "/kWh · " +
    esc(when) +
    "</span><span>" +
    esc(s.name) +
    "</span></div>";
  const diff = now.e.current - later.e.low;
  return (
    tile("Cheapest now", now, now.e.current, dist(now.d)) +
    tile("Lowest in 24h", later, later.e.low, lowTime(later)) +
    '<div class="gain">' +
    (diff > 0
      ? "Potential savings " +
        total(diff, c) +
        " · " +
        Math.round((diff / now.e.current) * 100) +
        "%"
      : "Lowest rate available now") +
    "<small>Recent schedules · energy only at the starting rate</small></div>"
  );
}
const evaluationCache = new Map();
function cachedEvaluation(book, now) {
  if (!book?.schedule?.length || book.reference) return null;
  const key = JSON.stringify(book) + "|" + Math.floor(now.getTime() / 60000);
  if (!evaluationCache.has(key)) {
    if (evaluationCache.size > 500) evaluationCache.clear();
    evaluationCache.set(key, evaluate(book, now));
  }
  return evaluationCache.get(key);
}
const isLow = () => sort === "later" || sort === "earliest";
function ranked() {
  const amount = energy();
  const now = new Date(),
    power = Number($("#power").value),
    include = $("#includeSaved").checked;
  return stations
    .filter((s) => !power || s.power >= power)
    .map((s) => {
      const p = price(s, now),
        source = p || s.history?.[currentType()] || s.prices?.[currentType()];
      const book = ageLabel(source?.updated) === "missing" ? null : source;
      const schedule = cachedEvaluation(book, now);
      const row = {
        ...s,
        p,
        book,
        e: p ? schedule : null,
        saved: p ? null : schedule,
        d: distance(center, s),
      };
      return {
        ...row,
        trip: amount
          ? trip(row, amount, { ...settings, ...routes.get(s.id) })
          : null,
      };
    })
    .filter(
      (s) =>
        $("#fresh").value === "all" ||
        ($("#fresh").value === "recent" ? s.e : !s.e && s.book),
    )
    .sort((a, b) =>
      sort === "value" ? valueOrder(a, b) : compareStops(a, b, sort, include),
    );
}
function savedChoice(rows) {
  const saved = rows.filter((s) => s.saved);
  $(".savedChoice").hidden =
    !saved.length ||
    sort === "distance" ||
    sort === "value" ||
    $("#fresh").value !== "all";
  if (!saved.length) return;
  $("#savedHint").textContent =
    "Include " +
    saved.length +
    " older schedules in price sorting · reference only";
}
$("#includeSaved").onchange = () => {
  limit = 15;
  render();
};
let selected = "",
  lastMap = "";
const routes = new Map();
function stationCard(s, best) {
  const id = esc(s.id),
    c = s.book?.currency;
  const rate = (label, n) =>
    `<div><small>${label}</small><strong>${money(n, c)}</strong><span>${total(n, c)} estimated</span></div>`;
  const t = s.trip;
  const favourite = !!profile.favorites[s.id];
  return `<article class="card ${best ? "best" : ""}" data-station="${id}">
 ${best ? '<span class="badge">' + { now: "Cheapest now", later: "Lowest in 24h", earliest: "Earliest low", value: "Best estimated value" }[sort] + "</span>" : ""}
 <div class="row"><h3>${esc(s.name)}</h3><button data-fav="${id}" aria-label="Save ${esc(s.name)}" aria-pressed="${favourite}">${favourite ? "Saved" : "Save"}</button></div>
 <small>${esc(s.address || s.country)}</small>
 <p>${dist(s.d)} away · ${s.power ? "Up to " + Number(s.power) + " kW" : "Power unknown"} · ${s.stalls ? Number(s.stalls) + " stalls" : "Stalls unknown"}</p>
 ${
   s.e
     ? `<div class="rates">${rate("Now · " + esc(c) + "/kWh", s.e.current)}${rate("24h low · " + esc(c) + "/kWh", s.e.low)}</div>
 <p><b>${s.e.low < s.e.current ? "Wait and save " + total(s.e.current - s.e.low, c) : "At lowest rate"}</b> · ${esc(lowTime(s))}</p>
 ${t ? `<div class="travel">${routes.has(s.id) ? "Your route ·" : "Estimated"} ${dist(t.miles)} drive · ${t.minutes} min to arrive · ${money(t.rate, c)}/kWh on arrival<br><b>${money(t.total, c)} with travel</b> · ~${t.duration} min charging${t.crosses ? " · Rate may change during charge" : ""}</div>` : ""}
 <small>Recent · ${esc(freshnessLabel(s, s.p))}</small>`
     : `<div class="reference">${cardRate(s)}<p>${lastKnown(s)}Verify before travel · <a href="${esc(teslaMapUrl(s.teslaId || s.id))}" target="_blank" rel="noreferrer">Check Tesla</a></p></div>`
 }
 <div class="actions"><a class="primary" href="https://www.google.com/maps/dir/?api=1&amp;destination=${Number(s.lat)},${Number(s.lng)}" target="_blank" rel="noreferrer">Directions</a><button data-id="${id}">Price schedule</button><button data-pin="${id}">Map</button></div></article>`;
}
function patchCards(a, best) {
  const root = $("#cards"),
    focus = document.activeElement;
  const old = new Map(
    [...root.children]
      .filter((el) => el.dataset.station)
      .map((el) => [el.dataset.station, el]),
  );
  if (a.length && !old.size) root.replaceChildren();
  const active = focus.closest("[data-station]")?.dataset.station;
  const attr = ["data-id", "data-pin", "data-fav", "href"].find((k) =>
    focus.hasAttribute(k),
  );
  const top = focus.getBoundingClientRect().top;
  a.slice(0, limit).forEach((s, i) => {
    const html = stationCard(s, best === s);
    let el = old.get(String(s.id));
    if (el?.source !== html) {
      const template = document.createElement("template");
      template.innerHTML = html;
      const next = template.content.firstElementChild;
      next.source = html;
      el?.replaceWith(next);
      el = next;
    }
    old.delete(String(s.id));
    if (root.children[i] !== el)
      root.insertBefore(el, root.children[i] || null);
  });
  old.forEach((el) => el.remove());
  if (active && attr && document.activeElement !== focus) {
    const next = [...root.children]
      .find((el) => el.dataset.station === active)
      ?.querySelector("[" + attr + "]");
    if (next) {
      next.focus({ preventScroll: true });
      window.scrollBy(0, next.getBoundingClientRect().top - top);
    }
  }
  if (!a.length && !root.querySelector("#expand"))
    root.innerHTML =
      '<p>No matching stations. Increase the radius or remove filters.</p><button id="expand">Expand search</button>';
}
function render() {
  if (!center) return;
  const a = ranked();
  savedChoice(a);
  const priced = a.filter((x) => x.e),
    saved = a.filter((x) => !x.e && x.book).length;
  const best =
    sort === "distance" ||
    (sort === "value" && !priced[0]?.trip) ||
    new Set(priced.map((s) => s.p.currency)).size > 1
      ? null
      : priced[0];
  $("#count").textContent =
    a.length +
    " stops · " +
    priced.length +
    " recent · " +
    saved +
    " reference · " +
    (a.length - priced.length - saved) +
    " unavailable";
  $("#heading").textContent = "Near " + area;
  $("#filter").textContent = "Filters · " + dist(+center.radius);
  const notice = a.length ? comparison(priced) : "";
  if ($("#notice").innerHTML !== notice) $("#notice").innerHTML = notice;
  patchCards(a, best);
  $("#sortHelp").hidden = sort !== "earliest";
  $("#more").hidden = a.length <= limit;
  $("#insightTitle").textContent = "How value is estimated";
  $("#insightText").textContent =
    "One way, " +
    settings.factor +
    "× straight-line distance at " +
    dist(settings.mph) +
    "/h. Driving energy at " +
    settings.efficiency +
    " kWh/mi and your charge use the estimated arrival rate. Ties favor less time at up to " +
    settings.kw +
    " kW. No traffic, fees or charging losses. Rates can change mid-session.";
  const key = JSON.stringify([
    center,
    sort,
    currentType(),
    selected,
    a.map((s) => [s.id, s.book?.updated, pinRate(s)]),
  ]);
  if (lastMap !== key) {
    drawMap(a);
    lastMap = key;
  }
  checkAlerts(a);
}
$("#cards").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { id, pin, fav } = b.dataset;
  if (id) details(id);
  if (pin) showMap(pin);
  if (fav) {
    if (profile.favorites[fav]) delete profile.favorites[fav];
    else
      profile.favorites[fav] = stations.find((s) => String(s.id) === fav).name;
    persist();
    render();
  }
  if (b.id === "expand") {
    $("#radius").value = "100";
    $("#fresh").value = "all";
    $("#power").value = "0";
    load();
  }
};
async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Service is unavailable. Please retry.");
  return d;
}
let otherVersion = 0;
function otherRate(s) {
  const r = s.rates;
  if (!r) return "Confirm price in the network app";
  const amount = (n) =>
    new Intl.NumberFormat(undefined, {
      maximumFractionDigits: 4,
      minimumFractionDigits: 2,
    }).format(n);
  const label =
    Date.now() - Date.parse(r.checked) > 30 * 86400000
      ? "Historical "
      : "Reported ";
  return (
    label +
    esc(r.currency) +
    " " +
    amount(r.min) +
    (r.max > r.min ? "–" + amount(r.max) : "") +
    "/kWh · " +
    esc(r.checked)
  );
}
async function loadAlternatives(page = 1) {
  const version = ++otherVersion;
  if (!center || !$("#other").open) return;
  const panel = $("#alternatives");
  panel.textContent = "Finding other networks…";
  try {
    const params = new URLSearchParams({
      lat: center.lat,
      lng: center.lng,
      radius: center.radius,
      power: $("#power").value,
      page,
    });
    const result = await getJSON("/api/alternatives?" + params);
    if (version !== otherVersion) return;
    const rows = result.stations;
    if (!rows.length) {
      panel.textContent =
        "No matching public fast chargers. Try a larger radius or Any speed.";
      return;
    }
    panel.innerHTML =
      '<p class="small">' +
      ((page - 1) * 5 + 1) +
      "–" +
      ((page - 1) * 5 + rows.length) +
      " of " +
      result.total +
      " · straight-line distance</p>" +
      rows
        .map(
          (s) =>
            "<article><h3>" +
            esc(s.network) +
            " · " +
            dist(s.miles) +
            '</h3><div class="small">' +
            esc(s.address || s.name) +
            "</div>" +
            "<p>" +
            esc(s.plugs.join(" / ") || "Check connector") +
            (s.power ? " · " + Number(s.power) + " kW" : "") +
            "</p>" +
            '<div class="small">' +
            otherRate(s) +
            '</div><a href="https://www.google.com/maps/dir/?api=1&amp;destination=' +
            Number(s.lat) +
            "," +
            Number(s.lng) +
            '" target="_blank" rel="noreferrer">Directions ↗</a></article>',
        )
        .join("");
    if (result.total > 5) {
      const nav = document.createElement("div");
      nav.className = "other-pages";
      for (const delta of [-1, 1]) {
        const button = document.createElement("button");
        button.type = "button";
        button.disabled = delta < 0 ? page === 1 : page * 5 >= result.total;
        button.textContent = delta < 0 ? "← Previous" : "Next →";
        button.onclick = () => {
          loadAlternatives(page + delta);
          $("#other").scrollIntoView({ block: "start" });
        };
        nav.append(button);
      }
      panel.append(nav);
    }
  } catch {
    if (version === otherVersion)
      panel.textContent =
        "Other networks unavailable. Close and reopen to retry.";
  }
}
$("#other").ontoggle = () => loadAlternatives();
let pending = null;
async function load(target = pending || center) {
  if (!target) return;
  pending = target;
  const n = ++request,
    radius = $("#radius").value;
  $("#retry").hidden = true;
  $("#status").textContent = "Finding schedules near " + target.name + "…";
  document.body.classList.add("busy");
  const slow = setTimeout(() => {
    if (n === request) $("#status").textContent = "Still looking up schedules…";
  }, 4000);
  try {
    const d = await getJSON(
      "/api/stations?lat=" +
        target.lat +
        "&lng=" +
        target.lng +
        "&radius=" +
        radius,
    );
    if (n !== request) return;
    if (!Array.isArray(d.stations)) throw Error();
    if (target.lat !== center?.lat || target.lng !== center?.lng)
      routes.clear();
    if (target !== center || center.radius !== radius) {
      limit = 15;
      selected = "";
      $("#includeSaved").checked = false;
    }
    center = { ...target, radius };
    area = center.name;
    pending = null;
    stations = d.stations;
    $("#results").hidden = false;
    $("#first").hidden = true;
    $("#status").textContent = "";
    if (profile.remember) {
      profile.center = center;
      persist();
    }
  } catch (err) {
    if (n !== request) return;
    $("#status").textContent =
      "Could not load " +
      target.name +
      ". " +
      (center
        ? "Showing previous results for " +
          area +
          " within " +
          dist(+center.radius) +
          "."
        : "Check your connection and retry.");
    $("#retry").hidden = false;
  } finally {
    clearTimeout(slow);
    if (n === request) document.body.classList.remove("busy");
  }
  if (n === request && !pending) {
    render();
    loadAlternatives();
  }
}
$("#retry").onclick = () => load();
const input = $("#location"),
  suggestions = $("#suggestions"),
  statusLine = $("#status");
let debounce,
  searchVersion = 0,
  activeSearch;
function cancelSearch() {
  clearTimeout(debounce);
  if (pending) {
    request++;
    pending = null;
    document.body.classList.remove("busy");
    $("#retry").hidden = true;
  }
  searchVersion++;
  activeSearch?.abort();
  input.removeAttribute("aria-activedescendant");
  suggestions.replaceChildren();
  input.setAttribute("aria-expanded", "false");
  $("#locate").disabled = false;
  statusLine.textContent = "";
}
function selectLocation(p) {
  cancelSearch();
  input.value = p.name;
  input.blur();
  load({ lat: Number(p.lat), lng: Number(p.lng), name: p.name });
}
async function findPlaces(submit) {
  cancelSearch();
  const q = input.value.trim(),
    version = searchVersion;
  if (center && q === area) {
    load(center);
    return;
  }
  if (q.length < 2) {
    if (submit)
      statusLine.textContent = "Enter a city, postal code or address.";
    return;
  }
  activeSearch = new AbortController();
  const controller = activeSearch;
  const timer = setTimeout(() => controller.abort(), 10000);
  if (submit) statusLine.textContent = "Looking up your location…";
  try {
    const r = await fetch("/api/search?q=" + encodeURIComponent(q), {
      signal: controller.signal,
    });
    const result = await r.json();
    if (version !== searchVersion) return;
    if (!r.ok) throw Error(result.error);
    const seen = new Set();
    const places = result.filter((p) => {
      const key = p.name?.trim().toLowerCase();
      if (
        !key ||
        seen.has(key) ||
        !Number.isFinite(p.lat) ||
        !Number.isFinite(p.lng) ||
        Math.abs(p.lat) > 90 ||
        Math.abs(p.lng) > 180
      )
        return false;
      seen.add(key);
      return true;
    });
    if (!places.length) {
      statusLine.textContent =
        "No matches. Try a city and state or a ZIP code.";
      return;
    }
    if (
      submit &&
      (places.length === 1 ||
        (/^\d{5}$/.test(q) && places[0].name.startsWith(q + ",")))
    ) {
      selectLocation(places[0]);
      return;
    }
    statusLine.textContent = "";
    for (const p of places) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = p.name;
      b.id = "place-" + suggestions.childElementCount;
      b.tabIndex = -1;
      b.setAttribute("role", "option");
      input.setAttribute("aria-expanded", "true");
      b.onclick = () => selectLocation(p);
      suggestions.append(b);
    }
    if (submit) highlight(0);
  } catch {
    if (version === searchVersion)
      statusLine.textContent =
        "Search unavailable. Try again or use your location.";
  } finally {
    clearTimeout(timer);
  }
}
input.onfocus = () => {
  if (input.value === area) input.select();
};
input.oninput = (e) => {
  cancelSearch();
  if (!e.isComposing && input.value.trim().length >= 3)
    debounce = setTimeout(() => findPlaces(false), 480);
};
$("#search").onsubmit = (e) => {
  e.preventDefault();
  findPlaces(true);
};
function highlight(index) {
  const options = [...suggestions.children];
  options.forEach((option, i) =>
    option.setAttribute("aria-selected", String(i === index)),
  );
  input.setAttribute("aria-activedescendant", options[index].id);
  options[index].scrollIntoView({ block: "nearest" });
  input.focus({ preventScroll: true });
}
$("#search").onkeydown = (e) => {
  if (e.key === "Escape") {
    cancelSearch();
    input.focus();
    return;
  }
  const items = [...suggestions.children],
    i = items.findIndex(
      (item) => item.getAttribute("aria-selected") === "true",
    );
  if (!items.length) return;
  if (e.key === "Enter" && i >= 0) {
    e.preventDefault();
    items[i].click();
    return;
  }
  if (e.key === "Tab") {
    cancelSearch();
    return;
  }
  if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  highlight(
    e.key === "ArrowDown"
      ? (i + 1) % items.length
      : i <= 0
        ? items.length - 1
        : i - 1,
  );
};
document.addEventListener("pointerdown", (e) => {
  if (
    !e.target.closest("#search") &&
    (suggestions.childElementCount || document.activeElement === input)
  )
    cancelSearch();
});
$("#locate").onclick = () => {
  cancelSearch();
  const version = searchVersion;
  if (!navigator.geolocation) {
    statusLine.textContent = "Location unavailable. Enter your city or ZIP.";
    return;
  }
  $("#locate").disabled = true;
  statusLine.textContent = "Waiting for location permission…";
  navigator.geolocation.getCurrentPosition(
    (p) => {
      if (version === searchVersion)
        selectLocation({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          name: "My location",
        });
    },
    () => {
      if (version !== searchVersion) return;
      $("#locate").disabled = false;
      statusLine.textContent =
        "Could not access location. Enter your city or ZIP instead.";
    },
    { timeout: 12000, maximumAge: 120000 },
  );
};
$("#filters").onclose = () => {
  remember();
  if (center && center.radius !== $("#radius").value) load(center);
  else {
    render();
    loadAlternatives();
  }
};
$("#energy").oninput = () => {
  if (energy()) remember();
  render();
};
document.querySelectorAll("[data-sort]").forEach(
  (b) =>
    (b.onclick = () => {
      sort = b.dataset.sort;
      limit = 15;
      document.querySelectorAll("[data-sort]").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-pressed", String(x === b));
      });
      render();
    }),
);
$("#more").onclick = () => {
  limit += 100;
  render();
};
let library;
function ensureMap() {
  if (window.L) return true;
  if (!library) {
    library = document.createElement("script");
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    css.crossOrigin = "anonymous";
    css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
    document.head.append(css);
    library.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    library.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
    library.crossOrigin = "anonymous";
    library.onload = () => drawMap(ranked());
    library.onerror = () => {
      $("#overview").textContent = "Map unavailable. Use the station list.";
      library = null;
    };
    document.head.append(library);
  }
  return false;
}
function showMap(id = "") {
  if (!center) {
    input.focus();
    statusLine.textContent = "Choose a location to open the map.";
    return;
  }
  selected = id;
  document
    .querySelectorAll("[data-pin]")
    .forEach((el) =>
      el.setAttribute("aria-pressed", String(el.dataset.pin === id)),
    );
  $(".mapwrap").classList.add("show");
  $("#mapNav").lastChild.textContent = "List";
  $("#mapToggle").setAttribute("aria-expanded", "true");
  $("#mapToggle").textContent = "Hide map";
  drawMap(ranked());
  $(".mapwrap").scrollIntoView({ block: "nearest" });
}
function hideMap() {
  $(".mapwrap").classList.remove("show");
  $("#mapNav").lastChild.textContent = "Map";
  $("#mapToggle").setAttribute("aria-expanded", "false");
  $("#mapToggle").textContent = "Show map";
}
$("#mapNav").onclick = () =>
  $(".mapwrap").classList.contains("show") ? hideMap() : showMap();
$("#find").onclick = () => {
  hideMap();
  input.focus();
};
$("#here").onclick = () => {
  const pos = overview.getCenter();
  $("#here").hidden = true;
  selectLocation({ ...pos, name: "Map center" });
};
function clusters(rows) {
  const groups = new Map();
  for (const row of rows) {
    const pt = overview.project(row),
      key =
        overview.getZoom() >= 11 || selected === String(row.id)
          ? row.id
          : Math.floor(pt.x / 58) + ":" + Math.floor(pt.y / 45);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()];
}
let overview,
  pins,
  boundsKey = "";
function pinRate(s) {
  const schedule = s.e || s.saved;
  if (!schedule) return ["none", "N/A"];
  return [
    s.e ? "" : "old",
    (s.e ? "" : "~") +
      money(isLow() ? schedule.low : schedule.current, s.book.currency),
  ];
}
function drawOverview(rows) {
  const panel = $("#overview");
  if (!panel.clientWidth || !center) return;
  if (!ensureMap()) return;
  if (!overview) {
    overview = L.map(panel, {
      scrollWheelZoom: false,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(overview);
    pins = L.layerGroup().addTo(overview);
    overview.on("zoomend", () => queueMicrotask(() => drawMap(ranked())));
    overview.on("dragend", () => {
      $("#here").hidden = false;
    });
  }
  overview.invalidateSize();
  pins.clearLayers();
  const key = [
    center.lat,
    center.lng,
    center.radius,
    ...rows.map((s) => s.id).sort(),
  ].join(",");
  if (key !== boundsKey) {
    overview.fitBounds([center, ...rows], {
      padding: [40, 34],
      maxZoom: 14,
      animate: false,
    });
    boundsKey = key;
  }
  L.circleMarker(center, {
    radius: 6,
    color: "white",
    fillColor: "#2563eb",
    fillOpacity: 1,
  })
    .bindTooltip("Search center")
    .addTo(pins);
  const chosen = rows.find((s) => String(s.id) === selected);
  if (chosen && !overview.getBounds().contains(chosen))
    overview.panTo(chosen, { animate: false });
  for (const group of clusters(rows)) {
    const s = group[0];
    if (group.length > 1) {
      L.marker(s, {
        title: "Zoom to " + group.length + " chargers",
        icon: L.divIcon({
          className: "pin cluster",
          html: String(group.length) + " stops",
          iconSize: [66, 23],
        }),
      })
        .on("click", () => overview.setView(s, overview.getZoom() + 2))
        .addTo(pins);
      continue;
    }
    const [kind, label] = pinRate(s);
    const title =
      s.name +
      " · " +
      (kind === "old"
        ? "Saved rate "
        : kind === "none"
          ? "Unavailable "
          : isLow()
            ? "24h low "
            : "Current rate ") +
      label;
    const book = s.book;
    const checked = book?.updated ? "<br>" + esc(freshnessLabel(s, book)) : "";
    L.marker(s, {
      title,
      alt: title,
      riseOnHover: true,
      icon: L.divIcon({
        className: "pin " + kind + (s === chosen ? " chosen" : ""),
        html: esc(label),
        iconSize: [Math.max(44, label.length * 7 + 8), 23],
      }),
    })
      .bindTooltip(
        esc(s.name) +
          "<br>" +
          esc(title.slice(s.name.length + 3)) +
          (kind === "none" ? "" : " / kWh") +
          checked,
      )
      .on("click", () => {
        selected = String(s.id);
        details(selected);
      })
      .addTo(pins);
  }
  positionPins();
}
// Prefer the closest free position to the station, with a line back to its coordinates.
const offsets = [];
for (let x = -108; x <= 108; x += 18)
  for (let y = -125; y <= 125; y += 25) offsets.push([x, y]);
offsets.sort(([x, y], [a, b]) => x * x + y * y - a * a - b * b);
function positionPins() {
  const used = [];
  for (const m of pins.getLayers()) {
    if (!(m instanceof L.Marker)) continue;
    const el = m.getElement(),
      p = overview.latLngToContainerPoint(m.getLatLng()),
      w = el.offsetWidth;
    let x = 0,
      y = 0;
    const size = overview.getSize();
    for (const [dx, dy] of offsets) {
      if (
        p.y + dy < 13 ||
        p.y + dy > size.y - 13 ||
        p.x + dx < w / 2 ||
        p.x + dx > size.x - w / 2
      )
        continue;
      if (
        used.every(
          (q) =>
            Math.abs(q.x - p.x - dx) >= (w + q.w) / 2 + 2 ||
            Math.abs(q.y - p.y - dy) >= 25,
        )
      ) {
        x = dx;
        y = dy;
        break;
      }
    }
    used.push({ x: p.x + x, y: p.y + y, w });
    el.style.marginTop = y - 11 + "px";
    el.style.marginLeft = x - w / 2 + "px";
    el.replaceChildren(el.firstChild);
    if (x || y) {
      const line = document.createElement("span");
      const length = Math.hypot(x, y);
      const edge = Math.min(
        Math.abs(((w / 2) * length) / x),
        Math.abs((11 * length) / y),
      );
      line.style.cssText =
        "position:absolute;pointer-events:none;border-top:1px solid #263936;transform-origin:left;left:calc(50% - " +
        x +
        "px);top:calc(50% - " +
        y +
        "px);width:" +
        (length - edge) +
        "px;transform:rotate(" +
        Math.atan2(y, x) +
        "rad)";
      el.append(line);
    }
  }
}
if (window.ResizeObserver)
  new ResizeObserver(([entry]) => {
    if (entry.contentRect.width && stations.length) {
      boundsKey = "";
      drawMap(ranked());
    }
  }).observe($("#overview"));
$("#mapMode").onclick = () => {
  boundsKey = "";
  drawMap(ranked());
};
function drawMap(a) {
  const rows = a.filter(
    (s) => Number.isFinite(s.lat) && Number.isFinite(s.lng),
  );
  $("#mapKey").textContent =
    rows.length +
    " stops · " +
    (isLow() ? "24h low" : "Now") +
    " / kWh · ~ saved · N/A unavailable";
  drawOverview(rows);
}
$("#mapToggle").onclick = () =>
  $(".mapwrap").classList.contains("show") ? hideMap() : showMap();
let openedAt = 0;
const modalEl = $("#modal");
function lockScroll(on) {
  document.body.classList.toggle("modal-open", !!on);
}
function modal(title, body) {
  openedAt = 0;
  $("#modalBody").oninput = null;
  $("#modalTitle").textContent = title;
  $("#modalBody").innerHTML = body;
  $("#modalBody").scrollTop = 0;
  lockScroll(true);
  if (typeof modalEl.showModal === "function") modalEl.showModal();
  else modalEl.setAttribute("open", "");
  requestAnimationFrame(() => {
    $("#modalBody").focus?.();
  });
}
function closeModal() {
  if (modalEl.open) modalEl.close();
  lockScroll(false);
}
$(".close").onclick = closeModal;
modalEl.addEventListener("close", () => lockScroll(false));
modalEl.addEventListener("cancel", () => lockScroll(false));
modalEl.addEventListener("click", (e) => {
  if (e.target === modalEl) closeModal();
});

function about() {
  modal(
    "Compare charging times",
    "<p>Cheapest now compares the current scheduled price. Lowest in 24h finds the minimum at each station over the next 24 hours. Earliest ranks the first time each station reaches its own minimum.</p><p>Times use the station’s time zone. Best overall value estimates charging at arrival plus one-way driving energy. Use Costs to change assumptions, or enter a route from your navigation app in Price schedule. Other sorts exclude travel. Extra fees and losses are excluded. Confirm the price in Tesla before plugging in.</p>",
  );
}
function scoutHelp() {
  modal(
    "Daily Tesla rates",
    '<p>Our <a href="https://tesla-supercharger-price-api.vercel.app/">price API</a> supplies Kilowatt Index observations. Variable rates are ranges only. European coverage includes <a href="https://github.com/Niek/tesla-superchargers" target="_blank" rel="noopener noreferrer">Niek’s Tesla Superchargers dataset</a>. We check it daily and keep the original observation date. Member rates may fall back to the standard rate in that dataset.</p><p>Locations refresh automatically each day. Pricing depends on available verified sources. Searches share saved schedules. Only complete per-kWh schedules checked within 24 hours qualify. Rates up to seven days old show a last-known range. Older schedules are historical. Dynamic, tiered and weekday-specific prices are excluded.</p>',
  );
}
function details(id) {
  const s = ranked().find((x) => String(x.id) === id);
  if (!s) return;
  const p = s.p,
    e = s.e;
  modal(
    s.name,
    `<p class="modaltext">${esc(s.address)} · ${dist(s.d)} straight-line<br>${s.power ? "Up to " + s.power + " kW · " : ""}${s.stalls || "Unknown"} installed stalls. Live stall availability is not provided.</p>${
      e
        ? `<span class="badge">${esc(p.source)}</span><p class="modaltext">Now: <b>${money(e.current, p.currency)}/kWh</b> · Lowest in 24h: <b>${money(e.low, p.currency)}/kWh</b><br>Best start: ${e.current === e.low ? "Now" : esc(zoneTime(e.start, p.zone))}<br>All times in ${esc(p.zone)}. ${p.updated ? "Schedule retrieved " + esc(new Date(p.updated).toLocaleString()) + "." : ""}</p><p>Lowest window · ${esc(lowTime(s))} · ${e.current === e.low ? "active now" : "starts in " + e.windows.find((w) => w.rate === e.low).offset + " min"}</p>
<div class="timeline" aria-hidden="true">${e.windows.map((w, i) => '<div class="' + (w.rate === e.low ? "low" : "") + '" style="width:' + ((e.windows[i + 1]?.offset ?? 1440) - w.offset) / 14.4 + "%;height:" + Math.max(8, (w.rate / Math.max(...e.windows.map((x) => x.rate), 0.01)) * 100) + '%" title="' + esc(arrival(w.offset, p.zone)) + " · " + money(w.rate, p.currency) + '"></div>').join("")}</div><div class="row"><span>Now</span><span>+24 hours</span></div><table><thead><tr><th>Local time window</th><th>${esc(p.currency)} / kWh</th></tr></thead><tbody>${e.windows.map((w, i) => "<tr><td>" + (i === 0 ? "Now" : esc(arrival(w.offset, p.zone))) + " – " + esc(arrival(e.windows[i + 1]?.offset ?? 1440, p.zone)) + (w.rate === e.low ? " · Low" : "") + "</td><td>" + money(w.rate, p.currency) + "</td></tr>").join("")}</tbody></table><p class="small">Estimated ${Number($("#energy").value) || 40} kWh: ${money(e.current * (Number($("#energy").value) || 40), p.currency)} now / ${money(e.low * (Number($("#energy").value) || 40), p.currency)} at lowest rate. Energy only.</p>`
        : '<div class="empty">' +
          esc(
            s.reason ||
              "No comparable daily price schedule is available for this station.",
          ) +
          historyFor(s) +
          "</div>"
    }<div class="modal-actions"><a class="secondary" href="/station/${encodeURIComponent(s.id)}">Station page</a><a class="primary" href="https://www.google.com/maps/dir/?api=1&destination=${Number(s.lat)},${Number(s.lng)}" target="_blank" rel="noopener noreferrer">Get directions →</a><a class="secondary" href="${esc(teslaMapUrl(s.teslaId || s.id))}" target="_blank" rel="noopener noreferrer">Tesla Find Us ↗</a>${(p || s.history?.[currentType()])?.via === "price-api" ? '<a class="secondary" target="_blank" rel="noreferrer" href="https://kilowattindex.com/site/' + encodeURIComponent(s.id) + '/">Kilowatt Index ↗</a>' : ""}${(p || s.history?.[currentType()])?.via === "niek" ? '<a class="secondary" href="https://github.com/Niek/tesla-superchargers" target="_blank" rel="noopener noreferrer">Niek dataset ↗</a>' : ""}</div><p class="modaltext">Rates can change before you plug in. Confirm pricing in Tesla.</p>`,
  );
  enhance(s);
}
async function syncStatus() {
  try {
    const d = await getJSON("/api/status");
    $("#syncStatus").textContent = d.message;
  } catch {
    $("#syncStatus").textContent = "Daily sync status unavailable.";
  }
}
$("#about").onclick = $("#aboutMobile").onclick = $("#explain").onclick = about;
$("#scoutHelp").onclick = scoutHelp;
$("#dataInfo").onclick = () =>
  modal(
    "Data & privacy",
    "<p>Typed searches are sent to our location search service for suggestions. GPS is optional. Nearby searches use coordinates to find stations. OpenStreetMap serves the map tiles. Saved stops, alerts, route lists and charge logs stay in this browser. Only enable remembered locations on a private device. Directions open Google Maps with your destinations.</p><p>Prices come from published schedules and saved observations. Check Tesla for live pricing.</p>",
  );
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && stations.length) render();
});
function persist() {
  try {
    localStorage.setItem("saver-v2", JSON.stringify(profile));
  } catch {
    statusLine.textContent =
      "Storage unavailable. Changes last only for this tab.";
  }
}
function num(id) {
  return Number($("#" + id).value);
}
function field(id, label, value, min, max, step = "any") {
  return (
    "<label>" +
    label +
    '<input type="number" required id="' +
    id +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    Number(value) +
    '"></label>'
  );
}
function costs() {
  modal(
    "Charging calculator",
    `
 <form id="battery"><label>Vehicle example<select id="vehicle"><option value="">Custom battery</option><option value="75">Model Y · example 75 kWh</option><option value="60">Model 3 · example 60 kWh</option></select></label>
 <small>Use your actual usable capacity. Variants differ.</small>
 ${field("capacity", "Usable kWh", 75, 1, 200)}${field("from", "Current %", 20, 0, 99)}${field("to", "Target %", 80, 1, 100)}
 <output id="needed"></output><button class="primary">Apply battery estimate</button></form>
 <h3>Travel assumptions</h3><form id="journey">
 ${field("factor", "Road distance multiplier", settings.factor, 1, 5)}
 ${field("mph", "Average mph", settings.mph, 10, 100)}
 ${field("efficiency", "kWh per mile", settings.efficiency, 0.05, 2)}
 ${field("kw", "Typical charging kW", settings.kw, 5, 500)}
 <button>Apply to best value</button></form>
 <h3>Home vs public charging</h3><p>Enter rates in the same currency for ${energy() || 40} kWh.</p>
 ${field("homeRate", "Home per kWh", 0, 0, 100000)}${field("publicRate", "Public per kWh", 0, 0, 100000)}
 <output id="difference"></output><p><a href="/guides/charging-cost.html">Full cost calculator</a></p>`,
  );
  const estimate = () => energyFor(num("capacity"), num("from"), num("to"));
  const update = () => {
    $("#needed").textContent = estimate()
      ? estimate() + " kWh"
      : "Choose a higher target";
    $("#difference").textContent =
      "Public minus home · " +
      ((num("publicRate") - num("homeRate")) * (energy() || 40)).toFixed(2);
  };
  $("#vehicle").onchange = () => {
    if ($("#vehicle").value) $("#capacity").value = $("#vehicle").value;
    update();
  };
  $("#modalBody").oninput = update;
  update();
  $("#battery").onsubmit = (e) => {
    e.preventDefault();
    if (estimate()) {
      $("#energy").value = estimate();
      closeModal();
      remember();
      render();
    }
  };
  $("#journey").onsubmit = (e) => {
    e.preventDefault();
    for (const key of Object.keys(settings)) settings[key] = num(key);
    remember();
    closeModal();
    render();
  };
}
const preferenceKeys = [
  "energy",
  "clock",
  "units",
  "power",
  "rateType",
  "radius",
  "fresh",
];
function remember() {
  if (profile.remember) {
    profile.preferences = Object.fromEntries(
      preferenceKeys.map((k) => [k, $("#" + k).value]),
    );
    profile.settings = settings;
    persist();
  }
}
function savedPage() {
  const monthly = savingsSummary(profile.log);
  const rows = Object.entries(profile.favorites);
  const tripStops = profile.stops || [];
  modal(
    "Saved on this device",
    `<label><input id="remember" type="checkbox" ${profile.remember ? "checked" : ""}> Remember last search (including GPS), amount and filters</label>
 <p>Only on this browser. Turn off to forget these settings.</p>
 <h3>Favorite chargers</h3>${rows.map(([id, name]) => '<p><a href="/station/' + encodeURIComponent(id) + '">' + esc(name) + '</a> <button data-remove="' + esc(id) + '">Remove</button></p>').join("") || "<p>Tap Save on a station to keep it here.</p>"}
 <h3>Trip stops</h3><p>Add up to four stops from station schedules. Check range and connector access before driving.</p>
 ${tripStops.map((r, i) => "<p>" + Number(i + 1) + " · " + esc(r.name) + ' <button data-delete="' + i + '">Remove</button></p>').join("")}
 ${
   tripStops.length
     ? '<a target="_blank" rel="noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination=' +
       encodeURIComponent(tripStops.at(-1).coords) +
       "&amp;waypoints=" +
       encodeURIComponent(
         tripStops
           .slice(0, -1)
           .map((r) => r.coords)
           .join("|"),
       ) +
       '">Route these stops in Maps</a>'
     : ""
 }
 <h3>Price alerts</h3><p>While this page is open, check recent rates in your results every minute. Add an alert from a station schedule.</p>
 ${Object.entries(profile.alerts)
   .map(
     ([id, a]) =>
       "<p>" +
       esc(a.name) +
       " ≤ " +
       money(a.rate, a.currency) +
       ' <button data-clear="' +
       esc(id) +
       '">Remove</button></p>',
   )
   .join("")}
 <h3>Monthly savings</h3>
 ${monthly.map(([label, x]) => '<p><meter aria-label="Absolute difference within ' + esc(x.currency) + '" min="0" max="' + Math.max(0.01, ...monthly.filter(([, y]) => y.currency === x.currency).map(([, y]) => Math.abs(y.saved))) + '" value="' + Math.abs(x.saved) + '"></meter><br><b>' + esc(label) + " · " + money(x.saved, x.currency) + "</b><br>" + x.count + " sessions · " + x.energy.toFixed(1) + " kWh · average " + money(x.cost / x.energy, x.currency) + "/kWh</p>").join("") || "No sessions recorded."}
 <p>Estimated against the alternative rate you enter, excluding fees. Record a charge from a station schedule.</p>
 ${profile.log.length ? '<button id="undo">Undo last session</button>' : ""}`,
  );
  $("#remember").onchange = (e) => {
    profile.remember = e.target.checked;
    if (profile.remember) {
      profile.center = center;
      remember();
    } else {
      delete profile.center;
      delete profile.preferences;
      delete profile.settings;
      persist();
    }
  };
  for (const b of document.querySelectorAll("[data-remove],[data-clear]"))
    b.onclick = () => {
      if (b.dataset.remove) delete profile.favorites[b.dataset.remove];
      else delete profile.alerts[b.dataset.clear];
      persist();
      render();
      savedPage();
    };
  for (const b of document.querySelectorAll("[data-delete]"))
    b.onclick = () => {
      tripStops.splice(Number(b.dataset.delete), 1);
      persist();
      savedPage();
    };
  if ($("#undo"))
    $("#undo").onclick = () => {
      profile.log.pop();
      persist();
      savedPage();
    };
}
function checkAlerts(a) {
  const hits = a.filter((s) => {
    const alert = profile.alerts[s.id];
    return (
      alert &&
      alert.type === currentType() &&
      s.e &&
      s.p.currency === alert.currency &&
      s.e.current <= alert.rate
    );
  });
  const message = hits
    .map(
      (s) => s.name + " reached " + money(s.e.current, s.p.currency) + "/kWh",
    )
    .join(" · ");
  if ($("#alert").textContent !== message) $("#alert").textContent = message;
}
function enhance(s) {
  openedAt = Date.now();
  const { p, e } = s,
    c = p?.currency;
  const link = location.origin + "/station/" + encodeURIComponent(s.id);
  $("#modalBody").insertAdjacentHTML(
    "beforeend",
    '<button id="share">Share station</button><button id="addStop">Add trip stop</button><output id="feedback"></output>',
  );
  $("#addStop").onclick = () => {
    const stops = (profile.stops ??= []);
    if (stops.length < 4 && !stops.some((r) => r.id === s.id)) {
      stops.push({
        name: s.name,
        id: s.id,
        coords: Number(s.lat) + "," + Number(s.lng),
      });
      persist();
    }
    savedPage();
  };
  $("#share").onclick = async () => {
    const text =
      s.name +
      (e && energy()
        ? " · " +
          energy() +
          " kWh now " +
          total(e.current, c) +
          " vs low " +
          total(e.low, c) +
          " · " +
          lowTime(s)
        : "");
    try {
      if (navigator.share) await navigator.share({ text, url: link });
      else {
        await navigator.clipboard.writeText(text + " " + link);
        $("#feedback").textContent = "Copied";
      }
    } catch {
      $("#feedback").textContent = link;
    }
  };
  if (!e) return;
  const start = e.windows.find((w) => w.rate === e.low).offset;
  const date = (i) =>
    new Date((Math.floor(Date.now() / 60000) + i) * 60000)
      .toISOString()
      .replace(/[-:]/g, "")
      .slice(0, 15) + "Z";
  const reminder =
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Supercharger Saver//EN\r\nBEGIN:VEVENT\r\nUID:" +
    encodeURIComponent(s.id) +
    date(start) +
    "@supercharger-saver.vercel.app\r\nDTSTAMP:" +
    date(0) +
    "\r\nDTSTART:" +
    date(start) +
    "\r\nSUMMARY:Check low charging rate\r\nURL:" +
    link +
    "\r\nEND:VEVENT\r\nEND:VCALENDAR";
  $("#modalBody").insertAdjacentHTML(
    "beforeend",
    `
 ${start ? '<p><a download="charge.ics" href="data:text/calendar;charset=utf-8,' + encodeURIComponent(reminder) + '">Save low window to calendar</a></p>' : ""}
 <details><summary>Use a route from your navigation app</summary>
 <form id="road"><p>Replace straight-line estimates for this stop until you change locations.</p>
 ${field("roadMiles", "Driving distance (mi)", (s.trip?.miles ?? s.d).toFixed(2), 0, 1000)}
 ${field("roadTime", "Minutes to arrival", s.trip?.minutes ?? 0, 0, 1439, 1)}
 <button>Update value estimate</button></form></details>
 <form id="alertForm">${field("threshold", "Alert at or below " + esc(c) + "/kWh", e.low, 0, 1000000)}<button>Set in-page alert</button></form>
 <details><summary>Record a session</summary><form id="record">
 ${field("amount", "Energy charged (kWh)", energy() || 40, 0.1, 300)}${field("paid", "Paid per kWh (" + esc(c) + ")", e.current, 0, 1000000)}${field("baseline", "Alternative per kWh", e.current, 0, 1000000)}
 <button>Log this charge locally</button></form></details>
 <h3>Your recorded rates</h3>${
   profile.log
     .filter((entry) => entry.id === s.id && entry.currency === c)
     .slice(-12)
     .map(
       (entry) =>
         "<p>" + esc(entry.month) + " · " + money(entry.rate, c) + "/kWh</p>",
     )
     .join("") || "No history yet."
 }`,
  );
  $("#road").onsubmit = (event) => {
    event.preventDefault();
    if (!stations.some((row) => row.id === s.id)) return;
    routes.set(s.id, {
      roadMiles: num("roadMiles"),
      roadTime: num("roadTime"),
    });
    closeModal();
    render();
  };
  $("#alertForm").onsubmit = (event) => {
    event.preventDefault();
    profile.alerts[s.id] = {
      name: s.name,
      type: currentType(),
      rate: num("threshold"),
      currency: c,
    };
    persist();
    render();
    savedPage();
  };
  $("#record").onsubmit = (event) => {
    event.preventDefault();
    const d = new Date();
    profile.log.push({
      month: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"),
      id: s.id,
      currency: c,
      kwh: num("amount"),
      rate: num("paid"),
      baseline: num("baseline"),
    });
    persist();
    savedPage();
  };
}

$("#filter").onclick = () => $("#filters").showModal();
$("#filters").oncancel = (event) => {
  event.preventDefault();
  $("#filters").close();
};
$("#costNav").onclick = $("#cost").onclick = costs;
$("#savedNav").onclick = $("#saved").onclick = savedPage;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  $("#install").hidden = false;
  $("#install").onclick = () => {
    e.prompt();
    $("#install").hidden = true;
  };
});
if (profile.remember)
  for (const key of preferenceKeys)
    if (profile.preferences?.[key] != null)
      $("#" + key).value = profile.preferences[key];
function units() {
  for (const option of $("#radius").options)
    option.textContent = "Within " + dist(+option.value);
}
$("#units").onchange = units;
units();
const bootQuery = new URLSearchParams(location.search).get("q");
if (bootQuery && bootQuery.trim().length >= 2) {
  $("#location").value = bootQuery.trim().slice(0, 200);
  $("#search").requestSubmit();
} else if (profile.remember && profile.center) selectLocation(profile.center);
syncStatus();
setInterval(() => {
  if (
    !document.hidden &&
    center &&
    !pending &&
    !modalEl.open &&
    !$("#filters").open &&
    !suggestions.childElementCount &&
    document.activeElement !== input
  ) {
    load(center);
    syncStatus();
  }
}, 900000);
setInterval(() => {
  if (!document.hidden) {
    render();
    if (modalEl.open && openedAt && Date.now() - openedAt >= 60000) {
      $("#modalTitle").textContent =
        "Earlier snapshot · reopen for latest rates";
      openedAt = 0;
    }
  }
}, 60000);
