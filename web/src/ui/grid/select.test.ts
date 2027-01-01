// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Chosen, choose, drag } from "./select";

const keys = ["a", "b", "c", "d", "e", "f"];
const none: Chosen = { selected: new Set(), active: null, anchor: null };
const shown = (chosen: Chosen) => keys.filter((key) => chosen.selected.has(key)).join("");

test("a click selects one row, with Ctrl it adds or takes away, with Shift it selects all between", () => {
  let now = choose(none, keys, 1, "only", "many");
  expect(shown(now)).toBe("b");
  now = choose(now, keys, 3, "toggle", "many");
  expect(shown(now)).toBe("bd");
  now = choose(now, keys, 5, "range", "many");
  expect(shown(now)).toBe("def");
  now = choose(now, keys, 2, "range", "many");
  expect(shown(now)).toBe("cd");
  now = choose(now, keys, 3, "toggle", "many");
  expect(shown(now)).toBe("c");
});

test("where only one can be selected, Ctrl and Shift change nothing", () => {
  const now = choose(choose(none, keys, 1, "only", "one"), keys, 3, "range", "one");
  expect(shown(now)).toBe("d");
  expect(shown(choose(now, keys, 4, "toggle", "one"))).toBe("e");
  expect(shown(choose(now, keys, 4, "only", "none"))).toBe("d");
});

test("a range starts anew when its first row is gone", () => {
  const now = choose(none, keys, 1, "only", "many");
  expect(choose(now, ["c", "d", "e"], 2, "range", "many").selected).toEqual(new Set(["e"]));
});

test("a drag selects what it goes over; with Ctrl it turns these around and keeps the rest", () => {
  expect(shown(drag(new Set(["f"]), keys, 1, 3, false))).toBe("bcd");
  expect(shown(drag(new Set(["f"]), keys, 3, 1, false))).toBe("bcd");
  expect(shown(drag(new Set(["c", "f"]), keys, 1, 3, true))).toBe("bdf");
});
