import { plan, candidates } from "./optimizer.js";
self.onmessage = ({ data: { data, options, departure } }) => {
  let wider = false,
    mixed = false;
  function calculate() {
    const rows = candidates(data, options);
    mixed =
      new Set(rows.filter((s) => s.book).map((s) => s.book.currency)).size > 1;
    const run = (ms) =>
      plan(data, rows, { ...options, fast: mixed || options.fast }, ms);
    return { run, result: run(departure) };
  }
  let { run, result } = calculate();
  if (!result && options.width === 15) {
    wider = true;
    options.width = 35;
    ({ run, result } = calculate());
  }
  const alternative =
    result && !mixed && !options.fast && result.stops.length
      ? plan(
          data,
          candidates(data, options),
          { ...options, fast: true },
          departure,
        )
      : null;
  postMessage({ plan: result, wider, mixed, alternative });
  const hours = [];
  if (result?.stops.length && !mixed) {
    for (let i = 0; i < 24; i++) {
      const r = i ? run(departure + i * 3600000) : result;
      if (r && !r.unknown && r.stops.length)
        hours.push({
          cost: r.cost,
          currency: r.stops[0].site.book.currency,
          time: r.time,
          departure: r.departure,
        });
    }
  }
  postMessage({ hours: hours.sort((a, b) => a.cost - b.cost) });
};
