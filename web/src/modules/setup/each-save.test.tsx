// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves of Setup that stand within another page or panel, each once through the page (the small lists by themselves: each-list.test.tsx).
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();

/** The last of this name: a panel stands behind the page. */
const press = async (name: string | RegExp) => {
  const all = await screen.findAllByRole("button", { name });
  fireEvent.click(all.at(-1) as HTMLElement);
};
const type = async (label: string | RegExp, value: string) => {
  const all = await screen.findAllByLabelText(label, { selector: "input, textarea" });
  fireEvent.change(all.at(-1) as HTMLElement, { target: { value } });
};
/** In the question that is asked. */
const answer = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
const inMenu = async (button: string | RegExp, name: string | RegExp) => {
  await press(button);
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const atRow = (name: string) => new RegExp(`^What can be done with ${name}`);
type Last = ReturnType<typeof openAt>["last"];
const isSaved = (last: Last, name: string, body: unknown) => waitFor(() => expect(last(name)?.body).toEqual(body));
const isDeleted = (last: Last, path: string) =>
  waitFor(() => expect(last(`DELETE /api/v1/${path}/{}`)?.ifMatch).toMatch(/^"/));

test("the note of one provider at a procedure code: added, changed, deleted", async () => {
  const { last } = openAt("/lists/procedure-codes", { has: ["Setup", "ProcCodeEdit", "FeeSchedEdit"] });
  fireEvent.doubleClick(await screen.findByText("Made-up filling"));
  await press("Add Note for one provider");
  const provider = await screen.findByLabelText<HTMLSelectElement>(/^Provider/);
  fireEvent.change(provider, { target: { value: provider.options[provider.options.length - 1]?.value } });
  await type("Note of the provider", "Done by hand.");
  await press("Save the note");
  await waitFor(() =>
    expect(last("POST /api/v1/proccodenotes")?.body).toMatchObject({
      Note: "Done by hand.",
      ProvNum: expect.any(Number),
    }),
  );
  await press(/^Edit the note of/);
  await type("Note of the provider", "Done by two hands.");
  await press("Save the note");
  await isSaved(last, "PUT /api/v1/proccodenotes/{}", { Note: "Done by two hands." });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save the note" })).toBeNull());
  // It is deleted as it is shown, and the list comes a moment later.
  await screen.findByText("Done by two hands.", { selector: "p" });
  await press(/^Edit the note of/);
  await press("Delete the note");
  await answer("Delete");
  await isDeleted(last, "proccodenotes");
});

test("the codes that begin with T go after a question, and it says what became of them", async () => {
  const at = openAt("/lists/procedure-codes", { has: ["Setup", "ProcCodeEdit", "SecurityAdmin"] });
  at.routes["POST /api/v1/procedurecodes/ClearTCodes"] = () => ({ CountDeleted: 4, CountMoved: 2 });
  await inMenu("More for procedure codes", "Delete the T codes");
  await answer("Delete");
  await screen.findByText("4 codes deleted, 2 moved to Obsolete.");
  expect(at.last("POST /api/v1/procedurecodes/ClearTCodes")?.body).toEqual({});
});

test("a new fee schedule; a note of one is changed and deleted", async () => {
  const { last } = openAt("/setup/fees", { has: ["Setup", "FeeSchedEdit"] });
  await press("Made-up PPO");
  await press("Add a note");
  await type(/^Note/, "New fees came.");
  await press("Save the note");
  await press(/^Edit the note of/);
  await type(/^Note/, "They came late.");
  await press("Save the note");
  await isSaved(last, "PUT /api/v1/feeschednotes/{}", { Note: "They came late." });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save the note" })).toBeNull());
  await press(/^Edit the note of/);
  await press("Delete the note");
  await answer("Delete");
  await isDeleted(last, "feeschednotes");
  await press("Cancel");
  await press("Add");
  await type(/^Description/, "Made-up plan");
  await press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/feescheds")?.body).toMatchObject({ Description: "Made-up plan", FeeSchedType: "Normal" }),
  );
});

test("a user group is added with its name alone", async () => {
  const { last } = openAt("/setup/security?view=groups", { has: ["Setup", "SecurityAdmin"] });
  await press("Add Group");
  await type(/^Description/, "Evening");
  await press("Save");
  await isSaved(last, "POST /api/v1/usergroups", { Description: "Evening" });
});

test("an auto note and a prompt are added", async () => {
  const { last } = openAt("/setup/notes", { has: ["Setup", "AutoNoteQuickNoteEdit"] });
  await press("Add");
  await type(/^Name/, "Made-up check");
  await type(/^Text/, "All is well.\nNext visit in May.");
  await press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/autonotes")?.body).toMatchObject({
      AutoNoteName: "Made-up check",
      MainText: "All is well.\r\nNext visit in May.",
    }),
  );
  await press(/^(Add|New) (a )?prompt/i);
  await type(/^Description/, "Sample color");
  await type("Prompt text", "Which color?");
  await press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/autonotecontrols")?.body).toMatchObject({
      Descript: "Sample color",
      ControlLabel: "Which color?",
      ControlType: "Text",
    }),
  );
});

test("a subtype of a filing code is renamed in its list, and deleted", async () => {
  const { last } = openAt("/setup/insurance/insurance-filing-codes");
  await press("Made-up commercial");
  await type("New subtype", "Another");
  await press("Add the subtype");
  await press(/Another\. Change it$/);
  const field = screen.getByLabelText("Description of Another");
  fireEvent.change(field, { target: { value: "Yet another" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await isSaved(last, "PUT /api/v1/insfilingcodesubtypes/{}", { Descript: "Yet another" });
  await inMenu(atRow("Yet another"), "Delete");
  await answer("Delete");
  await isDeleted(last, "insfilingcodesubtypes");
});

test("a range of codes is added to an insurance category", async () => {
  const { last } = openAt("/setup/insurance/insurance-categories");
  await inMenu(atRow("Diagnostic"), "Add Span");
  await type("From Code", "EX501");
  await type("To Code", "EX502");
  await press("Save");
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Use it" }) ?? last("POST /api/v1/covspans")).toBeTruthy(),
  );
  if (screen.queryByRole("button", { name: "Use it" })) await answer("Use it");
  await waitFor(() =>
    expect(last("POST /api/v1/covspans")?.body).toMatchObject({ FromCode: "EX501", ToCode: "EX502" }),
  );
});

test("a card terminal is renamed and deleted", async () => {
  const { last } = openAt("/setup/cards", { has: ["Setup", "SecurityAdmin", "ManageHighSecurityProgProperties"] });
  await press("Front desk left");
  await type("Name", "Front desk");
  await press("Save");
  await isSaved(last, "PUT /api/v1/payterminals/{}", { Name: "Front desk" });
  await inMenu(atRow("Front desk"), "Delete");
  await answer("Delete");
  await isDeleted(last, "payterminals");
});

test("a quick button is changed and deleted", async () => {
  const { last } = openAt("/setup/chart/procedure-buttons");
  await press("MO");
  await type("Surfaces", "MOD");
  await press("Save");
  await isSaved(last, "PUT /api/v1/procbuttonquicks/{}", { Surf: "MOD" });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  await press("MO");
  await press("Delete");
  await answer("Delete");
  await isDeleted(last, "procbuttonquicks");
});

test("a computer gets simple graphics by its settings", async () => {
  const at = openAt("/setup/devices?view=computers", { has: ["Setup", "GraphicsEdit"] });
  at.routes["POST /api/v1/computerprefs/{}/SimpleGraphics"] = (_user, _given, ComputerPrefNum) => ({
    ComputerPrefNum,
  });
  await inMenu(atRow("OP-1"), "Set to Simple Graphics");
  await screen.findByText("OP-1 has simple graphics now.");
});

/** A program link beside the made-up ones, as the server has it. */
function withLink(at: ReturnType<typeof openAt>, ProgName: string, Properties: readonly object[] = []) {
  const link = { ProgramNum: 6999, ProgName, ProgDesc: `Made-up ${ProgName}`, Enabled: false };
  (at.lists.Programs as object[]).push(link);
  const whole = at.routes["GET /api/v1/programs/{}/Whole"];
  at.routes["GET /api/v1/programs/{}/Whole"] = (user, given, number, ifMatch, query) =>
    number === 6999
      ? { ...link, Path: "", CommandLine: "", Note: "", ButtonText: "", ToolBars: [], PathOverrides: [], Properties }
      : whole?.(user, given, number, ifMatch, query);
  return link.ProgDesc;
}
const has = ["Setup", "ManageHighSecurityProgProperties", "SecurityAdmin"];

test("the account for postcards is tried with what is typed", async () => {
  const at = openAt("/setup/program-links", { has });
  const name = withLink(at, "PostcardMania");
  at.routes["POST /api/v1/postcards/Test"] = () => ({ Environment: "Sandbox", MoneyOnAccount: 12.5 });
  await press(name);
  await type("API Key", "k1");
  await type("API Secret", "s1");
  await press("Test connection");
  await screen.findByText("Connected (Sandbox). Money on account: $12.50");
  expect(at.last("POST /api/v1/postcards/Test")?.body).toEqual({
    ClinicNum: 0,
    ApiKey: "k1",
    ApiSecret: "s1",
    Environment: "Sandbox",
    ChildReference: "",
  });
});

test("the prescription monitoring is tried state by state, and its certificate is imported from a file", async () => {
  const at = openAt("/setup/program-links", { has });
  const name = withLink(at, "Bamboo");
  at.routes["POST /api/v1/programs/PdmpSetupTest"] = () => ({
    Items: [
      { StateAbbr: "EX", Check: "Credentials", Level: "Ok", Message: "The state answers." },
      { StateAbbr: "SA", Check: "Credentials", Level: "Error", Message: "No license there." },
    ],
  });
  at.routes["POST /api/v1/programs/PdmpCertificate"] = () => ({ Source: "Imported", Problem: null });
  await press(name);
  await press("Check setup");
  await screen.findByText("SA Error: No license there.");
  expect(at.last("POST /api/v1/programs/PdmpSetupTest")?.body).toEqual({ ProgName: "Bamboo", ClinicNum: 0 });
  await press("Import");
  await screen.findByText("Choose the certificate file first.");
  fireEvent.change(await screen.findByLabelText(/^Choose the file/), {
    target: { files: [new File(["abc"], "a.pfx")] },
  });
  await type("Password of the file", "made-up");
  await press("Import");
  await screen.findByText("Certificate imported.");
  expect(at.last("POST /api/v1/programs/PdmpCertificate")?.body).toEqual({
    ClinicNum: 0,
    Pkcs12: btoa("abc"),
    Password: "made-up",
  });
});

test("another clinic is registered for prescriptions with the keys of one that has them", async () => {
  const clinics = { Enabled: true, ClinicNums: [] };
  const Clinics = [
    { ClinicNum: 1, Abbr: "Harbor", Description: "Harbor", ItemOrder: 1, IsHidden: false },
    { ClinicNum: 2, Abbr: "Main Street", Description: "Main Street", ItemOrder: 2, IsHidden: false },
  ];
  const at = openAt("/setup/program-links", {
    has,
    clinics,
    lists: { Clinics, Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }] },
  });
  const setting = (PropertyDesc: string, Value: string | null, ClinicNum: number) => ({
    PropertyDesc,
    Value,
    ClinicNum,
    IsSet: true,
    IsMasked: Value === null,
    IsHighSecurity: false,
  });
  const name = withLink(at, "eRx", [
    setting("eRx Option", "1", 0),
    setting("DoseSpot Clinic ID", "77", 1),
    setting("DoseSpot Clinic Key", null, 1),
  ]);
  at.routes["POST /api/v1/rxpats/ErxClinic"] = () => undefined;
  await press(name);
  const clinic = await screen.findByLabelText<HTMLSelectElement>("Clinic", { selector: "select" });
  const main = [...clinic.options].find(({ text }) => text === "Main Street");
  fireEvent.change(clinic, { target: { value: main?.value } });
  await press("Register this clinic at DoseSpot");
  await answer("Register");
  await screen.findByText(/^DoseSpot registered this clinic/);
  expect(at.last("POST /api/v1/rxpats/ErxClinic")?.body).toEqual({ ClinicNum: 2 });
});

test("an authority is trusted only after one has seen whose it is", async () => {
  const at = openAt("/setup/manage/e-mail", { has: ["Setup", "SecurityAdmin"] });
  const Kept = [{ Thumbprint: "ABCDEF0123", Subject: "Made-up authority", NotAfter: "2030-01-01T00:00:00Z" }];
  const bodies: unknown[] = [];
  at.routes["POST /api/v1/emailaddresses/TrustAnchors"] = (_user, given) => {
    bodies.push(given);
    return { Kept, Replaced: [], Skipped: [] };
  };
  fireEvent.click((await screen.findAllByRole("button", { name: /@/ }))[0] as HTMLElement);
  // They are read when one opens this part.
  const part = (await screen.findByText("Certificate for Direct")).closest("details") as HTMLDetailsElement;
  part.open = true;
  const file = new File(["abc"], "a.cer");
  fireEvent.change(await screen.findByLabelText(/^Trust anchor/), { target: { files: [file] } });
  const question = await screen.findByRole("dialog", { name: "Trust this authority?" });
  expect(question.textContent).toContain("Made-up authority");
  // At midnight in UTC it is still the day before in the practice.
  expect(question.textContent).toContain("until 12/31/2029");
  await answer("Trust it");
  await screen.findByText("The trust anchor was imported.");
  expect(bodies).toEqual([
    { Certificate: btoa("abc"), DryRun: true },
    { Certificate: btoa("abc"), DryRun: false },
  ]);
});
