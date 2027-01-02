// SPDX-License-Identifier: AGPL-3.0-or-later
// Referral sources: which show, what is saved, and the page with its communications against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  changeOf,
  draftOf,
  entriesShown,
  isOfClinic,
  needsTrust,
  ofPatient,
  phoneShown,
  phoneStored,
  phoneTyped,
  type Referral,
  referralFault,
  showsReferral,
  ssnStored,
} from "./lists/referral";
import { openAt } from "./testing";

giveSizes();

test("which sources show", () => {
  const all = { Patient: true, Doctor: true, Other: true, "Preferred Only": false, Hidden: false };
  const row = (more: object) => ({ PatNum: null, IsDoctor: false, IsHidden: false, IsPreferred: false, ...more });
  const shows = (more: object, sieve = {}) => showsReferral(row(more) as Referral, { ...all, ...sieve });
  expect([shows({}), shows({ IsHidden: true }), shows({ IsHidden: true }, { Hidden: true })]).toEqual([
    true,
    false,
    true,
  ]);
  expect([shows({ PatNum: 1 }, { Patient: false }), shows({ PatNum: 1 }, { Other: false })]).toEqual([false, true]);
  expect([shows({ IsDoctor: true }, { Doctor: false }), shows({ IsDoctor: true }, { Other: false })]).toEqual([
    false,
    true,
  ]);
  expect([shows({}, { Other: false }), shows({}, { "Preferred Only": true })]).toEqual([false, false]);
});

test("by clinic: one without a clinic belongs to all", () => {
  const links = [{ ReferralNum: 1, ClinicNum: 7 }];
  expect([
    isOfClinic(1, links, "all", null),
    isOfClinic(1, links, "all", [8]),
    isOfClinic(2, links, "all", [8]),
  ]).toEqual([true, false, true]);
  expect([isOfClinic(1, links, 7, null), isOfClinic(2, links, 7, null)]).toEqual([true, false]);
  expect([isOfClinic(1, links, "none", null), isOfClinic(2, links, "none", null)]).toEqual([false, true]);
});

test("phones and numbers as they are stored", () => {
  expect([phoneTyped("5035550101", "en-US"), phoneTyped("5035550101", "en-GB")]).toEqual([
    "(503)555-0101",
    "5035550101",
  ]);
  expect([phoneStored("(555) 555-0131"), phoneStored(" 555-0131 x2 "), phoneShown("5555550131")]).toEqual([
    "5555550131",
    "555-0131 x2",
    "(555)555-0131",
  ]);
  expect([ssnStored("000-12-3456"), ssnStored(" A-1 ")]).toEqual(["000123456", "A-1"]);
  const first = draftOf({ LName: "A", Telephone: "5555550131" });
  expect(changeOf({ ...first, Note: "x" }, first)).toEqual({ Note: "x" });
  expect(referralFault({ ...first, LName: "" }, first)).toMatch(/last name/);
  expect(referralFault({ ...first, Telephone: "5".repeat(31) }, first)).toMatch(/30/);
  expect(referralFault({ ...first, SSN: "1234567890" }, first)).toMatch(/nine/);
  expect(ofPatient({ LName: "B", HmPhone: "(555)555-0100", WirelessPhone: "1", State: "Example" })).toMatchObject({
    Telephone: "5555550100",
    Phone2: "1",
    ST: "Ex",
  });
});

test("anchored entries come first, then the newest", () => {
  const entry = (CommDateTime: string, CommReferralBehavior: "None" | "TopAnchored" | "Hidden") => ({
    CommDateTime,
    CommReferralBehavior,
  });
  const all = [
    entry("2026-01", "TopAnchored"),
    entry("2026-02", "None"),
    entry("2026-03", "None"),
    entry("2026-04", "Hidden"),
  ];
  expect(entriesShown(all, false).map((one) => one.CommDateTime)).toEqual(["2026-01", "2026-03", "2026-02"]);
  expect(entriesShown(all, true)).toHaveLength(4);
});

const has = ["ReferralAdd", "ReferralEdit", "PatientSSNView"];
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("a doctor: the number shows when one asks, and an entry is saved by itself", async () => {
  const { last } = openAt("/lists/referrals", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Example" }));
  await screen.findByText("Patients referred TO this referral: 4");
  await screen.findByText("Card for three patients");
  expect(screen.queryByText("Old number")).toBeNull();
  await expectNoAxeFaults();
  press("View SSN");
  expect(screen.getByLabelText<HTMLInputElement>(/^SSN or TIN/).value).toBe("000000001");
  press("Add Comm");
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Asked for pictures. " } });
  // An auto note stands over it, and goes in behind what was written.
  press("Auto Note");
  fireEvent.click(await screen.findByRole("combobox", { name: "Select Auto Note" }));
  fireEvent.click(await screen.findByRole("option", { name: /^Made-up visit/ }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Insert" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  press("Insert");
  await screen.findByRole("button", { name: "Save Comm" });
  const words = "Asked for pictures. Nothing to note.";
  expect(screen.getByLabelText<HTMLTextAreaElement>("Note").value).toBe(words);
  press("Save Comm");
  await waitFor(() =>
    expect(last("POST /api/v1/commlogs/Batch")?.body).toEqual({
      Origin: "Referral",
      Items: [
        {
          ReferralNum: 4581,
          CommType: 4241,
          Mode_: "None",
          SentOrReceived: "Neither",
          Note: words,
          CommReferralBehavior: "None",
        },
      ],
    }),
  );
  await screen.findByText(words);
  fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Books within a week" } });
  press("Save");
  await waitFor(() => expect(last("PUT /api/v1/referrals/{}")?.body).toEqual({ Note: "Books within a week" }));
});

test("what a patient's record has isn't changed here", async () => {
  openAt("/lists/referrals", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Demo" }));
  expect((await screen.findByLabelText<HTMLInputElement>(/^Last Name/)).readOnly).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>("Other Phone").readOnly).toBe(false);
});

test("a new one of the same name is asked about", async () => {
  const { last } = openAt("/lists/referrals", { has });
  await screen.findByRole("button", { name: "Website" });
  press("Add");
  fireEvent.click(await screen.findByRole("button", { name: "No, somebody else" }));
  fireEvent.change(await screen.findByLabelText(/^Last Name/), { target: { value: "Website" } });
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Add" }));
  await waitFor(() => expect(last("POST /api/v1/referrals")?.body).toEqual({ LName: "Website", DuplicateOk: true }));
});

test("what was said with a new source waits for it, and is sent again when only that failed", async () => {
  const { last } = openAt("/lists/referrals", { has });
  await screen.findByRole("button", { name: "Website" });
  press("Add");
  fireEvent.click(await screen.findByRole("button", { name: "No, somebody else" }));
  fireEvent.change(await screen.findByLabelText(/^Last Name/), { target: { value: "Muster" } });
  fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "5035550101" } });
  expect(screen.getByLabelText<HTMLInputElement>("Phone").value).toBe("(503)555-0101");
  press("Add Comm");
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Asked for a card" } });
  // Half written: nothing of it gets lost.
  press("Save");
  await screen.findByText(/^The communication that you are writing/);
  press("Save Comm");
  await screen.findByText("Asked for a card");
  expect(last("POST /api/v1/commlogs/Batch")).toBeUndefined();
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/commlogs/Batch")).toBeTruthy());
  expect(last("POST /api/v1/referrals")?.body).toEqual({
    LName: "Muster",
    Telephone: "5035550101",
    DuplicateOk: false,
  });
  const Items = last("POST /api/v1/commlogs/Batch")?.body?.Items as { ReferralNum: number; Note: string }[];
  expect(Items).toMatchObject([{ Note: "Asked for a card", CommType: 4241 }]);
  expect(Items[0]?.ReferralNum).toBeGreaterThan(4584);
});

test("without the permission to change one the title says so, and in Canada the fields have its names", async () => {
  openAt("/lists/referrals", {
    has: ["ReferralAdd"],
    lists: { Prefs: [{ PrefName: "LanguageAndRegion", ValueString: "en-CA" }] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Example" }));
  await screen.findByRole("heading", { name: "Edit Referral - Read Only" });
  for (const name of ["Province", "Postal Code"]) expect(screen.getByLabelText(name)).toBeTruthy();
  expect(screen.getByRole("button", { name: "View CDA Number" })).toBeTruthy();
  expect(screen.queryByLabelText("It is")).toBeNull();
});

test("an address is trusted before the source is saved, and nothing is saved when it can't be", async () => {
  const { last, routes, asked } = openAt("/lists/referrals", { has: [...has, "EmailSend"] });
  let isFound = false;
  routes["POST /api/v1/emailaddresses/Trust"] = (_user, { Address }) => {
    if (!isFound) throw Object.assign(new Error("None"), { status: 422, code: "no_certificate_found" });
    return { Items: [{ Address, Trusted: true, UntrustedCount: 0 }] };
  };
  fireEvent.click(await screen.findByRole("button", { name: "Example" }));
  fireEvent.change(await screen.findByLabelText("E-mail"), { target: { value: "chris@direct.example.com" } });
  fireEvent.click(screen.getByLabelText(/^E-mail Trust for Direct/));
  press("Save");
  await screen.findByText(/unable to locate the public certificate/);
  expect(last("PUT /api/v1/referrals/{}")).toBeUndefined();
  isFound = true;
  press("Save");
  await waitFor(() =>
    expect(last("PUT /api/v1/referrals/{}")?.body).toEqual({
      EMail: "chris@direct.example.com",
      IsTrustedDirect: true,
    }),
  );
  expect(last("POST /api/v1/emailaddresses/Trust")?.body).toEqual({ Address: "chris@direct.example.com" });
  expect(asked.filter(({ name }) => name.endsWith("/Trust"))).toHaveLength(2);
  const was = { ...draftOf({ EMail: "a@example.com", IsTrustedDirect: true }) };
  expect(needsTrust({ ...was, Note: "x" }, was)).toBe(false);
  expect(needsTrust({ ...was, EMail: "b@example.com" }, was)).toBe(true);
  expect(needsTrust({ ...was, IsTrustedDirect: false }, was)).toBe(false);
});

test("a patient who is inactive is found in Select Patient, and becomes a source", async () => {
  const { last, routes } = openAt("/lists/referrals", { has });
  const person = { PatNum: 655, LName: "Gone", FName: "Ben", PatStatus: "Inactive", MayOpen: true };
  routes["POST /api/v1/patients/Search"] = (_user, given) => ({
    Items: given.IncludeInactive ? [person] : [],
    HasMore: false,
  });
  routes["GET /api/v1/patients/{}"] = () => person;
  await screen.findByRole("button", { name: "Website" });
  press("Add");
  fireEvent.click(await screen.findByRole("button", { name: "Select Patient..." }));
  fireEvent.click(await screen.findByRole("button", { name: "More fields" }));
  const select = within(screen.getByRole("complementary", { name: "Select Patient" }));
  fireEvent.click(await select.findByLabelText("Show Inactive Patients"));
  fireEvent.change(select.getAllByRole("searchbox")[0] as HTMLElement, { target: { value: "Gone" } });
  await select.findByText("Inactive");
  fireEvent.click(select.getByRole("button", { name: "Select" }));
  fireEvent.click(await screen.findByRole("button", { name: "Take this patient" }));
  await screen.findByText(/^This referral is a patient/);
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/referrals")?.body).toMatchObject({ PatNum: 655, LName: "Gone" }));
});
