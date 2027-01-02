// SPDX-License-Identifier: AGPL-3.0-or-later
// Security: the tree of permissions, the rules of a user, and the pages against the made-up users.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  bestOf,
  countOf,
  findIn,
  type Grant,
  givenIn,
  limitWords,
  permissionsIn,
  stateOf,
  takesDates,
  togetherOf,
  tree,
} from "./security/tree";
import {
  accountOf,
  adminsWhoGetIn,
  copyName,
  domainUserOf,
  draftOf,
  faultOf,
  opensClinics,
  requestOf,
  swiped,
  toLookAt,
  type Whole,
} from "./security/user";
import { openAt } from "./testing";

giveSizes();

const grant = (PermType: string, more: object = {}) =>
  ({ GroupPermKey: "", UserGroupNum: 1, PermType, NewerDate: null, NewerDays: 0, FKey: 0, ...more }) as Grant;
const today = "2027-01-12";
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const asked = async (yes: string) => {
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: yes }));
};

test("the tree of the window, without a permission twice", () => {
  const names = permissionsIn(tree);
  expect(new Set(names).size).toBe(names.length);
  expect(names).toContain("SecurityAdmin");
  const book = tree.find(({ id }) => id === "AppointmentsModule");
  expect(book?.children.find(({ id }) => id === "AppointmentEdit")?.children.map(({ id }) => id)).toEqual([
    "AppointmentDelete",
  ]);
  const [menu] = findIn(tree, "badge");
  expect(menu && permissionsIn([menu])).toContain("BadgeIdEdit");
  expect(menu && permissionsIn([menu])).not.toContain("PrinterSetup");
});

test("limits: of several groups the one that gives most", () => {
  const grants = [
    grant("PaymentCreate", { NewerDays: 1 }),
    grant("PaymentCreate", { NewerDate: "2026-12-01", UserGroupNum: 2 }),
  ];
  expect(takesDates("PaymentCreate")).toBe(true);
  expect(bestOf(grants, "PaymentCreate", today)?.NewerDate).toBe("2026-12-01");
  expect(limitWords(grants, "PaymentCreate", today)).toBe("if date newer than 12/01/2026");
  expect(limitWords([...grants, grant("PaymentCreate")], "PaymentCreate", today)).toBe("");
  expect(limitWords([grant("PaymentCreate", { NewerDate: "0001-01-01", NewerDays: 3 })], "PaymentCreate", today)).toBe(
    "if days newer than 3",
  );
});

test("single reports, and adjustment types that are denied", () => {
  const grants = [grant("Reports", { FKey: 4 }), grant("AdjustmentTypeDeny")];
  expect([stateOf(grants, "Reports"), stateOf(grants, "AdjustmentTypeDeny"), stateOf(grants, "Setup")]).toEqual([
    "some",
    "all",
    "none",
  ]);
  expect(limitWords(grants, "Reports", today)).toBe("1 reports only");
  expect(limitWords(grants, "AdjustmentTypeDeny", today)).toBe("All adjustment types denied");
  const book = tree.find(({ id }) => id === "AppointmentsModule");
  expect(book && countOf(book, [grant("AppointmentEdit"), grant("Setup")]).given).toBe(1);
});

test("what several groups give together", () => {
  const grants = [
    grant("Setup"),
    grant("AdjustmentTypeDeny", { FKey: 5 }),
    grant("AdjustmentTypeDeny", { FKey: 6 }),
    grant("AdjustmentTypeDeny", { UserGroupNum: 2, FKey: 5 }),
    grant("Reports", { FKey: 4 }),
    grant("Reports", { UserGroupNum: 2, FKey: 4 }),
    grant("SecurityAdmin", { UserGroupNum: 3 }),
  ];
  const both = togetherOf(grants, [1, 2]);
  // Denied is only what each of them denies, and nothing is counted twice.
  expect(both.map(({ PermType, FKey }) => `${PermType} ${FKey}`)).toEqual([
    "Setup 0",
    "AdjustmentTypeDeny 5",
    "Reports 4",
  ]);
  expect(togetherOf(grants, [1, 3]).some(({ PermType }) => PermType === "AdjustmentTypeDeny")).toBe(false);
  expect(permissionsIn(givenIn(tree, both))).toContain("Setup");
  expect(permissionsIn(givenIn(tree, both))).not.toContain("SecurityAdmin");
});

const whole: Whole = {
  Userod: { UserNum: 3, UserName: "pfront", EmployeeNum: 12, ClinicNum: 5, DomainUser: "abc\\pfront" },
  UserGroupNums: [22],
  ClinicIsRestricted: true,
  ClinicNums: [5, 6],
  LogOffAfterMinutes: null,
  ErxUserIds: [{ ClinicNum: null, ValueString: "77" }],
  AlertCategoryNums: [],
  AlertClinicNums: [],
  HasPassword: false,
  HasBadge: true,
};
const rules = { isNew: false, hasClinics: true, isAdmin: true, defaultGroup: 23 };

test("what a user can't be saved with", () => {
  const draft = draftOf(whole, 23);
  expect(faultOf(draft, rules)).toBeNull();
  expect(faultOf({ ...draft, name: "" }, rules)).toBe("Please enter a username.");
  expect(faultOf({ ...draft, name: "x " }, { ...rules, isNew: true })).toMatch(/white space/);
  expect(faultOf({ ...draft, groups: [] }, rules)).toMatch(/at least one user group/);
  expect(faultOf({ ...draft, logOff: "-1" }, rules)).toMatch(/positive integer/);
  expect(faultOf({ ...draft, clinic: 7 }, rules)).toMatch(/not restricted to/);
  expect(faultOf({ ...draft, clinic: null }, rules)).toMatch(/does not have a User Default Clinic/);
  // Whoever may only add users gives them the first group, and no provider.
  const added = { ...rules, isNew: true, isAdmin: false };
  expect(faultOf({ ...draft, groups: [22] }, added)).toMatch(/default user group/);
  expect(faultOf({ ...draft, groups: [23], provider: 4 }, added)).toMatch(/provider/);
  // Who is restricted to clinics gives a new user some of them, never all.
  const open = { ...draft, groups: [23], clinic: null, clinics: [] };
  expect(faultOf(open, added)).toBeNull();
  expect(faultOf(open, { ...added, isRestricted: true })).toMatch(/^You are restricted to clinics/);
  expect(opensClinics({ ...draft, clinics: [] }, whole)).toBe(true);
});

test("only what was changed of a user is sent", () => {
  const first = draftOf(whole, 23);
  const how = { hasClinics: true, domain: "abc" };
  expect(requestOf(first, first, whole, how)).toEqual({ UserNum: 3 });
  const draft = { ...first, account: "pat", clinics: [5], erx: { 0: "", 5: " 88 " }, badge: "12", logOff: "0" };
  expect(requestOf(draft, first, whole, how)).toEqual({
    UserNum: 3,
    DomainUser: "abc\\pat",
    ClinicIsRestricted: true,
    ClinicNums: [5],
    ErxUserIds: [
      { ClinicNum: null, ValueString: "" },
      { ClinicNum: 5, ValueString: "88" },
    ],
    BadgeId: "12",
    LogOffAfterMinutes: 0,
  });
  const alerts = { ...first, alerts: [2, 1], alertClinics: [5, -1] };
  expect(requestOf(alerts, first, whole, how)).toMatchObject({ AlertCategoryNums: [1, 2], AlertClinicNums: [-1] });
  const fresh = draftOf(undefined, 23);
  expect(requestOf({ ...fresh, name: "new" }, fresh, undefined, { hasClinics: false, domain: "" })).toMatchObject({
    UserName: "new",
    UserGroupNums: [23],
    LogOffAfterMinutes: null,
  });
});

test("accounts, badges and the name of a copy", () => {
  expect([accountOf("abc\\pat"), accountOf("pat"), accountOf("abc\\"), accountOf(undefined)]).toEqual([
    "pat",
    "pat",
    "",
    "",
  ]);
  expect([domainUserOf("pat", "abc"), domainUserOf(" ", "abc"), domainUserOf("pat", "")]).toEqual([
    "abc\\pat",
    "",
    "pat",
  ]);
  expect([swiped("0042", "004200000017"), swiped("00", "004")]).toEqual(["00000017", "004"]);
  expect(copyName("pat", [{ UserName: "pat" }])).toBe("pat(Copy)");
  expect(copyName("pat", [{ UserName: "Pat(copy)" }])).toBe("pat(Copy)(2)");
  const pat = { UserNum: 1, UserName: "pat", DomainUser: "abc\\pat", IsHidden: false, DateTLastLogin: null };
  const same = { ...pat, UserNum: 2, UserName: "sam", DateTLastLogin: "2027-01-11T08:00:00" };
  expect(toLookAt(pat, [pat, same], "abc")).toEqual(["Also linked to sam", "Linked, but never signed in"]);
  expect(toLookAt({ ...same, DomainUser: "" }, [], "abc")).toEqual(["No Windows account is linked"]);
  expect(toLookAt(same, [same], "other")).toEqual(["Linked to an account of another domain"]);
});

const admin = { has: ["Setup", "SecurityAdmin", "BadgeIdEdit"] };

test("a user is found, changed and copied", async () => {
  const { last } = openAt("/setup/security", admin);
  const grid = await screen.findByRole("grid", { name: "Users" });
  await expectNoAxeFaults();
  expect(within(grid).queryByText("oldhand")).toBeNull();
  fireEvent.click(screen.getByLabelText("Show hidden"));
  expect(within(grid).getByText("oldhand")).toBeTruthy();
  type("Username", "pfr");
  expect(within(grid).queryByText("oldhand")).toBeNull();
  fireEvent.doubleClick(within(grid).getByText("pfront"));
  await screen.findByRole("heading", { name: "User Edit" });
  await screen.findByLabelText(/^Name/);
  type("Automatic logoff time in minutes", "15");
  const groups = within(screen.getByRole("group", { name: "User Group(s)" }));
  fireEvent.click(groups.getByLabelText("Trainees"));
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(last("POST /api/v1/userods/Save")?.body).toEqual({
    UserNum: 3,
    LogOffAfterMinutes: 15,
    UserGroupNums: [22, 23],
  });
  fireEvent.pointerDown(within(grid).getByText("pfront"), { button: 0, pointerType: "mouse" });
  fireEvent.click(within(grid).getByText("pfront"));
  press("Copy User");
  await screen.findByText(/^pfront\(Copy\) is there/);
});

test("what the groups of a user give, and whose DoseSpot ID it is", async () => {
  const { last } = openAt("/setup/security", admin);
  const grid = await screen.findByRole("grid", { name: "Users" });
  fireEvent.doubleClick(within(grid).getByText("pfront"));
  await screen.findByText("User ID 3");
  fireEvent.click(screen.getByRole("radio", { name: "Permissions" }));
  const given = within(screen.getByRole("list", { name: "What the user may do" }));
  expect(given.getByText(/if days newer than 1/)).toBeTruthy();
  expect(given.queryByText("Security Admin")).toBeNull();
  await expectNoAxeFaults();
  type("Find a permission", "security admin");
  await screen.findByText("Nothing with these words is given.");
  fireEvent.click(screen.getByRole("radio", { name: "User" }));
  type(/^DoseSpot User ID/, "77");
  press("Save");
  await screen.findByText(/^Another user has one of these eRx user IDs: Dr\. Example\./);
  await asked("Continue");
  await waitFor(() => expect(last("POST /api/v1/userods/Save")?.body?.Confirm).toEqual(["erx_ids_in_use"]));
});

test("nobody adds a user without a group for new ones", async () => {
  openAt("/setup/security", {
    has: ["AddNewUser"],
    lists: { Prefs: [{ PrefName: "DefaultUserGroup", ValueString: "0" }] },
  });
  await screen.findByText(/^The default user group is not set/);
});

test("All takes the clinics away to which a user is restricted", async () => {
  openAt("/setup/security", {
    ...admin,
    lists: {
      Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }],
      Clinics: [{ ClinicNum: 91, Abbr: "Hill", Description: "Hill", IsHidden: false, ItemOrder: 9 }],
    },
  });
  const grid = await screen.findByRole("grid", { name: "Users" });
  fireEvent.doubleClick(within(grid).getByText("pfront"));
  fireEvent.click(await screen.findByRole("radio", { name: "Clinics" }));
  type("User Default Clinic", "1");
  const clinics = within(screen.getByRole("group", { name: "Restrict user to these clinics" }));
  const hill = clinics.getByLabelText<HTMLInputElement>("Hill");
  fireEvent.click(hill);
  expect(hill.checked).toBe(true);
  type("User Default Clinic", "0");
  expect(hill.checked).toBe(false);
});

test("a group gets and loses permissions at once", async () => {
  const { last } = openAt("/setup/security?view=groups", admin);
  fireEvent.click(await screen.findByRole("button", { name: /^Front Desk/ }));
  await screen.findByText(/^9 of \d+ permissions$/);
  await expectNoAxeFaults();
  type("Find a permission", "appointment");
  fireEvent.click(screen.getByRole("checkbox", { name: /^Appointment Move/ }));
  await waitFor(() =>
    expect(last("POST /api/v1/usergroups/{}/Permissions")?.body).toEqual({ Revoke: ["AppointmentMove"] }),
  );
  expect(last("POST /api/v1/usergroups/{}/Permissions")?.ifMatch).toMatch(/^"/);
  await screen.findByText(/^8 of \d+ permissions$/);
  // One with a limit asks for it first.
  type("Find a permission", "payment");
  press(/^Payment Create: if days newer than 1/);
  await screen.findByRole("heading", { name: "Edit Group Permission" });
  type("Only if newer than this many days", "7");
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("if days newer than 7");
  expect(last("POST /api/v1/usergroups/{}/Permissions")?.body).toEqual({
    Grant: [{ PermType: "PaymentCreate", NewerDays: 7 }],
  });
  // Reports are given one by one.
  type("Find a permission", "reports");
  press(/^Reports: 1 reports only/);
  fireEvent.click(await screen.findByLabelText("Birthdays"));
  press("Save");
  await screen.findByText("2 reports only");
  expect(last("POST /api/v1/grouppermissions/SetItems")?.body).toMatchObject({
    PermType: "Reports",
    Groups: [{ UserGroupNum: 22, FKeys: [2, 3], FKeysOld: [2] }],
  });
});

test("who gets in: an administrator with an account of the practice's domain who isn't hidden", () => {
  const user = (UserNum: number, more: object = {}) => ({
    UserNum,
    UserName: `u${UserNum}`,
    DomainUser: "own\\u",
    IsHidden: false,
    DateTLastLogin: "",
    ...more,
  });
  const users = [
    user(1),
    user(2, { IsHidden: true }),
    user(3, { DomainUser: "other\\u" }),
    user(4, { DomainUser: "" }),
    user(5),
  ];
  const numbers = (domain: string) =>
    adminsWhoGetIn(users, ({ UserNum }) => UserNum !== 5, domain).map(({ UserNum }) => UserNum);
  expect(numbers("own")).toEqual([1]);
  expect(numbers("")).toEqual([1, 3]);
});

test("the last administrators keep their permission", async () => {
  openAt("/setup/security?view=groups", admin);
  await screen.findByRole("button", { name: /^Admin/ });
  type(await screen.findByLabelText("Find a permission").then(() => "Find a permission"), "security admin");
  fireEvent.click(screen.getByRole("checkbox", { name: /^Security Admin/ }));
  await screen.findByText(/^Only administrators of this user group can sign in with a Windows account/);
  await asked("Take it away");
  await screen.findByText(/No other group has Security Admin/);
  press("Edit Group");
  await screen.findByRole("heading", { name: "User Group Edit" });
});

test("Windows accounts: what needs a look, and a link taken away", async () => {
  const { last } = openAt("/setup/security?view=accounts", admin);
  await screen.findByText("4 users, 2 to look at");
  await expectNoAxeFaults();
  fireEvent.contextMenu(screen.getByText("Linked, but never signed in"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Remove Link" }));
  await asked("Remove Link");
  await waitFor(() => expect(last("POST /api/v1/userods/Save")?.body).toEqual({ UserNum: 3, DomainUser: "" }));
});

test("a badge is given and taken away; that of an administrator only by one", async () => {
  const { last } = openAt("/setup/security?view=badges", { has: ["BadgeIdEdit"] });
  press(await screen.findByRole("button", { name: "pfront" }).then(() => "pfront"));
  await screen.findByRole("heading", { name: "Edit Badge ID" });
  type("Badge ID", "00000042");
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("The badge is saved.");
  expect(last("POST /api/v1/userods/{}/SetBadgeId")?.body).toEqual({ BadgeId: "00000042" });
  press("Dr. Example");
  await screen.findByText(/^This user has Security Admin/);
});

test("alert categories: a copy of an internal one can be changed", async () => {
  const { last } = openAt("/setup/security?view=alerts", admin);
  press(await screen.findByRole("button", { name: "Front desk" }).then(() => "Front desk"));
  fireEvent.click(await screen.findByLabelText("Patient Arrival"));
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/alertcategories/{}/Save")?.body).toMatchObject({
      Description: "Front desk",
      AlertTypes: ["WebMailReceived", "PatientArrival"],
      ShownAlertTypes: ["WebMailReceived"],
    }),
  );
  press("What can be done with All alerts");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Copy" }));
  await screen.findByRole("button", { name: "All alerts(Copy)" });
});

test("the settings for everybody, and the lock", async () => {
  const { last } = openAt("/setup/security?view=global", admin);
  fireEvent.click(await screen.findByRole("switch", { name: /^Time card security enabled/ }));
  fireEvent.click(screen.getByRole("switch", { name: "Users cannot edit their own time card" }));
  fireEvent.click(screen.getByRole("switch", { name: /except current pay period/ }));
  fireEvent.click(screen.getByRole("switch", { name: /^Disable monthly backup reminder/ }));
  await asked("Continue");
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("The settings are saved.");
  const sent = (last("POST /api/v1/preferences/Save")?.body?.Items ?? []) as {
    PrefName: string;
    ValueString: string;
  }[];
  expect(Object.fromEntries(sent.map(({ PrefName, ValueString }) => [PrefName, ValueString]))).toEqual({
    TimecardSecurityEnabled: "1",
    TimecardUsersCantEditPastPayPeriods: "1",
    BackupReminderLastDateRun: "9999-11-30",
  });
  press("Change");
  await screen.findByRole("heading", { name: "Lock Date" });
  // So many days are asked about; without an answer nothing is saved.
  const before = last("POST /api/v1/preferences/Save");
  type("Lock Days", "4000");
  press("Save");
  await asked("Cancel");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(last("POST /api/v1/preferences/Save")).toBe(before);
  type("Lock Days", "30");
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/Save")?.body?.Items).toMatchObject([
      { PrefName: "SecurityLockDays", ValueString: "30" },
    ]),
  );
});
