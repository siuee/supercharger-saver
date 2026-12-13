export function buildRouteQuery(points, round, type) {
  const coords = points.map((p) => p.lng.toFixed(5) + "," + p.lat.toFixed(5));
  if (round) coords.push(coords[0]);
  return new URLSearchParams({ points: coords.join(";"), type }).toString();
}

// Each field owns its pending lookup, including dynamically added waypoints.
export function suggest(input, index, choose) {
  const list = document.createElement("span");
  list.className = "place-options";
  list.id = "place-options-" + index;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Matching places");
  list.hidden = true;
  input.setAttribute("aria-label", input.parentElement.firstChild.textContent);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.autocomplete = "off";
  input.after(list);
  let timer, controller, active, matches;
  function close() {
    clearTimeout(timer);
    controller?.abort();
    list.hidden = true;
    list.replaceChildren();
    active = -1;
    matches = [];
    input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-expanded", "false");
  }
  close();
  function select(point) {
    close();
    input.value = point.name;
    choose(point);
  }
  function lookup() {
    close();
    const q = input.value.trim();
    if (q.length < 2 || document.activeElement !== input) return;
    timer = setTimeout(async () => {
      controller = new AbortController();
      const { signal } = controller;
      let message = "No matches. Add a state or country.";
      try {
        const r = await fetch("/api/search?q=" + encodeURIComponent(q), {
          signal,
        });
        if (!r.ok) throw Error();
        const rows = await r.json();
        if (signal.aborted || !input.isConnected) return;
        matches = rows.filter(
          (p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng),
        );
      } catch {
        if (signal.aborted || !input.isConnected) return;
        message = "Suggestions unavailable. You can still submit your route.";
      }
      if (!matches.length) list.textContent = message;
      matches.forEach((point, i) => {
        const option = document.createElement("span");
        option.id = list.id + "-" + i;
        option.setAttribute("role", "option");
        option.textContent = point.name;
        option.onmousedown = (e) => e.preventDefault();
        option.onclick = (e) => {
          e.preventDefault();
          select(point);
        };
        list.append(option);
      });
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }, 320);
  }
  input.addEventListener("input", lookup);
  input.addEventListener("focus", lookup);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") return close();
    if (e.key === "Enter") {
      if (active >= 0) {
        e.preventDefault();
        select(matches[active]);
      } else close();
      return;
    }
    if (!matches.length || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    active =
      e.key === "ArrowDown"
        ? (active + 1) % matches.length
        : active <= 0
          ? matches.length - 1
          : active - 1;
    Array.from(list.children).forEach((el, i) =>
      el.setAttribute("aria-selected", String(i === active)),
    );
    const el = list.children[active];
    input.setAttribute("aria-activedescendant", el.id);
    el.scrollIntoView({ block: "nearest" });
  });
}
