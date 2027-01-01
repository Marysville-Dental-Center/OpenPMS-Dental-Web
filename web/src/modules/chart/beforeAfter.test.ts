// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test, vi } from "vitest";
import { entryFor } from "./beforeAfter";

const about = { ProcNum: 5001, ComparisonNums: [41, 42], Missing: null };

test("the menu of a completed procedure leads to its before and after, or says why there is none", () => {
  const go = vi.fn();
  const entry = (more: object) => entryFor({ ...about, ...more }, 912, go);
  const ready = entry({ State: "Ready", IsShared: false });
  expect(ready.text).toBe("Before and after, ready");
  ready.onSelect();
  expect(go).toHaveBeenLastCalledWith("/patients/912/images");
  const unsure = entry({ State: "ToLookAt" });
  expect(unsure.text).toBe("Before and after, to look at");
  unsure.onSelect();
  expect(go).toHaveBeenLastCalledWith("/patients/912/images?comparison=41");
  expect(entry({ State: "Ready", IsShared: true }).text).toBe("Before and after, shared");
  expect(entry({ State: "Made" }).text).toBe("Before and after");

  const none = entry({ ComparisonNums: [], Missing: "Before" });
  expect(none.why).toBe("There is no picture from before this treatment.");
  expect(entry({ ComparisonNums: [] }).why).toMatch(/didn't fit together/);
  go.mockClear();
  none.onSelect();
  expect(go).not.toHaveBeenCalled();
});
