// SPDX-License-Identifier: AGPL-3.0-or-later
// Letters and labels for the made-up web server (dev/world.mjs).
import { refuse } from "../../../../dev/world.mjs";
import { makeLetters, routeOf } from "./letters.mjs";

export { lists } from "./letters.mjs";
export const rights = ["ProcComplCreate", "ProcCompleteNote", "ChartModule"];

const address = "/patients/912/communication";
/** Does it once: each step is tried until it could. */
const press = (where, name) => `(() => {
  const all = [...document.querySelectorAll(${JSON.stringify(where)})];
  const one = all.find((each) => (each.getAttribute("aria-label") ?? each.textContent).includes(${JSON.stringify(name)}));
  one?.click();
  return Boolean(one);
})()`;
const has = (words) => `document.querySelector("aside")?.innerText.includes(${JSON.stringify(words)})`;
const panel = [press("header button", "New"), press("[role=menuitem]", "Letter or label"), has("Letter to")];
const part = (name) => [...panel, press("aside label, aside button, aside a", name)];
export const opened = [
  { name: "A letter to a patient", address, steps: panel },
  {
    name: "Letter Merge",
    address,
    steps: [
      ...part("Letter Merge"),
      has("older format"),
      `(() => {
        const letters = [...document.querySelectorAll("aside select")][1];
        const welcome = [...(letters?.options ?? [])].find((one) => one.text === "Welcome");
        if (!welcome) return false;
        letters.value = welcome.value;
        letters.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`,
      has("made-up practice"),
    ],
  },
  {
    name: "A chart letter",
    address,
    steps: [...part("Chart Letters"), press("aside li button", "Insurance appeal"), has("Stored hash")],
  },
  { name: "A label", address, steps: [...part("Labels"), has("12 Example Street")] },
];

export const begin = ({ today, change }) => {
  const routes = makeLetters({ today, refuse, change });
  return (asked) => {
    const found = routeOf(routes, asked.method, asked.path);
    return found?.route({ ...asked, number: found.number });
  };
};
