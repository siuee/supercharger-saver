import { suggest, buildRouteQuery } from "./trip-places.js";
import { saveControl } from "./favorite-data.js";
import { centerMarker, enableCards } from "./focus-map.js";
const markers = new Map();
import { teslaMapUrl } from "./logic.js";
import { parseTrip } from "./route.js";
import { candidates } from "./optimizer.js";
const $ = (s) => document.querySelector(s),
  num = (id) => Number($("#" + id).value);
const inputs = () => [...document.querySelectorAll("#places input")];
const make = (tag, text, host) => {
  const e = document.createElement(tag);
  e.textContent = text;
  host.append(e);
  return e;
};
const button = (host, text, fn) => {
  const b = make("button", text, host);
  b.type = "button";
  b.onclick = fn;
  return b;
};
const status = (t, busy = false) => {
  $("#status").textContent = t;
  $("#trip").classList.toggle("routing", busy);
};
const local = (d) =>
  new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const stamp = (ms, timeZone) =>
  new Date(ms).toLocaleString(undefined, {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
const miles = (km) => Math.round(km / 1.609344) + " mi";
const duration = (m) =>
  Math.floor(Math.round(m) / 60) + "h " + (Math.round(m) % 60) + "m";
let data,
  rows,
  options,
  worker,
  map,
  layers,
  revision = 0,
  cacheKey = "",
  lastPlan;
$("#when").value = local(new Date());
function places(names) {
  if (names.length > 6) {
    status("Choose up to six places.");
    return;
  }
  $("#places").replaceChildren();
  names.forEach((name, i) => {
    const mid = i > 0 && i < names.length - 1;
    const label = make(
      "label",
      i === 0 ? "From" : mid ? "Via " + i : "To",
      $("#places"),
    );
    const input = make("input", "", label);
    input.placeholder = mid
      ? "Stop along the way"
      : i
        ? "Destination"
        : "Starting city or address";
    input.value = name;
    input.required = true;
    input.maxLength = 180;
    if (mid)
      button(label, "Remove", (e) => {
        e.preventDefault();
        places(
          inputs()
            .map((x) => x.value)
            .filter((_, j) => j !== i),
        );
        invalidate();
      });
  });
  $("#add").disabled = names.length >= 6;
  bindPlaces();
  preview();
}
function invalidate() {
  revision++;
  worker?.terminate();
  $("#results").hidden = true;
  $("#go").disabled = false;
  status("");
}
$("#trip").oninput = (e) => {
  if (!["quick", "remember"].includes(e.target.id)) invalidate();
};
$("#trip").addEventListener(
  "invalid",
  (e) => {
    if (e.target.closest("details")) e.target.closest("details").open = true;
  },
  true,
);
$("#parse").onclick = () => {
  const names = parseTrip($("#quick").value);
  invalidate();
  if (!names || names.length > 6)
    return status("Try Dallas to Houston via Austin. Use at most six places.");
  places(names);
  $("#quick").value = "";
};
$("#quick").onkeydown = (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("#parse").click();
    if (!$("#quick").value) $("#trip").requestSubmit();
  }
};
$("#add").onclick = () => {
  invalidate();
  const v = inputs().map((i) => i.value);
  v.splice(-1, 0, "");
  places(v);
};
$("#swap").onclick = () => {
  invalidate();
  places(
    inputs()
      .map((i) => i.value)
      .reverse(),
  );
};
$("#car").onchange = () => {
  if ($("#car").value)
    [$("#battery").value, $("#wh").value] = $("#car").value.split(",");
};
for (const id of ["battery", "wh"])
  $("#" + id).oninput = () => ($("#car").value = "");
function recent(names) {
  try {
    let routes = JSON.parse(localStorage.getItem("saver-trips") || "[]");
    if (names) {
      routes = [
        names,
        ...routes.filter((r) => r.join("|") !== names.join("|")),
      ].slice(0, 4);
      localStorage.setItem("saver-trips", JSON.stringify(routes));
    }
    $("#recent").replaceChildren();
    for (const route of routes)
      button($("#recent"), route.join(" → "), () => {
        invalidate();
        places(route);
      });
  } catch {
    status("Local history is unavailable.");
  }
}
recent();
$("#remember").onchange = () => {
  if (!$("#remember").checked) {
    try {
      localStorage.removeItem("saver-trips");
    } catch {}
    recent();
  }
};
$("#remember").checked = !!$("#recent").children.length;
async function json(url, retry = false) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const result = await r.json();
  if (retry && r.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return json(url);
  }
  if (!r.ok) throw Error(result.error || "Please retry.");
  return result;
}
const found = new Map();
const pending = new Map();
let previewId = 0;
function bindPlaces() {
  inputs().forEach((input, index) => {
    suggest(input, index, (point) => {
      found.set(point.name, point);
      invalidate();
      preview();
    });
    input.addEventListener("input", preview);
  });
}
function routeQuery(points) {
  return buildRouteQuery(points, $("#round").checked, $("#type").value);
}
function loadRoute(query) {
  if (query === cacheKey && Date.now() - data.loaded < 300000)
    return Promise.resolve(data);
  if (!pending.has(query))
    pending.set(
      query,
      json("/api/trip?" + query, true).finally(() => pending.delete(query)),
    );
  return pending.get(query);
}
function saveRoute(query, result) {
  if (result === data) return;
  data = {
    ...result,
    pins: query === cacheKey ? data.pins : [],
    loaded: Date.now(),
  };
  cacheKey = query;
}
function showMiles() {
  $("#roadMiles").textContent =
    miles(data.km) +
    " by road · " +
    duration(data.minutes) +
    " driving before charging stops";
}
async function preview() {
  const id = ++previewId;
  const points = inputs().map((input) => found.get(input.value.trim()));
  const output = $("#roadMiles");
  output.textContent = "";
  if (points.some((p) => !p)) return;
  const query = routeQuery(points);
  output.textContent = "Calculating road distance…";
  try {
    const result = await loadRoute(query);
    if (id !== previewId) return;
    saveRoute(query, result);
    showMiles();
  } catch {
    if (id === previewId)
      output.textContent = "Distance unavailable. Search to retry.";
  }
}
bindPlaces();
$("#round").addEventListener("change", preview);
$("#type").addEventListener("change", preview);
$("#quick").oninput = () => {
  inputs().forEach((el) => (el.required = !$("#quick").value.trim()));
};

$("#trip").onsubmit = async (e) => {
  e.preventDefault();
  if ($("#quick").value.trim()) {
    $("#parse").click();
    if ($("#quick").value) return;
  }
  invalidate();
  ++previewId;
  $("#roadMiles").textContent = "";
  const version = revision;
  const names = inputs().map((i) => i.value.trim());
  if (names.includes(""))
    return status("Enter each place or remove empty stops.");
  if (num("start") < num("reserve") || num("limit") <= num("reserve"))
    return status(
      "Start at or above your reserve and set the charge limit higher than the reserve.",
    );
  $("#go").disabled = true;
  try {
    const points = [],
      labels = [];
    for (const name of names) {
      status("Finding " + name + "…", true);
      if (!found.has(name)) {
        const result = await json("/api/search?q=" + encodeURIComponent(name));
        if (version !== revision) return;
        if (!result.length)
          throw Error("No match for " + name + ". Add a state or country.");
        found.set(name, result[0]);
      }
      const p = found.get(name);
      labels.push(p.name);
      points.push(p);
    }
    if ($("#round").checked) labels.push(labels[0]);
    const query = routeQuery(points);
    status("Routing and checking Supercharger schedules…", true);
    const result = await loadRoute(query);
    if (version !== revision) return;
    saveRoute(query, result);
    showMiles();
    data.labels = labels;
    if ($("#remember").checked) recent(names);
    optimize(true);
  } catch (error) {
    if (version === revision)
      status(error.message + " Check your locations and retry.");
  } finally {
    if (version === revision) $("#go").disabled = false;
  }
};
function toggle(key) {
  if (data.pins.includes(key)) data.pins = data.pins.filter((k) => k !== key);
  else data.pins.push(key);
  optimize();
}
function optimize(reveal = false) {
  worker?.terminate();
  status("Comparing stops and departure times…", true);
  options = {
    battery: num("battery"),
    minCharge: num("minimum"),
    start: num("start"),
    limit: num("limit"),
    wh: num("wh"),
    reserve: num("reserve"),
    winter: $("#winter").checked,
    saved: $("#saved").checked,
    fast: $("#trip").elements.priority.value === "time",
    width: num("width"),
    pins: data.pins,
  };
  rows = candidates(data, options);
  const currencies = new Set(
    rows.filter((s) => s.book).map((s) => s.book.currency),
  );
  if (currencies.size > 1) options.fast = true;
  const departure = +new Date($("#when").value);
  worker = new Worker("/trip-worker.js", { type: "module" });
  worker.onerror = () =>
    status("Unable to calculate this trip. Retry with fewer places.");
  worker.onmessage = ({ data: message }) => {
    if (message.hours) {
      if (lastPlan?.stops.length) hours(message.hours);
      if (lastPlan) status("");
      worker.terminate();
      return;
    }
    if (message.wider) {
      options.width = 35;
      rows = candidates(data, options);
    }
    lastPlan = message.plan;
    display(
      lastPlan,
      currencies.size > 1 || message.mixed,
      message.wider,
      message.alternative,
    );
    if (reveal) {
      const title = $("#planTitle");
      title.focus({ preventScroll: true });
      title.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
    status(
      lastPlan
        ? "Checking the next 24 departure hours…"
        : "Try a higher starting charge, a wider corridor or Any amount for minimum top-up.",
      Boolean(lastPlan),
    );
  };
  worker.postMessage({ data, options, departure });
}
const cash = (n, c, unitRate = false) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: c,
    ...(unitRate ? { minimumFractionDigits: 2, maximumFractionDigits: 4 } : {}),
  }).format(n);
async function rollPrice(host, currency, amount) {
  host.classList.add("trip-total");
  const finalValue = cash(amount, currency) + " " + currency;
  host.textContent = "Estimated charging";
  const value = make("span", finalValue, host);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try {
    await import("./vendor/number-flow.js");
    if (!host.isConnected) return;
    const price = document.createElement("number-flow");
    price.format = { style: "currency", currency };
    value.className = "trip-accessible";
    const visual = make("span", "", host);
    visual.setAttribute("aria-hidden", "true");
    visual.append(price, " " + currency);
    price.update(0);
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    if (host.isConnected) price.update(amount);
  } catch {
    host.textContent = "Estimated charging";
    make("span", finalValue, host);
  }
}

function display(plan, mixed, wider, alternative) {
  $("#results").hidden = false;
  const summary = $("#summary"),
    stops = $("#stops"),
    pick = $("#pick"),
    forced = $("#forced");
  for (const el of [summary, stops, pick, forced, $("#hours")])
    el.replaceChildren();
  make("p", data.labels.join(" → "), summary);
  if (!options.saved && rows.some((s) => !s.book))
    make(
      "p",
      "Only recent schedules are priced. To estimate more stops, enable older prices under Battery, weather and pricing.",
      summary,
    );

  if (mixed)
    make(
      "p",
      "Multiple currencies · ranked by time. Costs shown separately.",
      summary,
    );
  if (wider)
    make("p", "Expanded to 35 km to connect sparse stations.", summary);
  if (!plan)
    make(
      "strong",
      miles(data.km) + " by road · No feasible plan with these settings",
      summary,
    );
  else {
    const { time, extra, energy, stops: visits, departure } = plan;
    make(
      "strong",
      miles(data.km + extra) +
        " · " +
        duration(time) +
        " · " +
        visits.length +
        (visits.length === 1 ? " charging stop" : " charging stops"),
      summary,
    );
    const totals = new Map();
    for (const { site, rate, add } of visits)
      if (rate != null)
        totals.set(
          site.book.currency,
          (totals.get(site.book.currency) || 0) + rate * add,
        );
    const amounts = [...totals]
      .map(([c, v]) => cash(v, c) + " " + c)
      .join(" + ");
    const estimate = make(
      "p",
      !visits.length
        ? "No charging needed on the way."
        : (plan.unknown ? "Partial estimate · " : "Estimated charging · ") +
            (amounts || "No priced stops") +
            (plan.unknown
              ? " · " + plan.unknown.toFixed(1) + " kWh unpriced"
              : ""),
      summary,
    );
    if (!plan.unknown && totals.size === 1)
      rollPrice(estimate, ...totals.entries().next().value);
    make(
      "p",
      "Arrive " +
        stamp(departure + time * 60000) +
        " (your clock) · " +
        Math.round((100 * energy) / options.battery) +
        "% battery · " +
        miles(extra) +
        " estimated extra driving",
      summary,
    );
    if (
      alternative &&
      !alternative.unknown &&
      !plan.unknown &&
      !mixed &&
      alternative.time + 1 < time
    ) {
      const currency = visits[0].site.book.currency;
      const delta = alternative.cost - plan.cost;
      make(
        "p",
        "Faster option · " +
          alternative.stops.length +
          " stop" +
          (alternative.stops.length === 1 ? "" : "s") +
          " · " +
          duration(time - alternative.time) +
          " less travel time · " +
          cash(alternative.cost, currency) +
          " (" +
          cash(Math.abs(delta), currency) +
          (delta < 0 ? " less" : " more") +
          ")",
        summary,
      );
      button(summary, "Show faster route", () => {
        $("#trip").elements.priority.value = "time";
        optimize();
      });
    }
    if (visits.some((x) => x.site.saved))
      make(
        "p",
        "Includes older observations. Confirm prices before departure.",
        summary,
      );
    visits.forEach(({ site, rate, add, wait, arrival, before, after }, i) => {
      const card = make("article", "", stops);
      card.style.setProperty(
        "--delay",
        Math.min(stops.childElementCount - 1, 5) * 60 + "ms",
      );
      const heading = make("h3", "", card);
      const focus = button(heading, i + 1 + ". " + site.name, () => {});
      focus.className = "locate-card";
      focus.dataset.marker = site.key;
      focus.setAttribute("aria-label", "Show " + site.name + " on map");
      make(
        "p",
        stamp(arrival, site.book?.zone) +
          (site.book ? " local" : " (your clock)") +
          " · " +
          Math.round((100 * before) / options.battery) +
          "% → " +
          Math.round((100 * after) / options.battery) +
          "% · " +
          Math.round(wait) +
          " min",
        card,
      );
      const b = site.book;
      make(
        "strong",
        add.toFixed(1) +
          " kWh · " +
          (rate == null
            ? "Price unavailable"
            : cash(rate, b.currency, true) +
              "/kWh · " +
              cash(rate * add, b.currency)),
        card,
      );
      if (b)
        make(
          "p",
          (site.saved ? "Older price" : "Recent price") +
            " · " +
            b.source +
            " · checked " +
            stamp(Date.parse(b.updated), b.zone),
          card,
        );
      const actions = make("div", "", card);
      actions.className = "link-row";
      actions.insertAdjacentHTML("beforeend", saveControl(site));
      const a = make("a", "Station details", actions);
      a.href = "/station/" + encodeURIComponent(site.id);
      const link = make("a", "Google Maps directions ↗", actions);
      link.href =
        "https://www.google.com/maps/dir/?api=1&destination=" +
        site.lat +
        "," +
        site.lng;
      const verify = make("a", "Verify on Tesla ↗", actions);
      verify.href = teslaMapUrl(site.id);
      for (const item of [link, verify]) {
        item.target = "_blank";
        item.rel = "noopener noreferrer";
      }
    });
  }
  make("option", "Choose a station along the route", pick).value = "";
  for (const s of rows) {
    const name = miles(s.km) + " · " + s.name;
    if (data.pins.includes(s.key))
      button(forced, "Remove " + name, () => toggle(s.key));
    else make("option", name, pick).value = s.key;
  }
  pick.onchange = () => {
    if (pick.value) toggle(pick.value);
  };
  draw(plan);
}
function draw(plan) {
  if (!window.L) {
    $("#map").textContent = "Map unavailable. Use the station selector below.";
    return;
  }
  if (!map) {
    $("#map").replaceChildren();
    map = L.map("map", { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
    layers = L.layerGroup().addTo(map);
  }
  map.invalidateSize();
  layers.clearLayers();
  markers.clear();
  const line = L.polyline(data.line, { color: "#08644f", weight: 4 }).addTo(
    layers,
  );
  map.fitBounds(line.getBounds(), { padding: [24, 24] });
  for (const [p, name] of [
    [data.line[0], "Start"],
    [data.line.at(-1), "End"],
  ])
    L.circleMarker(p, { radius: 7, color: "#2354ae", fillOpacity: 1 })
      .bindTooltip(name)
      .addTo(layers);
  for (const s of rows) {
    const order = plan?.stops.findIndex((x) => x.site.key === s.key) ?? -1,
      active = order >= 0 || data.pins.includes(s.key);
    const title = s.name + " · " + miles(s.km);
    const marker = L.marker([s.lat, s.lng], {
      title,
      alt: title,
      zIndexOffset: active ? 1000 : 0,
      icon: L.divIcon({
        className: "dot" + (active ? " active" : ""),
        html: order >= 0 ? String(order + 1) : active ? "✓" : "",
        iconSize: active ? [28, 28] : [14, 14],
      }),
    }).addTo(layers);
    const label = document.createElement("span");
    label.textContent = title;
    marker.baseOffset = active ? 1000 : 0;
    markers.set(s.key, marker);
    marker.bindTooltip(label).on("click", () => toggle(s.key));
  }
}
window.addEventListener("load", () => {
  if (data && rows && !map) draw(lastPlan);
});
function hours(list) {
  const host = $("#hours");
  if (!list.length) {
    make(
      "p",
      "A departure price comparison needs a complete route with all stops priced in one currency.",
      host,
    );
    return;
  }
  const current = list.find((h) => h.departure === lastPlan.departure);
  const best = list[0];
  make(
    "h3",
    (list.length === 24
      ? "Lowest estimated departure"
      : "Lowest among " + list.length + " priced departures") +
      " · " +
      stamp(best.departure),
    host,
  );
  if (current)
    make(
      "p",
      cash(best.cost, best.currency) +
        " · " +
        (current.cost - best.cost >= 0.005
          ? "Save " +
            cash(current.cost - best.cost, best.currency) +
            " compared with your selected time."
          : "Your departure is already at the lowest estimated cost."),
      host,
    );
  make(
    "p",
    "Fully priced options from the next 24 hourly starts, shown in your time zone. Select a time to replan.",
    host,
  );
  const maxCost = Math.max(...list.map((h) => h.cost), 1);
  for (const h of list) {
    const choice = button(host, "", () => {
      $("#when").value = local(new Date(h.departure));
      optimize();
    });
    make("span", stamp(h.departure), choice);
    make("strong", cash(h.cost, h.currency), choice);
    make("small", duration(h.time), choice);
    choice.style.setProperty("--cost", (100 * h.cost) / maxCost + "%");
    choice.setAttribute("aria-pressed", String(h === current));
  }
}

enableCards($("#stops"), (key) => {
  if (!map) {
    status("Map unavailable. Use Google Maps directions.");
    return;
  }
  document
    .querySelectorAll("#stops .locate-card")
    .forEach((el) =>
      el
        .closest("article")
        .classList.toggle("selected", el.dataset.marker === key),
    );
  centerMarker(map, markers, key);
});
$("#fit").onclick = () => {
  if (map) {
    draw(lastPlan);
    $("#stops .selected")?.classList.remove("selected");
  }
};
function updateBattery() {
  const percent = Math.min(100, Math.max(0, num("start")));
  $("#level").value = percent;
  $("#level").style.setProperty("--fill", percent + "%");
  const energy = (num("battery") * Math.max(0, percent - num("reserve"))) / 100;
  const use = num("wh") * ($("#winter").checked ? 1.2 : 1);
  $("#rangeHint").textContent =
    use > 0 && energy > 0
      ? "≈ " + miles((1000 * energy) / use) + " before reserve"
      : "Check battery and reserve";
}
$("#level").oninput = () => ($("#start").value = $("#level").value);
$("#trip").addEventListener("input", updateBattery);
$("#car").addEventListener("change", () => {
  updateBattery();
  if (!$("#car").value) $("#trip details").open = true;
});
updateBattery();
$("#controls").disabled = false;
$(".launch").remove();
