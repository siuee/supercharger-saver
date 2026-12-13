// Whitelist display fields. Never cache a rate, query or driver position.
export function favoriteRecord(site) {
  const { lat, lng } = site;
  if (
    typeof site.id !== "string" ||
    !site.id ||
    typeof site.name !== "string" ||
    !site.name ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !Number.isFinite(lng) ||
    Math.abs(lng) > 180
  )
    return null;
  return {
    id: site.id,
    name: site.name,
    address: typeof site.address === "string" ? site.address : "",
    lat,
    lng,
  };
}
export function saveControl(site) {
  if (site.id == null) return "";
  const record = favoriteRecord({
    ...site,
    id: String(site.id),
    name: site.network || site.name,
    address: site.address || (site.network ? site.name : ""),
  });
  if (!record) return "";
  return (
    '<station-save data-site="' +
    encodeURIComponent(JSON.stringify(record)) +
    '"></station-save>'
  );
}
export function readFavorites(raw) {
  try {
    const records = JSON.parse(raw);
    if (Array.isArray(records))
      return records.filter(Boolean).map(favoriteRecord).filter(Boolean);
  } catch {}
  return [];
}
