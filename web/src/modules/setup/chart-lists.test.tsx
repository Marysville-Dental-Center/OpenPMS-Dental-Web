// SPDX-License-Identifier: AGPL-3.0-or-later
// Ortho hardware, prescriptions and perio of Setup: what the rules say, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { all323, depthsAt, perioPage, withDepths } from "./chart/pages";
import { bodyOf, draftOf, mismatches } from "./chart/rx";
import { readTeeth, teethOf, teethShown, withTooth } from "./chart/teeth";
import { faultOf, type Row, type See } from "./preferences/rows";
import { openAt } from "./testing";

giveSizes();

test("the teeth of an ortho prescription, typed and clicked", () => {
  expect(teethShown("6,27", "Elastic", "palmer")).toBe("UR3,LR3");
  expect(readTeeth("ur3, lr3", "Elastic", "palmer").stored).toBe("6,27");
  expect(readTeeth("UR6-UL6", "Wire", "palmer").stored).toBe("3-14");
  expect(readTeeth("", "Bracket", "palmer").stored).toBe("");
  expect(readTeeth("UR6", "Wire", "palmer").fault).toMatch(/Only two teeth/);
  expect(readTeeth("UR6-LR6", "Wire", "palmer").fault).toMatch(/same arch/);
  expect(readTeeth("X9", "Bracket", "palmer").fault).toBe("X9 is not a valid tooth number.");
  expect(teethOf("14-12", "Wire")).toEqual(["12", "13", "14"]);
  expect(withTooth("6,8", "Bracket", "7")).toBe("6,7,8");
  expect(withTooth("6,8", "Bracket", "8")).toBe("6");
  expect(withTooth("14", "Wire", "3")).toBe("3-14");
  expect(withTooth("14", "Wire", "20")).toBe("20");
  expect(withTooth("3-14", "Wire", "5")).toBe("5");
});

test("the usual depths: one number for each site, or none at all", () => {
  const rows = perioPage.groups.flatMap((group) => group.rows) as readonly Row[];
  const fault = (name: string, value: string) => {
    const row = rows.find((one) => one.name === name);
    return row && faultOf(row, value, {} as See);
  };
  const one = withDepths("", 1, 0, "3a2");
  expect(depthsAt(one, 1, 0)).toBe("32");
  expect(fault("PerioDefaultProbeDepths", one)).toMatch(/all 4 rows/);
  expect(withDepths(one, 1, 0, "")).toBe("");
  expect(fault("PerioDefaultProbeDepths", all323)).toBeNull();
  expect(fault("PerioDefaultProbeDepths", "")).toBeNull();
  expect(depthsAt("32", 0, 0)).toBe("");
  expect(fault("PerioAutoSaveSeconds", "0")).toBeNull();
  expect(fault("PerioAutoSaveSeconds", "9")).toMatch(/10 to 3600/);
  expect(fault("PerioAutoSaveSeconds", "3601")).not.toBeNull();
});

test("a prescription with its alerts, and what differs between two", () => {
  const draft = draftOf({ Drug: "A" }, [{ RxAlertNum: 5, AllergyDefNum: 7, DiseaseDefNum: null }]);
  const fresh = { key: -1, kind: "MedicationNum", of: 2, NotificationMsg: "x", IsHighSignificance: true } as const;
  expect(bodyOf({ ...draft, alerts: [...draft.alerts, fresh] }, 3)).toMatchObject({
    RxDefNum: 3,
    Alerts: [
      { RxAlertNum: 5, AllergyDefNum: 7 },
      { MedicationNum: 2, NotificationMsg: "x" },
    ],
  });
  expect(mismatches({ Drug: "A", Sig: "s" }, [{ Drug: "B", Sig: "" }])).toEqual(["Prescription Drug Name"]);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("ortho: a favorite for a wire, its ends clicked", async () => {
  const { last } = openAt("/setup/chart/ortho");
  await screen.findByText("Upper front, clear");
  fireEvent.click(screen.getAllByRole("button", { name: "Add" }).at(-1) as HTMLElement);
  fireEvent.change(await screen.findByLabelText(/^Description/), { target: { value: "Short wire" } });
  const spec = screen.getByLabelText<HTMLSelectElement>("Hardware Spec");
  const at = [...spec.options].find(({ text }) => text === "Round wire 14")?.value;
  fireEvent.change(spec, { target: { value: at } });
  press("UR3");
  press("UL3");
  expect(screen.getByRole("button", { name: "UR1" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByLabelText<HTMLInputElement>("Tooth Range").value).toBe("UR3-UL3");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/orthorxs")?.body).toEqual({
      Description: "Short wire",
      OrthoHardwareSpecNum: 6304,
      ToothRange: "6-11",
      ItemOrder: 3,
    }),
  );
});

test("perio: the next tooth by itself, and all saved at once", async () => {
  const { last } = openAt("/setup/chart/perio");
  const field = await screen.findByLabelText<HTMLInputElement>("Upper Facial, tooth 1");
  expect(field.value).toBe("434");
  press("Empty all");
  field.focus();
  fireEvent.change(field, { target: { value: "323" } });
  expect(document.activeElement).toBe(screen.getByLabelText("Upper Facial, tooth 2"));
  press("Save");
  await screen.findByText(/Fill out all 4 rows/);
  press("Set All 323");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() =>
    expect(JSON.stringify(last("POST /api/v1/preferences/Save")?.body ?? {})).toContain("323".repeat(64)),
  );
});

test("prescriptions: one is changed, and two become one", async () => {
  const { last } = openAt("/setup/chart/prescriptions", { has: ["Setup", "RxMerge"] });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up antibiotic 5 mg" }));
  const alert = await screen.findByLabelText<HTMLInputElement>("Custom message, instead of the usual one");
  expect(alert.value).toBe("Ask first.");
  await expectNoAxeFaults();
  fireEvent.change(alert, { target: { value: "Ask twice." } });
  press("Save");
  fireEvent.click(await screen.findByRole("button", { name: "Save without it" }));
  await waitFor(() =>
    expect(last("POST /api/v1/rxdefs/Save")?.body).toMatchObject({ Alerts: [{ NotificationMsg: "Ask twice." }] }),
  );
  await waitFor(() => expect(screen.queryByText("Edit Rx Template")).toBeNull());
  fireEvent.click(screen.getByLabelText("Select Made-up antibiotic 5 mg"));
  fireEvent.click(screen.getByLabelText("Select Made-up antibiotic, liquid"));
  press("Combine");
  fireEvent.click(await screen.findByRole("button", { name: /^Made-up antibiotic 5 mg, / }));
  await screen.findByText(/Prescription Drug Name/);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Combine" }));
  await waitFor(() => expect(last("POST /api/v1/rxdefs/Merge")).toBeDefined());
});
