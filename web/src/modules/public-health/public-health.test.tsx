// SPDX-License-Identifier: AGPL-3.0-or-later
// The screening groups, one of them, and the screenings one after the other, against a made-up school.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { lost, open, today } from "./testing";
import { takenOver } from "./useEditPatient";

giveSizes();
const press = (name: string | RegExp, at: Pick<typeof screen, "getByRole"> = screen) =>
  fireEvent.click(at.getByRole("button", { name }));
const grid = async (name: string) => within(await screen.findByRole("grid", { name }));
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const type = (label: RegExp, value: string, at: Pick<typeof screen, "getByLabelText"> = screen) => {
  const field = at.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const choose = (label: string, option: string, at: Pick<typeof screen, "getByRole">) => {
  const field = at.getByRole("combobox", { name: label }) as HTMLSelectElement;
  const found = [...field.options].find(({ text }) => text === option);
  fireEvent.change(field, { target: { value: found?.value } });
};

test("the groups of today, other days, and the way into one", async () => {
  const { of } = open("/public-health");
  const groups = await grid("Screening Groups");
  await groups.findByText("Class 2A");
  expect(of("GET /screengroups")[0]?.query).toMatchObject({ DateFrom: today, DateTo: today });
  await expectNoAxeFaults();
  press("Day before");
  await screen.findByText("No screening in these days.");
  expect(of("GET /screengroups").at(-1)?.query).toMatchObject({ DateFrom: "2027-01-11", DateTo: "2027-01-11" });
  press("Today");
  const row = (await screen.findByText("Class 2A")).closest("[role=gridcell]") as HTMLElement;
  fireEvent.doubleClick(row);
  await screen.findByRole("heading", { name: "Class 2A" });
});

test("a group: only what was changed is saved, with its version and everybody on its list", async () => {
  const { of } = open("/public-health?group=11");
  await screen.findByRole("heading", { name: "Class 2A" });
  await expectNoAxeFaults();
  type(/^Description/, "Class 2A, morning");
  const people = await grid("Patients for Screening");
  const ben = people.getByText(/Ben/).closest("[role=row]") as HTMLElement;
  fireEvent.pointerDown(ben, { pointerType: "mouse", button: 0 });
  press("Set Permission");
  fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Refused/ }));
  press("Save");
  await screen.findByText("The screening group is saved.");
  const [sent] = of("POST /screengroups/Save");
  expect(sent?.body).toEqual({
    ScreenGroupNum: 11,
    Description: "Class 2A, morning",
    Patients: [
      { ScreenPatNum: 21, PatNum: 700, PatScreenPerm: "Allowed" },
      { ScreenPatNum: 22, PatNum: 701, PatScreenPerm: "Refused" },
      { ScreenPatNum: 23, PatNum: 702, PatScreenPerm: "Allowed" },
    ],
  });
  expect(sent?.headers.get("If-Match")).toBe('"1"');
});

test("a new one is like the last of today, needs a description, and goes on as its own page", async () => {
  const { of } = open("/public-health?group=new");
  await screen.findByRole("heading", { name: "New Screening Group" });
  expect(screen.getByRole("button", { name: /^Add Anonymous/ }).getAttribute("aria-disabled")).toBe("true");
  type(/^Description/, "");
  press("Save");
  await screen.findByText("Description field cannot be blank.");
  expect(of("POST /screengroups/Save")).toHaveLength(0);
  type(/^Description/, "Class 3C");
  press("Save");
  await screen.findByRole("heading", { name: "Class 3C" });
  expect(of("POST /screengroups/Save").map(({ body }) => body)).toEqual([
    {
      SGDate: today,
      Description: "Class 3C",
      ProvNum: null,
      ProvName: "Sample, Sam",
      County: "Sample County",
      GradeSchool: "Sampletown Elementary",
      PlaceService: "School",
      SheetDefNum: null,
      Patients: [],
    },
  ]);
  expect(location.search).toMatch(/^\?group=\d+$/);
});

test("the screenings begin with who is allowed and wasn't screened, and end when nobody is left", async () => {
  const { of } = open("/public-health?group=11");
  await screen.findByRole("heading", { name: "Class 2A" });
  press("Start Screens");
  // Anna is screened and Ben is absent.
  await waitFor(() => within(screen.getByRole("complementary")).getByText(/Carla/));
  const one = await panel("New Screening");
  expect(one.queryByLabelText(/^Birthdate/)).toBeNull();
  choose("Has Caries", "Yes", one);
  await expectNoAxeFaults();
  press("Save and Next", one);
  await screen.findByText("Saved. Everybody who is allowed is screened.");
  const [sent] = of("POST /screens");
  expect(sent?.body).toEqual({
    ScreenGroupNum: 11,
    ScreenPatNum: 23,
    BirthdateFromPatient: true,
    ScreenGroupOrder: 2,
    Gender: "Male",
    RaceOld: "Unknown",
    GradeLevel: "Second",
    Urgency: "Unknown",
    HasCaries: "Yes",
    EarlyChildCaries: "Unknown",
    CariesExperience: "Unknown",
    ExistingSealants: "Unknown",
    NeedsSealants: "Unknown",
    MissingAllTeeth: "Unknown",
    Comments: "",
  });
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  await screen.findByText("Screenings: 2");
});

test("without a name: the next one begins with the grade and age, and nothing else of the one before", async () => {
  const { of } = open("/public-health?group=11");
  await screen.findByRole("heading", { name: "Class 2A" });
  press("Add Anonymous");
  const first = await panel("New Screening");
  await first.findByText("Anonymous");
  expect((first.getByLabelText(/^Age/) as HTMLInputElement).value).toBe("8");
  type(/^Birthdate/, "01/13/2018", first);
  // The age of the one before goes, as the birth date says it.
  expect((first.getByLabelText(/^Age/) as HTMLInputElement).value).toBe("");
  type(/^Comments/, "Chipped", first);
  press("Save and Next", first);
  await waitFor(() => expect(of("POST /screens")).toHaveLength(1));
  expect(of("POST /screens")[0]?.body).toMatchObject({ Birthdate: "2018-01-13", Age: 8, Comments: "Chipped" });
  expect(of("POST /screens")[0]?.body).not.toHaveProperty("ScreenPatNum");
  const second = await panel("New Screening");
  await waitFor(() => expect((second.getByLabelText(/^Order/) as HTMLInputElement).value).toBe("3"));
  expect((second.getByLabelText(/^Comments/) as HTMLTextAreaElement).value).toBe("");
  expect((second.getByLabelText(/^Birthdate/) as HTMLInputElement).value).toBe("");
});

test("a screening that is there: only what was changed goes, and it is deleted after a question", async () => {
  const { of } = open("/public-health?group=11");
  const rows = await grid("Screenings");
  const show = async () =>
    fireEvent.doubleClick((await rows.findByText("Lower left")).closest("[role=gridcell]") as HTMLElement);
  await show();
  await screen.findByLabelText(/^Age/);
  const one = await panel("Screening");
  type(/^Age/, "9", one);
  press("Save", one);
  await waitFor(() => expect(of("PUT /screens/31").map(({ body }) => body)).toEqual([{ Age: 9 }]));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  await show();
  await screen.findByLabelText(/^Age/);
  const again = await panel("Screening");
  press("Delete", again);
  press("Delete", within(await screen.findByRole("dialog")));
  await waitFor(() => expect(of("DELETE /screens/31")).toHaveLength(1));
  await screen.findByText("No screening yet.");
});

test("no answer to a new screening: the same goes again, and nobody else is begun", async () => {
  let isLost = true;
  const { of } = open("/public-health?group=11", {
    instead: ({ name }) => (name === "POST /screens" && isLost ? lost() : undefined),
  });
  await screen.findByRole("heading", { name: "Class 2A" });
  press("Add Anonymous");
  press("Save", await panel("New Screening"));
  await screen.findByText(/may be saved already/, {}, { timeout: 15_000 });
  isLost = false;
  press(/Save again/);
  await screen.findByText("Screenings: 2", {}, { timeout: 15_000 });
  const keys = new Set(of("POST /screens").map(({ headers }) => headers.get("Idempotency-Key")));
  expect(keys.size).toBe(1);
}, 40_000);

test("with sheets each screening is the sheet of whoever comes, with the group and who does it in its address", async () => {
  const sheets = { prefs: { ScreeningsUseSheets: "1" } };
  open("/public-health?group=11", sheets);
  await screen.findByRole("heading", { name: "Class 2A" });
  const where = () => location.pathname + location.search;
  // Anna is screened and Ben is absent.
  press("Start Screens");
  await waitFor(() => expect(where()).toBe("/forms/0?PatNum=702&ScreenPatNum=23&ScreenGroupNum=11&BuiltIn=Screening"));
  cleanup();
  open("/public-health?group=11", sheets);
  await screen.findByRole("heading", { name: "Class 2A" });
  press("Add Anonymous");
  await waitFor(() => expect(where()).toBe("/forms/0?ScreenGroupNum=11&BuiltIn=Screening"));
});

test("back from a sheet with Save & Next the next one opens by itself, and the group says when nobody is left", async () => {
  const sheets = { prefs: { ScreeningsUseSheets: "1" } };
  open("/public-health?group=11&after=21", sheets);
  await waitFor(() => expect(location.search).toMatch(/^\?PatNum=702&ScreenPatNum=23&/));
  cleanup();
  open("/public-health?group=11&after=nobody", sheets);
  await waitFor(() => expect(location.pathname + location.search).toBe("/forms/0?ScreenGroupNum=11&BuiltIn=Screening"));
  cleanup();
  const { colleague, of } = open("/public-health", sheets);
  await grid("Screening Groups");
  colleague("POST /screens", { ScreenGroupNum: 11, ScreenPatNum: 23, ScreenGroupOrder: 2, GradeLevel: "Second" });
  fireEvent.doubleClick((await screen.findByText("Class 2A")).closest("[role=gridcell]") as HTMLElement);
  await screen.findByText("Screenings: 2");
  press("Start Screens");
  await screen.findByText("Nobody is left who is allowed and wasn't screened yet.");
  expect(of("POST /screens")).toEqual([]);
  expect(location.pathname).toBe("/public-health");
});

test("a screening with a sheet opens it, and without the setting its values", async () => {
  const show = async () => {
    const rows = await grid("Screenings");
    fireEvent.doubleClick((await rows.findByText("Lower left")).closest("[role=gridcell]") as HTMLElement);
  };
  for (const ScreeningsUseSheets of ["1", "0"]) {
    const { colleague } = open("/public-health", { prefs: { ScreeningsUseSheets } });
    await grid("Screening Groups");
    colleague("PUT /screens/31", { SheetNum: 77 });
    fireEvent.doubleClick((await screen.findByText("Class 2A")).closest("[role=gridcell]") as HTMLElement);
    await show();
    if (ScreeningsUseSheets === "1")
      await waitFor(() =>
        expect(location.pathname + location.search).toBe("/forms/77?PatNum=700&ScreenPatNum=21&ScreenGroupNum=11"),
      );
    else await screen.findByLabelText(/^Age/);
    cleanup();
  }
});

test("a deletion goes with the version the question was about: what a colleague saves meanwhile isn't lost unseen", async () => {
  const { of, colleague } = open("/public-health?group=11");
  const rows = await grid("Screenings");
  fireEvent.doubleClick((await rows.findByText("Lower left")).closest("[role=gridcell]") as HTMLElement);
  await screen.findByLabelText(/^Age/);
  press("Delete", await panel("Screening"));
  const question = within(await screen.findByRole("dialog"));
  colleague("PUT /screens/31", { Comments: "Theirs" });
  press("Delete", question);
  await waitFor(() => expect(of("DELETE /screens/31").map(({ headers }) => headers.get("If-Match"))).toEqual(['"1"']));
  const one = await panel("Screening");
  await waitFor(() => expect((one.getByLabelText(/^Comments/) as HTMLTextAreaElement).value).toBe("Theirs"));
  press("Close", one);

  press("Delete", within(screen.getByRole("main")));
  const ofGroup = within(await screen.findByRole("dialog"));
  colleague("PUT /screens/31", { Comments: "Theirs again" });
  press("Delete", ofGroup);
  await waitFor(() => expect(of("DELETE /screengroups/11")).toHaveLength(1));
  expect(of("DELETE /screengroups/11")[0]?.headers.get("If-Match")).not.toBe('"3"');
  await screen.findByRole("heading", { name: "Class 2A" });
});

test("deleting a group needs the permission only where the server asks for it, and not for an empty one of today", async () => {
  const can = [["/screengroups/{ScreenGroupNum}", "AsksPermission"]] as const;
  const at = async (group: number, more: object) => {
    open(`/public-health?group=${group}`, { has: [], ...more });
    await screen.findByRole("heading", { name: group === 11 ? "Class 2A" : "Class 2B" });
    return within(screen.getByRole("main")).getByRole("button", { name: /^Delete/ });
  };
  const isOff = (button: HTMLElement) => button.getAttribute("aria-disabled") === "true";
  const closed = await at(11, { can });
  await waitFor(() => expect(isOff(closed)).toBe(true));
  expect(isOff(await at(12, { can }))).toBe(false);
  expect(isOff(await at(11, {}))).toBe(false);
  expect(isOff(await at(11, { can, has: ["SheetDelete"] }))).toBe(false);
});

test("a colleague saves the group while one types: another field stays theirs, the same one is told before it is replaced", async () => {
  const { of, colleague } = open("/public-health?group=11");
  await screen.findByRole("heading", { name: "Class 2A" });
  const people = [21, 22, 23].map((ScreenPatNum, at) => ({
    ScreenPatNum,
    PatNum: 700 + at,
    PatScreenPerm: at === 1 ? "Absent" : "Allowed",
  }));
  type(/^Description/, "Mine");
  colleague("POST /screengroups/Save", { ScreenGroupNum: 11, ProvName: "Theirs, Tom", Patients: people.slice(0, 2) });
  press("Save");
  await screen.findByText(/What you typed still stands here beside it/);
  expect((screen.getByLabelText(/^Screener/) as HTMLInputElement).value).toBe("Theirs, Tom");
  press("Save");
  await screen.findByText("The screening group is saved.");
  const [first, second] = of("POST /screengroups/Save");
  expect([first?.headers.get("If-Match"), second?.headers.get("If-Match")]).toEqual(['"1"', '"2"']);
  // Whom the colleague took off the list doesn't come back, and only the description is sent beside it.
  expect(second?.body).toEqual({ ScreenGroupNum: 11, Description: "Mine", Patients: people.slice(0, 2) });
  await waitFor(() => screen.getByRole("heading", { name: "Mine" }));
  type(/^Description/, "Mine again");
  colleague("POST /screengroups/Save", { ScreenGroupNum: 11, Description: "Theirs", Patients: people.slice(0, 2) });
  press("Save");
  await screen.findByText(/Someone else changed the same thing just now/);
  expect((screen.getByLabelText(/^Description/) as HTMLInputElement).value).toBe("Mine again");
});

test("a colleague changes the screening while one types: theirs stays, and the version is the one that was read", async () => {
  const { of, colleague } = open("/public-health?group=11");
  const rows = await grid("Screenings");
  fireEvent.doubleClick((await rows.findByText("Lower left")).closest("[role=gridcell]") as HTMLElement);
  await screen.findByLabelText(/^Age/);
  const one = await panel("Screening");
  type(/^Age/, "9", one);
  colleague("PUT /screens/31", { Comments: "Theirs" });
  press("Save", one);
  await one.findByText(/What you typed still stands here beside it/);
  expect((one.getByLabelText(/^Comments/) as HTMLTextAreaElement).value).toBe("Theirs");
  press("Save", one);
  await waitFor(() => expect(of("PUT /screens/31")).toHaveLength(2));
  expect(of("PUT /screens/31").map(({ body, headers }) => [body, headers.get("If-Match")])).toEqual([
    [{ Age: 9 }, '"1"'],
    [{ Age: 9 }, '"2"'],
  ]);
});

test("what was changed of the sex, the grade or the birth date in the chart goes into the screening, and nothing else", async () => {
  const chart = {
    PatNum: 700,
    LName: "Sample",
    FName: "Anna",
    Gender: "Female",
    GradeLevel: "Second",
    Birthdate: "2018-02-03",
  };
  let now: object = chart;
  const { of } = open("/public-health?group=11", {
    has: ["FamilyModule", "PatientEdit"],
    instead: ({ name }) => (name === "GET /patients/700" ? now : undefined),
  });
  const people = await grid("Patients for Screening");
  const edit = async () => {
    fireEvent.doubleClick(people.getByText(/Anna/).closest("[role=gridcell]") as HTMLElement);
    await waitFor(() => screen.getByRole("complementary"));
  };
  const close = () => press("Close", within(screen.getByRole("complementary")));
  await edit();
  now = { ...chart, FName: "Annabel" };
  close();
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  await edit();
  now = { ...chart, GradeLevel: "Third", Birthdate: "2017-02-03" };
  close();
  await screen.findByText("The screening has what was changed in the patient's chart.");
  expect(of("PUT /screens/31").map(({ body, headers }) => [body, headers.get("If-Match")])).toEqual([
    [{ GradeLevel: "Third", BirthdateFromPatient: true, Age: 0 }, '"1"'],
  ]);
});

test("a chart that says nothing of the grade or the birth date takes nothing away from the screening", () => {
  const chart = { Gender: "Female", GradeLevel: "Second", Birthdate: "2018-02-03" } as const;
  expect(takenOver(chart, { ...chart, GradeLevel: "Unknown", Birthdate: null })).toBeNull();
  expect(takenOver(chart, { ...chart, Gender: "Male" })).toEqual({ Gender: "Male" });
});
