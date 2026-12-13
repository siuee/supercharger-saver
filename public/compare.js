import { energyFor } from "./planner.js";
const form = document.querySelector("form");
form.onsubmit = (event) => {
  event.preventDefault();
  const [a, b, c, d] = Array.from(
    form.querySelectorAll("input"),
    (el) => el.valueAsNumber,
  );
  const amount = energyFor(a, b, c);
  const format = (n) =>
    n.toLocaleString(undefined, { maximumFractionDigits: 4 });
  const messages = {
    "model-y": amount
      ? format(amount) + " kWh · estimated cost " + format(amount * d)
      : "Use a capacity up to 200 kWh and a higher target adding at least 1 kWh.",
    membership:
      b > c
        ? "Break-even energy " + format(a / (b - c)) + " kWh per month"
        : "No per-kWh discount at these rates.",
    "home-vs-public":
      "Monthly home " +
      format(a * b) +
      " · public " +
      format(a * c) +
      " · public minus home " +
      format(a * (c - b)),
  };
  document.querySelector("#answer").textContent = messages[form.id];
};
