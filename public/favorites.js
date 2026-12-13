import { readFavorites } from "./favorite-data.js";
const key = "supercharger-saver:favorites:v1";
const load = () => {
  try {
    return readFavorites(localStorage.getItem(key));
  } catch {
    return [];
  }
};
let list = load();
export const getFavorite = (id) => list.find((s) => s.id === id);
const create = (tag, parent, text = "") => {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
};
const header = document.querySelector(".site-header");
const opener = create("button", header);
opener.className = "saved-stations";
opener.setAttribute("aria-haspopup", "dialog");
const dialog = create("dialog", document.body);
dialog.id = "saved-stations";
dialog.setAttribute("aria-labelledby", "saved-title");
const head = create("div", dialog);
head.className = "saved-head";
create("h2", head, "Saved stations").id = "saved-title";
const close = create("button", head, "Close");
close.onclick = () => dialog.close();
const content = create("div", dialog);
const status = create("div", document.body);
status.className = "save-status";
status.setAttribute("role", "status");
let timer;
function notice(text) {
  clearTimeout(timer);
  (document.querySelector("dialog[open]") || document.body).append(status);
  status.textContent = text;
  timer = setTimeout(() => (status.textContent = ""), 3000);
}
function change(site) {
  const current = load();
  const remove = current.some((s) => s.id === site.id);
  const next = remove
    ? current.filter((s) => s.id !== site.id)
    : [site, ...current];
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    notice("Unable to update favorites. Allow browser storage and try again.");
    return;
  }
  list = next;
  refresh();
  notice(remove ? "Removed from saved stations" : "Saved on this device");
}
function renderList() {
  content.replaceChildren();
  create(
    "p",
    content,
    "Saved in this browser only. Clearing site data removes your list.",
  );
  if (!list.length)
    create("p", content, "Choose ☆ Save on any station to find it here.");
  for (const site of list) {
    const entry = create("section", content);
    create("h3", entry, site.name);
    if (site.address) create("p", entry, site.address);
    const actions = create("div", entry);
    actions.className = "link-row";
    const id = encodeURIComponent(site.id);
    create("a", actions, "Show on map").href = "/?favorite=" + id;
    if (!site.id.startsWith("network:"))
      create("a", actions, "Station details").href = "/station/" + id;
    const link = create("a", actions, "Directions ↗");
    link.href =
      "https://www.google.com/maps/dir/?api=1&destination=" +
      site.lat +
      "," +
      site.lng;
    link.target = "_blank";
    link.rel = "noreferrer";
    const remove = create("button", actions, "Remove");
    remove.setAttribute(
      "aria-label",
      "Remove " + site.name + " from saved stations",
    );
    remove.onclick = () => {
      change(site);
      close.focus({ preventScroll: true });
    };
  }
}
function refresh() {
  opener.textContent =
    "★ Saved" + (list.length ? " (" + list.length + ")" : "");
  document
    .querySelectorAll("station-save")
    .forEach((control) => control.update());
  if (dialog.open) renderList();
}
opener.onclick = () => {
  list = load();
  refresh();
  renderList();
  dialog.showModal();
  dialog.scrollTop = 0;
};
class SaveStation extends HTMLElement {
  connectedCallback() {
    if (!this.button) {
      this.site = JSON.parse(decodeURIComponent(this.dataset.site));
      this.button = create("button", this);
      this.button.type = "button";
      this.button.onclick = () => change(this.site);
    }
    this.update();
  }
  update() {
    const saved = !!getFavorite(this.site.id);
    this.button.textContent = saved ? "★ Saved" : "☆ Save";
    this.button.setAttribute(
      "aria-label",
      "Save " + this.site.name + " as a favorite",
    );
    this.button.setAttribute("aria-pressed", String(saved));
  }
}
customElements.define("station-save", SaveStation);
window.addEventListener("storage", (event) => {
  if (!event.key || event.key === key) {
    list = load();
    refresh();
  }
});
window.addEventListener("pageshow", () => {
  list = load();
  refresh();
});
refresh();
