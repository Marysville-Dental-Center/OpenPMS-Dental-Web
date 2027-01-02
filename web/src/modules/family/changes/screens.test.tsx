// SPDX-License-Identifier: AGPL-3.0-or-later
// The changes of a family from its page: guarantor, delete, move, super family, clones, and what each asks before.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/family";
import { familyOf, person, rowsOf } from "../testing";
import { otherNow } from "./changes";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const rows = rowsOf({
  prefs: {
    EasyNoClinics: "1",
    EasyHideDentalSchools: "1",
    ShowFeaturePatientClone: "1",
    ShowFeatureSuperfamilies: "1",
    PracticeDefaultProv: "92",
  },
  Providers: [
    { ProvNum: 91, Abbr: "DOC1", LName: "Test", FName: "Tom", IsHidden: false, ItemOrder: 0 },
    { ProvNum: 92, Abbr: "DOC2", LName: "Demo", FName: "Dora", IsHidden: false, ItemOrder: 1 },
  ],
  Defs: [
    { DefNum: 51, Category: "ClinicSpecialty", ItemName: "General", ItemOrder: 0, IsHidden: false },
    { DefNum: 52, Category: "ClinicSpecialty", ItemName: "Orthodontics", ItemOrder: 1, IsHidden: false },
    { DefNum: 53, Category: "ClinicSpecialty", ItemName: "Periodontics", ItemOrder: 2, IsHidden: false },
  ],
});
const clone = (PatNum: number, FName: string, Specialty: number) => ({
  PatNum,
  LName: "Sample",
  FName,
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient" as const,
  ClinicNum: null,
  Specialty,
});
const carla = { PatNum: 440, LName: "Model", FName: "Carla", PatStatus: "Patient", Guarantor: 440, MayOpen: true };

let more: Partial<Schemas["FamilyModule"]>;
/** That of Carla Model. */
let other: Schemas["PatientFamily"];
let permissions: string[];
let others: Record<string, (say: Say) => Response>;
let asked: { name: string; body?: Record<string, unknown>; headers: Headers }[];
type Say = (status: number, body?: unknown, etag?: string) => Response;

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit & { body?: string }) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  asked.push({ name, headers: new Headers(sent), ...(body && { body: JSON.parse(body) }) });
  const say: Say = (status, answer, etag) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ...(etag && { ETag: etag }) },
    });
  const own = others[name];
  if (own) return own(say);
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /deflinks") return say(200, { Items: [], Next: null });
  if (name === "GET /capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /auth/me") return say(200, { Permissions: permissions.map((PermType) => ({ PermType })) });
  if (name === "GET /referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "GET /familymodules/912") return say(200, familyOf(more));
  if (name === "GET /patplans/Summary") return say(200, { PatNum: 912, Items: [] });
  if (name.startsWith("GET /popups") || name === "GET /payortypes" || name.startsWith("GET /popups"))
    return say(200, { Items: [] });
  if (name === "POST /patients/Search") return say(200, { Items: [carla], HasMore: false });
  if (name === "GET /patients/440/Family") return say(200, other);
  return say(204);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  asked = [];
  others = {};
  permissions = ["FamilyModule", "PatientEdit", "SuperFamilyDisband"];
  more = { Clones: [clone(912, "Anna", 51), clone(950, "ANNA", 52)], SuperFamilyMembers: [] };
  other = {
    Guarantor: 440,
    SuperFamily: null,
    Members: [
      person(440, "Carla", { LName: "Model", Address: "8 Example Road" }),
      person(441, "Finn", { LName: "Model" }),
    ],
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (name: string) => asked.filter((one) => one.name === name);
const alert = async () => (await screen.findByRole("alert")).textContent;
/** An action in the "..." of a card or of a member. */
async function act(menu: string, name: RegExp) {
  fireEvent.click(await screen.findByRole("button", { name: menu }));
  fireEvent.click(await screen.findByRole("menuitem", { name }));
}
async function answer(question: string, button: string) {
  const dialog = await screen.findByRole("dialog", { name: question });
  fireEvent.click(within(dialog).getByRole("button", { name: button }));
  return dialog.textContent;
}
async function open() {
  window.history.replaceState(null, "", "/patients/912/family");
  render(<Frame />);
  await screen.findByRole("button", { name: "More for Ben Sample" });
}
/** Carla Model, in a field for a patient. */
async function chooseCarla(label: string) {
  fireEvent.click(await screen.findByRole("combobox", { name: new RegExp(`^${label}`) }));
  const search = await screen.findByRole("combobox", { name: new RegExp(`^Search ${label}`) });
  fireEvent.change(search, { target: { value: "carla" } });
  fireEvent.click(await screen.findByRole("option", { name: /Model, Carla/ }));
}
const buttonOfPanel = (name: string) => screen.getAllByRole("button", { name }).at(-1) as HTMLElement;

test("another member becomes the guarantor after a question, and the guarantor can't be made it again", async () => {
  await open();
  others["POST /patients/913/SetGuarantor"] = (say) => say(200, { Guarantor: 913, Members: [] });
  fireEvent.click(screen.getByRole("button", { name: "More for Anna Sample" }));
  expect((await screen.findByRole("menuitem", { name: /Set Guarantor/ })).textContent).toContain("already");
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await act("More for Ben Sample", /Set Guarantor/);
  await answer("Set Guarantor", "Set Guarantor");
  expect(await screen.findByText("Ben Sample is the guarantor now.")).toBeTruthy();
  expect(sent("POST /patients/913/SetGuarantor")).toHaveLength(1);
});

test("who still has appointments isn't deleted, and it says what has to go first", async () => {
  await open();
  others["GET /patients/913"] = (say) => say(200, person(913, "Ben"));
  others["DELETE /patients/913"] = (say) =>
    say(409, { title: "In use", status: 409, code: "in_use", Kinds: [{ Kind: "Appointments", Count: 1 }] });
  await act("More for Ben Sample", /Delete/);
  await answer("Delete Patient?", "Delete");
  expect(await alert()).toContain("first deleting the following data: Appointments");
});

test("a patient is deleted as they were when one was asked", async () => {
  await open();
  let version = '"asked"';
  others["GET /patients/913"] = (say) => say(200, person(913, "Ben"), version);
  others["DELETE /patients/913"] = (say) => say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  await act("More for Ben Sample", /Delete/);
  await screen.findByRole("dialog", { name: "Delete Patient?" });
  version = '"later"';
  await answer("Delete Patient?", "Delete");
  await waitFor(() => expect(sent("DELETE /patients/913")).toHaveLength(1));
  expect(sent("DELETE /patients/913")[0]?.headers.get("If-Match")).toBe('"asked"');
});

test("a move to an existing family says whose it is; a family with a collection agency is asked about", async () => {
  await open();
  await act("More for Ben Sample", /Move to another family/);
  await screen.findByRole("heading", { name: "Move Ben Sample to another family" });
  fireEvent.click(buttonOfPanel("Move"));
  expect(await alert()).toContain("Please select a patient first.");
  await chooseCarla("Family");
  expect(await screen.findByText("Finn Model · 8 Example Road")).toBeTruthy();
  await expectNoAxeFaults();
  let count = 0;
  others["POST /patients/913/Move"] = (say) =>
    count++ === 0 ? say(409, { title: "", status: 409, code: "sent_to_collections" }) : say(200, person(913, "Ben"));
  fireEvent.click(buttonOfPanel("Move"));
  expect(await answer("Continue with the move?", "Move")).toContain("We recommend canceling");
  expect(await screen.findByText("Ben Sample is in the family of Carla Model now.")).toBeTruthy();
  expect(sent("POST /patients/913/Move").map((one) => one.body)).toEqual([
    { Guarantor: 440 },
    { Guarantor: 440, ConfirmedCollections: true },
  ]);
});

test("a move to a new family sends nobody, and the same family is refused before anything is sent", async () => {
  other = { Guarantor: 912, Members: [person(912, "Anna")] };
  await open();
  others["POST /patients/913/Move"] = (say) => say(200, person(913, "Ben"));
  await act("More for Ben Sample", /Move to another family/);
  await chooseCarla("Family");
  expect(await screen.findByText("This is the family that the patient is in already.")).toBeTruthy();
  fireEvent.click(buttonOfPanel("Move"));
  expect(await alert()).toContain("in already");
  expect(sent("POST /patients/913/Move")).toEqual([]);
  fireEvent.click(screen.getByRole("radio", { name: /To a new family/ }));
  fireEvent.click(buttonOfPanel("Move"));
  expect(await screen.findByText("Ben Sample is in a family of their own now.")).toBeTruthy();
  expect(sent("POST /patients/913/Move")[0]?.body).toEqual({ Guarantor: null });
});

const card = async (name: string) =>
  within((await screen.findByRole("heading", { name, level: 2 })).closest("section") as HTMLElement);

test("a family in no super family begins one at once", async () => {
  await open();
  others["POST /patients/912/AddToSuperFamily"] = (say) => say(200, { Guarantor: 912, SuperFamily: 912, Members: [] });
  fireEvent.click((await card("Super family")).getByRole("button", { name: "Add" }));
  expect(await screen.findByText("Anna Sample is the head of a new super family now.")).toBeTruthy();
  expect(sent("POST /patients/912/AddToSuperFamily")[0]?.body).toEqual({ SuperFamily: null });
});

test("a family that heads another super family joins only after one has said what becomes of that one", async () => {
  more.Family = { Guarantor: 912, SuperFamily: 912, Members: familyOf().Family.Members };
  const guarantors = [440, 502].map((PatNum) => ({
    ...carla,
    PatStatus: "Patient" as const,
    PatNum,
    Guarantor: PatNum,
  }));
  other = { ...other, SuperFamily: 440, SuperFamilyGuarantors: guarantors };
  await open();
  others["POST /patients/440/AddToSuperFamily"] = (say) => say(200, other);
  fireEvent.click((await card("Super family")).getByRole("button", { name: "Add" }));
  await chooseCarla("Family to add");
  expect(await screen.findByText("Carla Model is the head of another super family.")).toBeTruthy();
  fireEvent.click(buttonOfPanel("Add"));
  expect(await alert()).toContain("Please choose");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: /only this family/ }));
  fireEvent.click(buttonOfPanel("Add"));
  expect(await screen.findByText("The family of Carla Model is in this super family now.")).toBeTruthy();
  expect(sent("POST /patients/440/AddToSuperFamily").map((one) => one.body)).toEqual([
    { SuperFamily: 912, WhenHeadOfAnother: "Disband" },
  ]);
});

test("a family is found by an inactive member with Select Patient, and the way that was chosen stays", async () => {
  const finn = { ...carla, PatNum: 441, FName: "Finn", PatStatus: "Inactive" };
  others["POST /patients/Search"] = (say) =>
    say(200, { Items: asked.at(-1)?.body?.IncludeInactive === true ? [finn] : [], HasMore: false });
  others["GET /patients/441/Family"] = (say) => say(200, other);
  await open();
  others["POST /patients/913/Move"] = (say) => say(200, person(913, "Ben"));
  await act("More for Ben Sample", /Move to another family/);
  const search = await screen.findByRole("combobox", { name: /^Family/ });
  // The header has a button of the same name, for the patient of all pages.
  const panel = search.closest("[data-panel]") as HTMLElement;
  fireEvent.click(within(panel).getByRole("button", { name: "Select Patient" }));
  fireEvent.change(await screen.findByLabelText("Name, birth date, phone, or number"), { target: { value: "Model" } });
  await screen.findByText("0 found");
  fireEvent.click(screen.getByRole("button", { name: "More fields" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "Show Inactive Patients" }));
  fireEvent.doubleClick(await screen.findByRole("gridcell", { name: "Finn" }));
  // The family's guarantor, and below the others.
  expect(await screen.findByText("Carla Model")).toBeTruthy();
  await expectNoAxeFaults();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(buttonOfPanel("Move"));
  expect(await screen.findByText(/Ben Sample is in the family of Carla Model now/)).toBeTruthy();
  expect(sent("POST /patients/913/Move").map((one) => one.body)).toEqual([{ Guarantor: 441 }]);
  expect(window.location.pathname).toBe("/patients/912/family");
});

test("a super family is disbanded after a question; its head's family can't just leave it", async () => {
  more.Family = { Guarantor: 912, SuperFamily: 912, Members: familyOf().Family.Members };
  await open();
  others["POST /patients/912/DisbandSuperFamily"] = (say) => say(200, { Guarantor: 912, Members: [] });
  fireEvent.click(screen.getByRole("button", { name: "More for the super family" }));
  expect((await screen.findByRole("menuitem", { name: /Remove/ })).textContent).toContain("cannot delete the head");
  fireEvent.click(screen.getByRole("menuitem", { name: /Disband/ }));
  expect(await answer("Disband the super family?", "Disband")).toContain("super family of Anna Sample");
  expect(await screen.findByText("The super family is disbanded.")).toBeTruthy();
});

test("a family that is in a super family leaves it at once, and the page says so", async () => {
  more.Family = { Guarantor: 912, SuperFamily: 440, Members: familyOf().Family.Members };
  await open();
  others["POST /patients/912/RemoveFromSuperFamily"] = (say) => say(200, { Guarantor: 912, Members: [] });
  await act("More for the super family", /Remove/);
  expect(await screen.findByText("This family is in no super family any more.")).toBeTruthy();
  expect(sent("POST /patients/912/RemoveFromSuperFamily")).toHaveLength(1);
});

test("a super family whose head is gone says so before it is disbanded", async () => {
  more.Family = { Guarantor: 912, SuperFamily: 99999, Members: familyOf().Family.Members };
  await open();
  fireEvent.click(screen.getByRole("button", { name: "More for the super family" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Disband/ }));
  expect(await answer("Disband the super family?", "Cancel")).toContain(
    "The head of this super family no longer exists. Would you like to disband it and remove all its members?",
  );
  expect(sent("POST /patients/912/DisbandSuperFamily")).toEqual([]);
});

test("a clone begins with the practice's provider and a specialty that is free, and is selected then", async () => {
  await open();
  others["POST /patients/912/Clone"] = (say) => say(200, person(951, "ANNA"));
  fireEvent.click((await card("Patient clones")).getByRole("button", { name: "Add" }));
  const specialty = (await screen.findByLabelText("Specialty")) as HTMLSelectElement;
  expect([...specialty.options].map((one) => one.text)).toEqual(["Unspecified", "General", "Periodontics"]);
  await expectNoAxeFaults();
  fireEvent.change(specialty, { target: { value: specialty.options[2]?.value } });
  fireEvent.click(buttonOfPanel("Clone"));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/951/family"));
  expect(sent("POST /patients/912/Clone")[0]?.body).toEqual({ PriProv: 92, ClinicNum: null, SpecialtyDefNum: 53 });
});

test("a clone whose insurance wasn't copied is there all the same, and it says how to copy it", async () => {
  await open();
  others["POST /patients/912/Clone"] = (say) =>
    say(500, { title: "", status: 500, code: "internal", PatNumClone: 951 });
  fireEvent.click((await card("Patient clones")).getByRole("button", { name: "Add" }));
  await screen.findByLabelText("Specialty");
  fireEvent.click(buttonOfPanel("Clone"));
  expect(await alert()).toContain("its insurance could not be copied");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/951/family"));
  expect(sent("POST /patients/912/Clone")).toHaveLength(1);
});

test("a masked birth date is shown on request, and the practice's provider is seen though hidden by now", async () => {
  permissions.push("PatientDOBView");
  const usual = (rows.Providers as { IsHidden: boolean }[])[1];
  if (!usual) throw new Error("no such provider");
  usual.IsHidden = true;
  onTestFinished(() => {
    usual.IsHidden = false;
  });
  more.Family = { Guarantor: 912, SuperFamily: null, Members: [person(912, "Anna"), person(913, "Ben")] };
  others["POST /patients/912/ShowField"] = (say) => say(200, { Birthdate: "1980-05-02" });
  await open();
  fireEvent.click((await card("Patient clones")).getByRole("button", { name: "Add" }));
  await screen.findByLabelText("Specialty");
  const panel = within(screen.getByRole("complementary", { name: "Add a clone" }));
  expect(panel.getByText(/xx\/xx\/xxxx, 46/)).toBeTruthy();
  expect(panel.getByRole("combobox", { name: /Primary Provider/ }).textContent).toContain("DOC2");
  fireEvent.click(panel.getByRole("button", { name: "View birthdate" }));
  expect(await panel.findByRole("button", { name: "Hide birthdate" })).toBeTruthy();
  expect(panel.queryByText(/xx\/xx\/xxxx/)).toBeNull();
  expect(sent("POST /patients/912/ShowField")[0]?.body).toEqual({ Field: "Birthdate", Place: "CloneAdd" });
});

test("synchronizing says what it changed, or that there was nothing", async () => {
  await open();
  let Changes = [{ Field: "WkPhone", Was: "", Now: "(503)555-0161" }];
  others["POST /patients/912/SyncClones"] = (say) => say(200, { Patients: [{ PatNum: 950, Changes }] });
  await act("More for clones", /Sync/);
  await answer("Synchronize the clones?", "Synchronize");
  expect(await screen.findByText("Work Phone: none changed to (503)555-0161")).toBeTruthy();
  const writeText = vi.fn(async () => undefined);
  vi.spyOn(navigator, "clipboard", "get").mockReturnValue({ writeText } as unknown as Clipboard);
  fireEvent.click(screen.getByRole("button", { name: "Copy All" }));
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith("ANNA Sample #950\r\nWork Phone: none changed to (503)555-0161"),
  );
  Changes = [];
  await act("More for clones", /Sync/);
  await answer("Synchronize the clones?", "Synchronize");
  expect(await screen.findByText("No changes were made, data already in sync.")).toBeTruthy();
});

test("breaking the original's clones says that all links go", async () => {
  await open();
  others["POST /patients/912/BreakClones"] = (say) => say(200, {});
  await act("More for clones", /Break/);
  expect(await answer("Break the clones?", "Break")).toContain("all clone links");
  expect(await screen.findByText("This patient has no clones any more.")).toBeTruthy();
});

test("clones and a super family that changed while one was asked stay as they are", async () => {
  more.Family = { Guarantor: 912, SuperFamily: 912, Members: familyOf().Family.Members };
  await open();
  const change = (part: object) => {
    others["GET /familymodules/912"] = (say) => say(200, familyOf({ ...more, ...part }));
  };
  await act("More for clones", /Break/);
  await screen.findByRole("dialog", { name: "Break the clones?" });
  change({ Clones: [] });
  await answer("Break the clones?", "Break");
  expect(await screen.findByText(otherNow)).toBeTruthy();
  expect(sent("POST /patients/912/BreakClones")).toEqual([]);
  await act("More for the super family", /Disband/);
  await screen.findByRole("dialog", { name: "Disband the super family?" });
  change({ Family: { ...more.Family, SuperFamily: 440 } });
  await answer("Disband the super family?", "Disband");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(screen.getAllByText(otherNow).length).toBeGreaterThan(0));
  expect(sent("POST /patients/912/DisbandSuperFamily")).toEqual([]);
});

/** Anna Sample heads the super family and has a plan of her own; the practice wants to be asked about it. */
const withOffer = async (needing: number[]) => {
  const { Prefs } = rows;
  rows.Prefs = [...(Prefs ?? []), { PrefName: "SuperFamNewPatAddIns", ValueString: "1" }];
  onTestFinished(() => {
    rows.Prefs = Prefs ?? [];
  });
  more.Family = { Guarantor: 912, SuperFamily: 912, Members: familyOf().Family.Members };
  await open();
  others["GET /patplans/Summary"] = (say) =>
    say(200, {
      PatNum: 912,
      Items: [
        {
          PatPlan: { PatPlanNum: 1, PatNum: 912 },
          InsSub: { InsSubNum: 3, Subscriber: 912 },
          InsPlan: { PlanNum: 5, GroupName: "Sample PPO" },
          Carrier: null,
          SubscriberName: "Anna Sample",
        },
      ],
    });
  others["POST /patients/440/AddToSuperFamily"] = (say) => say(200, other);
  others["POST /patplans/AddSuperFamilyPlan"] = (say) =>
    say(200, {
      Added: [440, 441].map((PatNum) => ({ PatNum, PatPlanNum: PatNum * 10, InsSubNum: PatNum * 10 + 1 })),
      PatNumsNeedingID: needing,
    });
  others["GET /insplans/5/Edit"] = (say) => say(200, { Plan: { PlanNum: 5 } });
  others["POST /insplans/Save"] = (say) => say(200, { Edit: {}, Written: "None", PatNumsRecomputed: [], Warnings: [] });
  fireEvent.click((await card("Super family")).getByRole("button", { name: "Add" }));
  await chooseCarla("Family to add");
  await screen.findByText(/Finn Model/);
  fireEvent.click(buttonOfPanel("Add"));
  expect(await screen.findByText("Sample PPO of Anna Sample")).toBeTruthy();
};

test("who joins is offered the plan of the super family's head, and who has an ID is done", async () => {
  await withOffer([]);
  await expectNoAxeFaults();
  fireEvent.click(buttonOfPanel("Add the plan"));
  expect(await screen.findByText("The plan was added to 2 patients.")).toBeTruthy();
  expect(sent("POST /patplans/AddSuperFamilyPlan").map((one) => one.body)).toEqual([{ Guarantor: 440 }]);
});

test("the IDs that are missing are asked for, and who gets none loses the plan again", async () => {
  await withOffer([440, 441]);
  fireEvent.click(buttonOfPanel("Add the plan"));
  const carlas = await screen.findByLabelText("Subscriber ID of Carla Model");
  await expectNoAxeFaults();
  fireEvent.click(buttonOfPanel("Save"));
  expect(await alert()).toContain("at least one");
  fireEvent.change(carlas, { target: { value: "SI-7" } });
  fireEvent.click(buttonOfPanel("Save"));
  expect(await screen.findByText("The plan was added.")).toBeTruthy();
  expect(sent("POST /insplans/Save").map((one) => one.body)).toEqual([
    expect.objectContaining({
      PlanNum: 5,
      PatPlanNum: 4400,
      IsNewPatPlan: true,
      CoverageLogged: true,
      InsSub: { SubscriberID: "SI-7" },
    }),
  ]);
  await waitFor(() =>
    expect(sent("POST /patplans/4410/CancelNew").map((one) => one.body)).toEqual([{ IsNewPlan: false }]),
  );
  expect(sent("POST /patplans/4400/CancelNew")).toEqual([]);
  expect(await screen.findByText("Finn Model got no Subscriber ID, and so not the plan either.")).toBeTruthy();
});

test("No adds nothing", async () => {
  await withOffer([]);
  fireEvent.click(buttonOfPanel("No"));
  await waitFor(() => expect(screen.queryByText("Sample PPO of Anna Sample")).toBeNull());
  expect(sent("POST /patplans/AddSuperFamilyPlan")).toEqual([]);
});

const lost = () => {
  throw new TypeError("Failed to fetch");
};

test("a subscriber ID whose save got no answer: the coverage stays, and the same save goes on", async () => {
  await withOffer([440]);
  fireEvent.click(buttonOfPanel("Add the plan"));
  fireEvent.change(await screen.findByLabelText("Subscriber ID of Carla Model"), { target: { value: "SI-7" } });
  others["POST /insplans/Save"] = lost;
  fireEvent.click(buttonOfPanel("Save"));
  await screen.findByText(/^No answer came, so the insurance may be saved already\./);
  fireEvent.click(buttonOfPanel("Save again"));
  await waitFor(() => expect(sent("POST /insplans/Save")).toHaveLength(2));
  const [first, second] = sent("POST /insplans/Save").map((one) => one.headers.get("Idempotency-Key"));
  expect(second).toBe(first);
  await waitFor(() => expect(buttonOfPanel("Close the panel").getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(buttonOfPanel("Close the panel"));
  await answer("Leave without an answer?", "Leave");
  expect(await screen.findByText(/Nobody knows yet whether the new insurance was saved/)).toBeTruthy();
  expect(sent("POST /patplans/4400/CancelNew")).toEqual([]);
});

test("a move whose answer was lost: the same once more is the same move", async () => {
  await open();
  others["POST /patients/913/Move"] = lost;
  await act("More for Ben Sample", /Move to another family/);
  await chooseCarla("Family");
  fireEvent.click(buttonOfPanel("Move"));
  await screen.findByText(/^No answer came, so the move may be done already\./);
  others["POST /patients/913/Move"] = (say) => say(200, person(913, "Ben"));
  fireEvent.click(buttonOfPanel("Try again"));
  expect(await screen.findByText(/^Ben Sample is in .* family .*now\.$/)).toBeTruthy();
  const [first, second] = sent("POST /patients/913/Move").map((one) => one.headers.get("Idempotency-Key"));
  expect(second).toBe(first);
});

test("a super family begun without an answer is done and not saved, and once more is the same", async () => {
  await open();
  others["POST /patients/912/AddToSuperFamily"] = lost;
  fireEvent.click((await card("Super family")).getByRole("button", { name: "Add" }));
  expect(
    await screen.findByText("No answer came, so it may be done already. Press Try again: it is done only once."),
  ).toBeTruthy();
  others["POST /patients/912/AddToSuperFamily"] = (say) => say(200, { Guarantor: 912, SuperFamily: 912, Members: [] });
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Anna Sample is the head of a new super family now.")).toBeTruthy();
  const [first, second] = sent("POST /patients/912/AddToSuperFamily").map((one) => one.headers.get("Idempotency-Key"));
  expect(second).toBe(first);
});

test("who leaves a move without an answer sees the family as it is stored now", async () => {
  await open();
  others["POST /patients/913/Move"] = () => {
    others["GET /familymodules/912"] = (say) =>
      say(200, familyOf({ ...more, Family: { Guarantor: 912, Members: [person(912, "Anna")] } }));
    return lost();
  };
  await act("More for Ben Sample", /Move to another family/);
  await chooseCarla("Family");
  fireEvent.click(buttonOfPanel("Move"));
  fireEvent.click(await screen.findByRole("button", { name: "Close the panel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
  await waitFor(() => expect(screen.queryByText("Ben Sample")).toBeNull());
});

test("a colleague has entered the subscriber ID meanwhile: theirs is named, and isn't written over unseen", async () => {
  await withOffer([440]);
  fireEvent.click(buttonOfPanel("Add the plan"));
  fireEvent.change(await screen.findByLabelText("Subscriber ID of Carla Model"), { target: { value: "SI-7" } });
  others["GET /insplans/5/Edit"] = (say) => say(200, { Plan: { PlanNum: 5 }, InsSub: { SubscriberID: "SI-99" } });
  fireEvent.click(buttonOfPanel("Save"));
  expect(await alert()).toContain("theirs: SI-99");
  expect(sent("POST /insplans/Save")).toEqual([]);
  fireEvent.click(buttonOfPanel("Save"));
  await waitFor(() => expect(sent("POST /insplans/Save")).toHaveLength(1));
});

/** What was typed or chosen in the panel goes only after a question: with Escape, and with its X. */
async function asksBeforeClosing(title: string) {
  const question = { name: "Leave without saving?" };
  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.click(within(await screen.findByRole("dialog", question)).getByRole("button", { name: "Stay" }));
  const panel = screen.getByRole("complementary", { name: title });
  fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
  const leave = await screen.findByRole("dialog", question);
  expect(screen.getByRole("complementary", { name: title })).toBeTruthy();
  fireEvent.click(within(leave).getByRole("button", { name: "Leave without saving" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: title })).toBeNull());
}

test("a move closes with a question once a family is chosen, and without one before", async () => {
  await open();
  await act("More for Ben Sample", /Move to another family/);
  await screen.findByRole("combobox", { name: /^Family/ });
  const title = screen.getByRole("complementary").querySelector("h2")?.textContent ?? "";
  fireEvent.keyDown(document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  await act("More for Ben Sample", /Move to another family/);
  await chooseCarla("Family");
  await asksBeforeClosing(title);
  expect(sent("POST /patients/913/Move")).toEqual([]);
});

test("a family to add to the super family closes with a question once it is chosen", async () => {
  more.Family = { Guarantor: 912, SuperFamily: 912, Members: familyOf().Family.Members };
  await open();
  fireEvent.click((await card("Super family")).getByRole("button", { name: "Add" }));
  const title = (await screen.findByRole("complementary")).querySelector("h2")?.textContent ?? "";
  await chooseCarla("Family to add");
  await asksBeforeClosing(title);
});

test("a clone closes with a question once something else is chosen for it", async () => {
  await open();
  fireEvent.click((await card("Patient clones")).getByRole("button", { name: "Add" }));
  const specialty = (await screen.findByLabelText("Specialty")) as HTMLSelectElement;
  fireEvent.change(specialty, { target: { value: specialty.options[2]?.value } });
  await asksBeforeClosing("Add a clone");
  expect(sent("POST /patients/912/Clone")).toEqual([]);
});

test("Subscriber IDs that are typed close with a question, and the plan is taken back only after it", async () => {
  await withOffer([440]);
  fireEvent.click(buttonOfPanel("Add the plan"));
  fireEvent.change(await screen.findByLabelText("Subscriber ID of Carla Model"), { target: { value: "SI-7" } });
  const title = screen.getByRole("complementary").querySelector("h2")?.textContent ?? "";
  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Stay" }));
  expect(sent("POST /patplans/4400/CancelNew")).toEqual([]);
  await asksBeforeClosing(title);
  await waitFor(() => expect(sent("POST /patplans/4400/CancelNew")).toHaveLength(1));
});

test("a member whom a colleague has changed since isn't deleted unseen", async () => {
  await open();
  others["GET /patients/913"] = (say) => say(200, person(913, "Ben", { DateTStamp: "2027-01-01T10:00:00Z" }));
  await act("More for Ben Sample", /Delete/);
  expect(await screen.findByText(/Somebody else has just changed Ben Sample/)).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent("DELETE /patients/913")).toEqual([]);
});
