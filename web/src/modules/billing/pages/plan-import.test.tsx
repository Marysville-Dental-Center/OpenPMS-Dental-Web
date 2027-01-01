// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { memberFile, otherFile } from "../made-up/members.mjs";
import { open } from "../testing";

giveSizes();
const has = ["InsPlanEdit", "PatientEdit", "FamilyModule"];
const written = "POST /insplans/ImportMember";
const give = async (text: string, name = "members.834") => {
  const input = await screen.findByLabelText("834 file");
  fireEvent.change(input, { target: { files: [new File([text], name)] } });
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const answer = async (button: string) => {
  const box = await screen.findByRole("dialog");
  const text = box.textContent;
  fireEvent.click(within(box).getByRole("button", { name: button }));
  await waitFor(() => expect(box.isConnected).toBe(false));
  return text;
};
const list = () => screen.findByRole("grid", { name: "Members of the file" });

test("a file that is no 834 is refused, and nothing is asked", async () => {
  const { of } = open("/insurance/plan-import", { has });
  await give(otherFile, "claims.txt");
  await screen.findByText(/claims\.txt: This file is in X12 format, but it is not an 834 document\./);
  expect(of("POST /patients/Search")).toHaveLength(0);
  await expectNoAxeFaults();
});

test("a file that can't be read says so, and not that the server is away", async () => {
  open("/insurance/plan-import", { has });
  const input = await screen.findByLabelText("834 file");
  const file = Object.assign(new File([""], "gone.834"), { text: () => Promise.reject(new DOMException("gone")) });
  fireEvent.change(input, { target: { files: [file] } });
  await screen.findByText(/^gone\.834 can't be read/);
});

test("its members show first, and after a question each is written", async () => {
  const { of } = open("/insurance/plan-import", { has });
  await give(memberFile);
  const grid = await list();
  expect(within(grid).getByText("Unknown")).toBeTruthy();
  expect(within(grid).getByText("Multiple")).toBeTruthy();
  expect(document.body.textContent).not.toContain("000000912");
  await expectNoAxeFaults();
  press("Import 5 members");
  expect(of(written)).toHaveLength(0);
  const asked = await answer("Import");
  expect(asked).toContain("New patients: 1.");
  expect(asked).toContain("as several patients have this name and birth date: 1.");
  await screen.findByRole("heading", { name: "Done" });
  // Hugo fits two patients, so nobody is guessed.
  expect(of(written).map(({ body }) => body.PatNum)).toEqual([912, 913, 440, 1821]);
  expect(of(written)[3]?.body).toMatchObject({ EmployerNum: 31, Relationship: "Self", DropOthers: false });
  expect(of("POST /patients").map(({ body }) => body.LName)).toEqual(["Example"]);
  expect(of("PUT /patients/912")[0]?.body).toMatchObject({ Source: "Ins834", SameForFamily: [] });
  expect(screen.getByText("Demo, Leo, Sample Insurance: group number")).toBeTruthy();
  // Who was not imported stays in the list.
  expect(within(screen.getByRole("grid")).getByText("Mock, Hugo")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Import 1 member" })).toBeTruthy();
});

test("canceled: nothing is written", async () => {
  const { asked } = open("/insurance/plan-import", { has });
  await give(memberFile);
  await list();
  press("Import 5 members");
  await answer("Cancel");
  expect(asked.filter(({ name }) => !name.startsWith("GET") && name !== "POST /patients/Search")).toHaveLength(0);
});

test("replacing the plans is asked about, and the choice is kept", async () => {
  const { of } = open("/insurance/plan-import", { has });
  await give(memberFile);
  await list();
  fireEvent.click(screen.getByRole("checkbox", { name: /^Drop all existing patient plans/ }));
  press("Import 5 members");
  expect(await answer("Import")).toContain("automatically replaced with the new plans");
  await screen.findByRole("heading", { name: "Done" });
  expect(of(written).every(({ body }) => body.DropOthers)).toBe(true);
  expect(of("POST /preferences/Save")[0]?.body.Items).toContainEqual(
    expect.objectContaining({ PrefName: "Ins834DropExistingPatPlans", ValueString: "1" }),
  );
});

test("one that is refused doesn't stop the rest; no answer does", async () => {
  for (const [status, tried] of [
    [422, 4],
    [503, 1],
  ] as const) {
    const { of } = open("/insurance/plan-import", {
      has,
      instead: ({ name, body }) => {
        if (name !== written || (status === 422 && body.PatNum !== 912)) return undefined;
        throw new Refusal(status, "not_now", "Not now", { detail: "Made up." });
      },
    });
    await give(memberFile);
    await list();
    press("Import 5 members");
    await answer("Import");
    await screen.findByRole("heading", { name: "Done" });
    expect(of(written)).toHaveLength(tried);
    expect(screen.getByText(/^Demo, Ines: /)).toBeTruthy();
    expect(screen.queryByText(/the rest was not tried/) !== null).toBe(status === 503);
  }
});

test("when nobody can say who they are, nothing starts", async () => {
  open("/insurance/plan-import", {
    has,
    instead: ({ name }) => (name === "POST /patients/Search" ? { Items: [], HasMore: false } : undefined),
  });
  await give(memberFile);
  await screen.findByText(/could not say which patients these are/);
  expect(screen.queryByRole("grid")).toBeNull();
});

test("a new patient without an answer is asked about, made once, and the rest goes on", async () => {
  let isLost = true;
  const { of } = open("/insurance/plan-import", {
    has,
    instead: ({ name }) => {
      if (name !== "POST /patients" || !isLost) return undefined;
      isLost = false;
      throw new TypeError("Failed to fetch");
    },
  });
  // Without a birth date nobody is found by name, so only the key tells that it is the same one.
  await give(memberFile.replace("DMG*D8*19720430*F~", ""));
  await list();
  press("Import 5 members");
  await answer("Import");
  await screen.findByText(/^No answer came, so the new patient may be saved already/);
  press("Save again");
  await screen.findByRole("heading", { name: "Done" });
  const keys = of("POST /patients").map(({ headers }) => headers.get("Idempotency-Key"));
  expect(keys).toEqual([keys[0], keys[0]]);
  expect(of(written)).toHaveLength(4);
});

test("who has died by the file gets the beginning of that day by the practice's clocks, known or new", async () => {
  const { of } = open("/insurance/plan-import", { has });
  const begin = "INS*Y*18*021**A***FT";
  const died = (file: string, id: string, day: string) =>
    file.replace(`${begin}~\nREF*0F*${id}~`, `${begin}***D8*${day}~\nREF*0F*${id}~`);
  await give(died(died(memberFile, "TEST0440", "20261103"), "TEST0821", "20260704"));
  await list();
  press("Import 5 members");
  await answer("Import");
  await screen.findByRole("heading", { name: "Done" });
  expect(of("PUT /patients/440")[0]?.body).toMatchObject({ DateTimeDeceased: "2026-11-03T00:00:00-08:00" });
  // In summer time.
  expect(of("POST /patients")[0]?.body).toMatchObject({ DateTimeDeceased: "2026-07-04T00:00:00-07:00" });
});

test("the races of a patient who is there already are replaced by those of the file", async () => {
  const { of } = open("/insurance/plan-import", { has });
  // The fifth part of the member's line, for everybody in this file.
  await give(memberFile.replaceAll(/^(DMG\*D8\*\d+\*[MFU])~$/gm, "$1**B~"));
  await list();
  press("Import 5 members");
  await answer("Import");
  await screen.findByRole("heading", { name: "Done" });
  const bodies = of("POST /patientraces/Replace").map(({ body }) => body);
  expect(bodies.map(({ PatNum }) => PatNum)).toEqual([912, 913, 440]);
  for (const { CdcrecCodes } of bodies) expect(CdcrecCodes).toEqual([expect.stringMatching(/^\d{4}-\d$/)]);
});
