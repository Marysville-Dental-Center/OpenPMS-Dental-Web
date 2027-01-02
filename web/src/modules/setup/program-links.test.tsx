// SPDX-License-Identifier: AGPL-3.0-or-later
// Program links: what is saved of one, what the single windows check, and the page against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { newAccount } from "./programs/Erx";
import {
  bodyOf,
  type Draft,
  draftOf,
  hasSecret,
  keyOf,
  ownClinics,
  secretState,
  valueAt,
  type Whole,
  withValue,
} from "./programs/link";
import { linkFault, type Now, opensFrom, plainWindow, windows } from "./programs/windows";
import { openAt } from "./testing";

giveSizes();

const setting = (PropertyDesc: string, Value: string | null, ClinicNum = 0, more = {}) => ({
  PropertyDesc,
  Value,
  ClinicNum,
  IsSet: Value !== "",
  IsMasked: Value === null,
  IsHighSecurity: Value === null,
  ...more,
});
const whole = (ProgName: string, ...Properties: readonly object[]) =>
  ({ ProgramNum: 7, ProgName, ProgDesc: "Made-up", Enabled: false, ToolBars: [], Properties }) as unknown as Whole;

test("a clinic has the practice's settings until it has its own", () => {
  const link = whole(
    "XDR",
    setting("Location ID", "A"),
    setting("Location ID", "A", 1),
    setting("Location ID", "B", 2),
  );
  const draft = draftOf(link, "");
  expect([0, 1, 2, 3].map((clinic) => valueAt(link, draft, clinic, "Location ID"))).toEqual(["A", "A", "B", "A"]);
  const next = withValue(link, draft, 0, "Location ID", "C");
  expect([0, 1, 2, 3].map((clinic) => valueAt(link, next, clinic, "Location ID"))).toEqual(["C", "C", "B", "C"]);
  expect(bodyOf(link, next, "").Properties).toHaveLength(2);
  expect(bodyOf(link, withValue(link, draft, 3, "Location ID", "A"), "").Properties).toEqual([
    { PropertyDesc: "Location ID", ClinicNum: 3, Value: "A" },
  ]);
  expect(bodyOf(link, withValue(link, draft, 3, "Other", ""), "")).toEqual({ ProgramNum: 7 });
  const gone = { ...draft, removed: [2, 3] };
  expect(valueAt(link, gone, 2, "Location ID")).toBe("A");
  expect(bodyOf(link, gone, "")).toEqual({ ProgramNum: 7, RemoveClinicNums: [2] });
  expect(ownClinics(link, gone)).toEqual([1]);
});

test("passwords: only what was typed goes out, also to the clinics that have the same", () => {
  const link = whole(
    "Clerri",
    setting("Key", null, 0, { IsSet: true }),
    setting("Key", null, 1, { IsSet: true, IsSameAsPractice: true }),
    setting("Key", null, 2, { IsSet: true, IsSameAsPractice: false }),
  );
  const draft = draftOf(link, "");
  expect(bodyOf(link, draft, "")).toEqual({ ProgramNum: 7 });
  expect(secretState(link, draft, 3, "Key")).toBe("practice");
  const typed: Draft = { ...draft, secrets: { [keyOf(0, "Key")]: "new" } };
  expect(bodyOf(link, typed, "").Secrets?.map(({ ClinicNum }) => ClinicNum)).toEqual([0, 1]);
  const cleared: Draft = { ...draft, secrets: { [keyOf(0, "Key")]: "" } };
  expect(secretState(link, cleared, 0, "Key")).toBe("cleared");
  expect(hasSecret(link, cleared, 0, "Key")).toBe(false);
  expect(bodyOf(null, { ...draftOf(null, ""), ProgDesc: "New", bars: ["MainToolbar"] }, "")).toMatchObject({
    ProgDesc: "New",
    Enabled: false,
    ToolBars: ["MainToolbar"],
  });
  expect(bodyOf(link, { ...draft, override: "C:/x" }, "ROOM-1").PathOverride).toEqual({
    ComputerName: "ROOM-1",
    Path: "C:/x",
  });
});

const fault = (ProgName: string, values: Record<string, string>, more: Partial<Draft> = {}, clinic = 0) => {
  const link = whole(ProgName);
  const draft = Object.entries(values).reduce(
    (now, [name, value]) => withValue(link, now, 0, name, value),
    draftOf(link, ""),
  );
  const now: Now = { whole: link, draft: { ...draft, Enabled: true, ...more }, clinic };
  return linkFault(now) ?? windows[ProgName]?.fault?.(now) ?? null;
};

test("what the single windows check", () => {
  const key = { secrets: { [keyOf(0, "Client Key")]: "k" } };
  expect(fault("Clerri", {})).toMatch(/Enter the dashboard address/);
  expect(fault("Clerri", { "Dashboard Address": "http://x.example" })).toMatch(/https/);
  expect(fault("Clerri", { "Dashboard Address": "https://x.example/[ClientKey]" })).toMatch(/Client Key/);
  expect(fault("Clerri", { "Dashboard Address": "https://x.example/[ClientKey]" }, key)).toBeNull();
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const microsoft = (tenant: string, personal = "0", uri = "http://localhost") =>
    fault("Microsoft365Email", {
      "Application (client) ID": id,
      "Directory (tenant) ID": tenant,
      "Allow personal accounts": personal,
      "Redirect URI": uri,
    });
  expect(microsoft(id)).toBeNull();
  expect(microsoft("office.example")).toBeNull();
  expect(microsoft("nothing")).toMatch(/verified domain/);
  expect(microsoft("common")).toMatch(/personal/);
  expect(microsoft("common", "1")).toBeNull();
  expect(microsoft(id, "0", "https://x.example")).toMatch(/Redirect URI/);
  expect(fault("USPSAddresses", { "Consumer Key": "a" })).toMatch(/before enabling/);
  expect(fault("PostcardMania", {}, { secrets: { [keyOf(0, "API Key")]: "k" } })).toMatch(/API secret/);
  expect(fault("eClinicalWorks", { eClinicalWorksMode: "0", DefaultUserGroup: "0" })).toMatch(/user group/);
  expect(fault("eClinicalWorks", { eClinicalWorksMode: "1", DefaultUserGroup: "0" })).toBeNull();
  expect(fault("Podium", {})).toMatch(/integration name/);
  expect(linkFault({ whole: null, draft: draftOf(null, ""), clinic: 0 })).toMatch(/description/);
});

test("a web page opens addresses, and no programs", () => {
  expect(opensFrom({ ProgName: "", Path: "https://x.example" })).toBe("web");
  expect(opensFrom({ ProgName: "", Path: "C:/viewer.exe" })).toBe("windows");
  expect(opensFrom({ ProgName: "XDR", Path: "C:/x.exe" })).toBe("windows");
  expect(opensFrom({ ProgName: "Podium" })).toBe("web");
  const own = plainWindow(
    whole("Apteryx", setting("Name", "a"), setting("Word", null), setting("ClinicHideButton", "")),
  );
  expect(own.groups[0]?.items.map(({ is, name }) => `${is} ${name}`)).toEqual(["text Name", "secret Word"]);
  expect(newAccount()).toMatch(/^OPMS-[A-Z0-9]{10}$/);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const has = ["Setup", "ManageHighSecurityProgProperties", "SecurityAdmin"];

test("a link with a password: it is changed, and nothing of the old one shows", async () => {
  const { last } = openAt("/setup/program-links", { has });
  await screen.findByText("Ended service (discontinued)");
  expect(screen.getAllByRole("link", { name: "Setup > Card Processors" }).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Made-up viewer" }));
  const field = await screen.findByLabelText<HTMLInputElement>("Viewer Password");
  expect(field.value).toBe("");
  await screen.findByText("One is saved. Leave it blank to keep it.");
  await screen.findByText(/Opens only from the Windows app/);
  await expectNoAxeFaults();
  fireEvent.change(field, { target: { value: "made-up" } });
  fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/programs/Save")?.body).toEqual({
      ProgramNum: 6952,
      Enabled: true,
      Secrets: [{ PropertyDesc: "Viewer Password", ClinicNum: 0, Value: "made-up" }],
    }),
  );
});

test("the address check is tested with what is typed, and can't be on without its keys", async () => {
  const { last } = openAt("/setup/program-links", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up address check" }));
  fireEvent.click(await screen.findByRole("switch", { name: "Enabled" }));
  press("Save");
  await screen.findByText("Enter the Consumer Key and Consumer Secret before enabling.");
  fireEvent.change(screen.getByLabelText("Consumer Key"), { target: { value: "k1" } });
  fireEvent.change(screen.getByLabelText("Consumer Secret"), { target: { value: "s1" } });
  press("Test connection");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Test" }));
  await screen.findByText("Connected.");
  expect(last("POST /api/v1/programs/AddressCheckTest")?.body).toEqual({
    ConsumerKey: "k1",
    ConsumerSecret: "s1",
    Environment: "Testing",
  });
});

test("the server keeps a token by itself, and it goes there first", async () => {
  const { asked, last } = openAt("/setup/program-links", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up reviews" }));
  fireEvent.change(await screen.findByLabelText("API Token (required)"), { target: { value: "t1" } });
  fireEvent.change(screen.getByLabelText("Location ID (required)"), { target: { value: "L1" } });
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/programs/Save")).toBeDefined());
  expect(last("POST /api/v1/programlinks/{}/SetCredentials")?.body).toEqual({
    ClinicNum: 0,
    Values: { ApiToken: "t1" },
  });
  const names = asked.map(({ name }) => name);
  expect(names.indexOf("POST /api/v1/programlinks/{}/SetCredentials")).toBeLessThan(
    names.indexOf("POST /api/v1/programs/Save"),
  );
  expect(JSON.stringify(last("POST /api/v1/programs/Save")?.body)).not.toContain("t1");
});

test("eRx: the server contacts DoseSpot once it is turned on, and an account ID is replaced after a question", async () => {
  const { last } = openAt("/setup/program-links", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up eRx" }));
  fireEvent.click(await screen.findByRole("switch", { name: /^The server contacts DoseSpot/ }));
  press("Generate an Account ID");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/programs/Save")?.body).toEqual({
      ProgramNum: 6958,
      Properties: [{ PropertyDesc: "DoseSpot Through Service", ClinicNum: 0, Value: "1" }],
    }),
  );
});

test("CareCredit: its connection is whole before it is on, and the batch times go with it", () => {
  const good = {
    CareCreditApiBaseUrl: "https://api.example.com",
    CareCreditIhsBaseUrl: "https://pages.example.com",
    CareCreditTokenPath: "/v1/token",
    CareCreditPrefillPath: "/v1/prefill",
    CareCreditPullbackPath: "/v1/pullback",
    CareCreditPartnerCode: "PX1",
  };
  const on = (more: Record<string, string>) => fault("CareCredit", { ...good, ...more }, { Enabled: true });
  expect(on({})).toBeNull();
  expect(on({ CareCreditIhsBaseUrl: "" })).toBe("Hosted-page base URL is missing.");
  expect(on({ CareCreditPrefillPath: "" })).toBe("Prefill path is missing.");
  for (const code of ["", "1065"]) expect(on({ CareCreditPartnerCode: code })).toMatch(/partner code/);
  for (const path of ["https://x.example/v1", "//x", "/a b", "/a?b"])
    expect(on({ CareCreditBatchPath: path })).toMatch(/Batch path must be a path/);
  expect(fault("CareCredit", { CareCreditApiBaseUrl: "http://api.example.com" }, { Enabled: false })).toMatch(/https/);
  expect(fault("CareCredit", {}, { Enabled: false })).toBeNull();
  const prefs = { CareCreditBatchProcessDateTime: "" };
  expect(fault("CareCredit", {}, { Enabled: false, prefs })).toBe("Enter the batch times.");
});
