import { appendFile } from "node:fs/promises";
import { API, shouldImportSnapshot } from "../lib/price-api.js";

async function readJson(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  if (!response.ok) throw Error(`${url} returned HTTP ${response.status}`);
  return response.json();
}

const [source, site] = await Promise.all([
  readJson(API),
  readJson("https://supercharger-saver.vercel.app/api/status"),
]);
// Use the stored source timestamp. An import may have run much later than publication.
const ready = shouldImportSnapshot(source, site);
console.log(ready ? "New snapshot ready to import" : "Published snapshot already imported");
if (process.env.GITHUB_OUTPUT) {
  await appendFile(process.env.GITHUB_OUTPUT, `ready=${ready}\n`);
}
