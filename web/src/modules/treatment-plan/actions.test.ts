// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Permission } from "../../app/rights";
import {
  type ActionName,
  actionNames,
  arrange,
  comesLater,
  currentPlanActions,
  notHere,
  rowActions,
  type Situation,
  savedPlanActions,
  selectionActions,
  stateOf,
} from "./actions";
import { goneOf } from "./gone";
import { planAnswer, screenAnswer } from "./invented";

const plans = {
  none: undefined,
  unassigned: planAnswer(1, "Inactive", "Unassigned", { IsUnassigned: true }),
  active: planAnswer(2, "Active", "Now"),
  inactive: planAnswer(3, "Inactive", "Other"),
  saved: planAnswer(4, "Saved", "Shown", { DateTP: "2026-06-14", IsSignedByPatient: true }),
  signed: planAnswer(5, "Saved", "Signed", { IsSignedByPatient: true, IsSignedByPractice: true }),
  declined: planAnswer(6, "Saved", "No", { DateTDeclined: "2026-06-15T10:00:00-07:00" }),
};
const everything: ReadonlySet<ActionName> = new Set([
  ...actionNames,
  "Open",
  "Set Priority",
  "Withdraw Predetermination...",
]);
const withAny = (missing: Situation["rights"]["missing"]): Situation["rights"] => ({
  missing,
  missingAny: (several) => {
    const all = several.map((one) => missing(one));
    return all.every(({ needs, why: reason }) => needs || reason) ? { needs: several } : {};
  },
});
const lacking = (...permissions: Permission[]) =>
  withAny((permission) => (permissions.includes(permission) ? { needs: permission } : {}));
const at = (state: keyof typeof plans, more: Partial<Situation> = {}): Situation => ({
  plan: plans[state],
  hasActive: state !== "none",
  rows: state === "none" ? 0 : 3,
  selected: 0,
  today: "2026-12-31",
  rights: lacking(),
  addsPicked: true,
  built: everything,
  ...more,
});
const names = (actions: readonly { name: string }[]) => actions.map(({ name }) => name);
const why = (actions: readonly { name: string; why?: string | undefined }[], name: ActionName) =>
  actions.find((action) => action.name === name)?.why;

test("the state of a plan", () => {
  for (const [state, plan] of Object.entries(plans)) expect(stateOf(plan)).toBe(state);
});

test("each state has one next step, or none", () => {
  const next = Object.keys(plans).map((state) => arrange(at(state as keyof typeof plans)).first?.name ?? null);
  expect(next).toEqual(["Add Procs", null, "Save TP", "Save TP", "Sign TP", "Print TP", null]);
  expect(arrange(at("active", { rows: 0 })).first?.name).toBe("Add Procs");
  expect(arrange(at("inactive", { rows: 0 })).first).toBeNull();
});

test("nothing of the old toolbar is missing in any state, nothing stands twice, and the rest keeps the old order", () => {
  for (const state of Object.keys(plans) as (keyof typeof plans)[])
    for (const built of [everything, new Set<ActionName>()]) {
      const { first, others, atList, atPlans, more } = arrange(at(state, { built }));
      const shown = [...(first ? [first] : []), ...others, ...atList, ...atPlans];
      const rest = names(more).filter((name) => name !== "Open");
      // The plan's own panel comes first, where there is a plan.
      expect(names(more)).toEqual([...(state === "none" ? [] : ["Open"]), ...rest]);
      const all = [...names(shown), ...rest];
      expect(all.toSorted(), state).toEqual([...actionNames].toSorted());
      expect(others.length).toBeLessThanOrEqual(2);
      expect(rest).toEqual(actionNames.filter((name) => rest.includes(name)));
      // What is off stands under "..." only, and says why.
      for (const action of shown) expect(action.why ?? action.needs).toBeUndefined();
    }
});

test("New TP stands at the end of the plans, and under the rest only when it can't be done", () => {
  expect(names(arrange(at("active")).atPlans)).toEqual(["New TP"]);
  expect(names(arrange(at("none")).atPlans)).toEqual(["New TP"]);
  const { atPlans, more } = arrange(at("active", { rights: lacking("TPModule", "ChartModule") }));
  expect(atPlans).toEqual([]);
  expect(more.find(({ name }) => name === "New TP")?.needs).toEqual(["TPModule", "ChartModule"]);
});

test("as long as nothing is built no button is filled, and everything says where it is", () => {
  const { first, others, atList, atPlans, more } = arrange(at("active", { built: new Set() }));
  expect([first, others, atList, atPlans]).toEqual([null, [], [], []]);
  expect(more.every(({ why }) => why === notHere || why === comesLater)).toBe(true);
});

test("the reason is what one can change: the plan, the selection, then the permission", () => {
  const reason = (state: keyof typeof plans, name: ActionName, more: Partial<Situation> = {}) =>
    why(arrange(at(state, more)).more, name);
  expect(reason("active", "Sign TP")).toBe("You may only sign a saved TP. Use Save TP first.");
  expect(reason("declined", "Sign TP")).toContain("declined this plan");
  expect(reason("inactive", "Add Procs")).toBe("Select the Active treatment plan first.");
  expect(reason("inactive", "Add Procs", { hasActive: false })).toBeUndefined();
  expect(reason("saved", "Discount")).toContain("does not change");
  expect(reason("active", "Delete")).toBe("Select procedures first.");
  expect(reason("inactive", "Delete", { selected: 1 })).toBe("Select the Active treatment plan first.");
  expect(reason("none", "Print TP")).toBe("There is no treatment plan yet.");
  const { first, more } = arrange(at("saved", { rights: lacking("TreatPlanSign") }));
  expect(first).toBeNull();
  expect(more.find(({ name }) => name === "Sign TP")?.needs).toBe("TreatPlanSign");
});

test("one of several permissions is enough, and a day goes along where it counts", () => {
  expect(arrange(at("active", { rights: lacking("TPModule") })).first?.name).toBe("Save TP");
  expect(arrange(at("active", { rights: lacking("TPModule", "TreatPlanEdit") })).first).toBeNull();
  const days: (string | undefined)[] = [];
  arrange(
    at("saved", {
      rights: withAny((permission, about) => {
        if (permission === "TreatPlanSign") days.push(about?.day);
        return {};
      }),
    }),
  );
  expect(days).toEqual(["2026-06-14"]);
});

test("the menu of a row: open, the old buttons in their order, and the old entry only for what went out", () => {
  const one = at("active", { selected: 1 });
  expect(names(rowActions(one))).toEqual(
    ["Open", "Set Priority", "PreAuthorization", "Discount", "Lab Case", "Consent", "Save TP", "Delete"].concat([
      "Plan Appt",
      "Plan + Release",
      "Schedule",
    ]),
  );
  expect(names(rowActions(one, "Sent")).at(-1)).toBe("Withdraw Predetermination...");
  expect(names(rowActions(one, "Waiting"))).not.toContain("Withdraw Predetermination...");
  expect(why(rowActions({ ...one, selected: 2 }), "Open")).toBe("Select one procedure.");
});

test("a row of a saved plan has what can be done with a copy", () => {
  expect(names(rowActions(at("saved", { selected: 1 }), "Sent"))).toEqual([
    "Open",
    "Set Priority",
    "Delete",
    "Lab Case",
    "Consent",
  ]);
  // One signature is enough: nothing of the plan changes any more.
  expect(why(rowActions(at("saved", { selected: 1 })), "Delete")).toBe("The plan is signed.");
  expect(why(rowActions(at("saved", { selected: 1 })), "Set Priority")).toBe("The plan is signed.");
  const unsigned = planAnswer(7, "Saved", "New", { DateTP: "2026-06-14" });
  const rights = lacking("TreatPlanEdit");
  const remove = rowActions({ ...at("saved", { selected: 1, rights }), plan: unsigned }).find(
    ({ name }) => name === "Delete",
  );
  expect(remove?.needs).toBe("TreatPlanEdit");
});

test("the bar for several rows has the same, without opening", () => {
  const { others, more } = selectionActions(at("active", { selected: 2 }));
  expect(names(others)).toEqual(["Set Priority", "Plan Appt", "Schedule"]);
  expect([...names(others), ...names(more)].toSorted()).toEqual(
    names(rowActions(at("active", { selected: 2 })))
      .filter((name) => name !== "Open")
      .toSorted(),
  );
});

test("a deleted patient is named by nothing", () => {
  const screen = screenAnswer(912);
  expect(goneOf(screen)).toBeNull();
  const gone = goneOf({ Patient: { ...screen.Patient, LName: "Sample", PatStatus: "Deleted" } });
  expect(gone?.title).toBe("Selected patient has been deleted by another workstation.");
  expect(JSON.stringify(gone)).not.toMatch(/Sample|912/);
});

test("what stands in the way of Save TP and Plan Appt is said, and the kind of discount counts for the permission", () => {
  const { first, more } = arrange(at("active", { whyNotSaved: "Set the day first." }));
  expect(first).toBeNull();
  expect(why(more, "Save TP")).toBe("Set the day first.");
  const planned = rowActions(at("active", { selected: 1, isPlanned: true }));
  expect(why(planned, "Plan Appt")).toContain("planned appointment already");
  expect(why(planned, "Schedule")).toBeUndefined();
  const asked: unknown[] = [];
  const missing: Situation["rights"]["missing"] = (permission, about) => {
    if (permission === "AdjustmentCreate") asked.push(about);
    return {};
  };
  arrange(at("active", { discountType: 77, rights: withAny(missing) }));
  expect(asked).toEqual([{ day: "2026-12-31", key: 77 }]);
});

test("a saved plan's priorities need the right to edit it, those of a current one the module", () => {
  const unsigned = planAnswer(7, "Saved", "New", { DateTP: "2026-06-14" });
  const needs = (situation: Situation) => rowActions(situation).find(({ name }) => name === "Set Priority")?.needs;
  const rights = lacking("TreatPlanEdit");
  expect(needs({ ...at("saved", { selected: 1, rights }), plan: unsigned })).toBe("TreatPlanEdit");
  expect(needs(at("active", { selected: 1, rights }))).toBeUndefined();
  expect(needs(at("active", { selected: 1, rights: lacking("TPModule", "ChartModule") }))).toEqual([
    "TPModule",
    "ChartModule",
  ]);
});

test("the panel of a current plan: the active one is neither made active nor deleted", () => {
  const plain = { isActive: false, isNew: false, isUnassigned: false };
  expect(currentPlanActions(plain, lacking())).toEqual({ save: {}, makeActive: {}, remove: {} });
  const active = currentPlanActions({ ...plain, isActive: true }, lacking());
  expect(active).toMatchObject({ save: {}, makeActive: { why: "This is the active plan." } });
  expect(active.remove.why).toContain("Make another plan active first");
  const unassigned = currentPlanActions({ ...plain, isUnassigned: true }, lacking());
  expect(unassigned.save.why).toContain("Make it active first");
  expect(unassigned.makeActive).toEqual({});
  expect(currentPlanActions({ ...plain, isNew: true }, lacking()).remove.why).toContain("isn't saved yet");
  expect(currentPlanActions(plain, lacking("TPModule", "ChartModule")).save).toEqual({
    needs: ["TPModule", "ChartModule"],
  });
});

test("the panel of a saved plan, field by field", () => {
  const plan = { DateTP: "2026-06-14", isSigned: false, isLocked: false };
  const free = savedPlanActions(plan, lacking());
  expect(free).toMatchObject({ fields: {}, heading: {}, presenter: {}, remove: {} });
  expect(free.clearSignature.why).toContain("isn't signed");
  // Who may sign may give it another heading, and nothing else.
  const signer = savedPlanActions(plan, lacking("TreatPlanEdit"));
  expect(signer).toMatchObject({
    heading: {},
    fields: { needs: "TreatPlanEdit" },
    presenter: { needs: "TreatPlanEdit" },
  });
  expect(savedPlanActions(plan, lacking("TreatPlanPresenterEdit")).presenter.needs).toBe("TreatPlanPresenterEdit");
  const signed = savedPlanActions({ ...plan, isSigned: true, isLocked: true }, lacking());
  expect([signed.fields.why, signed.heading.why, signed.presenter.why].every((text) => text?.includes("cleared"))).toBe(
    true,
  );
  expect(signed.clearSignature).toEqual({});
  expect(signed.remove.why).toBe("Clear the signature first.");
  const cleared = savedPlanActions({ ...plan, isSigned: true, isLocked: false }, lacking());
  expect(cleared.fields).toEqual({});
  expect(cleared.remove.why).toContain("Save first");
});

test("Print TP is there when the plan can be drawn, and stands beside what comes next", () => {
  const without = new Set([...everything].filter((name) => name !== "Print TP"));
  const shown = (more: Partial<Situation>) => arrange(at("active", { built: without, ...more }));
  expect(why(shown({}).more, "Print TP")).toBe(comesLater);
  expect(names(shown({ drawsPaper: true }).others)).toContain("Print TP");
  const notKept = shown({ drawsPaper: true, whyNoPaper: "No copy is kept." });
  expect(names(notKept.others)).not.toContain("Print TP");
  expect(why(notKept.more, "Print TP")).toBe("No copy is kept.");
});
