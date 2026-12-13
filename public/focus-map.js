// Preserve independent actions, keyboard navigation and text selection.
export function enableCards(root, select) {
  root.addEventListener("click", (event) => {
    const card = event.target.closest("article");
    if (
      !card ||
      event.target.closest("a,button,summary,input,select") ||
      card.contains(event.target.closest("details")) ||
      window.getSelection()?.toString()
    )
      return;
    const action = card.querySelector(".locate-card");
    if (action) action.click();
  });
  if (select)
    root.addEventListener("click", (event) => {
      const button = event.target.closest("button.locate-card");
      if (button) select(button.dataset.marker);
    });
}
export function centerMarker(map, markers, key) {
  const selected = markers.get(key);
  if (!selected) return;
  for (const [id, m] of markers) {
    m.getElement()?.classList.toggle("picked", id === key);
    m.setZIndexOffset(id === key ? 10000 : m.baseOffset || 0);
    m.closeTooltip();
  }
  map.invalidateSize({ animate: false });
  map.setView(selected.getLatLng(), 15, { animate: false });
  selected.openTooltip();
  const panel = map.getContainer();
  panel.scrollIntoView({ block: "center" });
  selected.getElement()?.focus({ preventScroll: true });
}
