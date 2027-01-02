// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Advanced Setup: what the server does at which time, whom it knows, and where files go.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { draftOf, hieFault } from "./advanced/Hie";
import { processFault, verifyPage } from "./advanced/ScheduledProcesses";
import { openAt } from "./testing";

test("the same work isn't done twice at one time", () => {
  const others = [{ ScheduledAction: "RecallSync" as const, minutes: 60 }];
  expect(processFault({ ScheduledAction: null, minutes: 60 }, others)).toMatch(/Action must be selected/);
  expect(processFault({ ScheduledAction: "RecallSync", minutes: null }, others)).toMatch(/valid time/);
  expect(processFault({ ScheduledAction: "RecallSync", minutes: 60 }, others)).toMatch(/identical/);
  expect(processFault({ ScheduledAction: "Statements", minutes: 60 }, others)).toBeNull();
  const whys = (features?: string[]) =>
    verifyPage(features).groups.flatMap(({ rows }) =>
      rows.flatMap((row) => (row.kind !== "way" && row.why !== undefined ? [row.text] : [])),
    );
  expect(whys()).toEqual([]);
  expect(whys(["InsBatchVerifyChangeInsHist"])).toEqual(["Create Adjustments"]);
});

test("a clinic's export begins as the practice's is", () => {
  const practice = {
    HieClinicNum: 1,
    ClinicNum: null,
    SupportedCarrierFlags: ["Medicaid" as const],
    PathExportCCD: "x",
    TimeOfDayExportCCD: "20:30:00",
    IsEnabled: false,
  };
  expect(draftOf(undefined, practice)).toEqual({
    IsEnabled: true,
    PathExportCCD: "x",
    isMedicaidOnly: true,
    minutes: 20 * 60 + 30,
  });
  expect(draftOf(undefined, undefined).minutes).toBe(21 * 60);
  expect(hieFault(draftOf(undefined, undefined))).toMatch(/cannot be blank/);
  expect(hieFault({ ...draftOf(undefined, undefined), IsEnabled: false })).toBeNull();
});

test("a time is saved as one of the practice", async () => {
  const { last } = openAt("/setup/advanced/scheduled-processes", { has: ["Setup"] });
  fireEvent.click(await screen.findByRole("button", { name: "Recall Sync" }));
  await expectNoAxeFaults();
  const panel = within(await screen.findByRole("complementary", { name: "Edit Scheduled Process" }));
  fireEvent.change(panel.getByLabelText("Time To Run"), { target: { value: "2:15a" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("PUT /api/v1/scheduledprocesses/{}")).toBeTruthy());
  const body = last("PUT /api/v1/scheduledprocesses/{}")?.body as { TimeToRun: string };
  expect(Object.keys(body)).toEqual(["TimeToRun"]);
  expect(body.TimeToRun).toMatch(/T02:15:00-0[78]:00$/);
});

test("a changed key is accepted only with the one that was seen", async () => {
  const { last } = openAt("/setup/advanced/ssh-host-keys", { has: ["SecurityAdmin"] });
  const row = (await screen.findByText("labs.example.com")).closest("tr") as HTMLElement;
  await expectNoAxeFaults();
  fireEvent.click(within(row).getByRole("button", { name: /^What can be done/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Accept Changed Key" }));
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toMatch(/SHA256:sAmPlE1nVeNtEdkEyFaKe.*SHA256:nEwExAmPlEkEy/);
  fireEvent.click(within(question).getByRole("button", { name: "Accept it" }));
  await waitFor(() =>
    expect(last("POST /api/v1/sshhostkeys/{}/Accept")?.body).toEqual({
      RefusedKeyType: "ssh-ed25519",
      RefusedFingerprintSha256: "nEwExAmPlEkEy",
    }),
  );
});

test("a folder that the server doesn't reach is asked about", async () => {
  const { last } = openAt("/setup/advanced/hie", { has: ["Setup"] });
  fireEvent.click(await screen.findByRole("button", { name: "Practice" }));
  await expectNoAxeFaults();
  const panel = within(await screen.findByRole("complementary", { name: "HIE Setup" }));
  fireEvent.change(panel.getByLabelText("Export Path"), { target: { value: "C:\\Example" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toMatch(/folder of one computer/);
  expect(last("PUT /api/v1/hieclinics")).toBeUndefined();
  fireEvent.click(within(question).getByRole("button", { name: "Save anyway" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/hieclinics")?.body).toMatchObject({
      Items: [{ HieClinicNum: 9901, PathExportCCD: "C:\\Example", TimeOfDayExportCCD: "21:00:00", IsEnabled: true }],
    }),
  );
});

test("clinics are turned on only after a question", async () => {
  const { last } = openAt("/setup/advanced/show-features", { has: ["ShowFeatures", "SecurityAdmin"] });
  const clinics = await screen.findByRole("switch", { name: /^Clinics/ });
  await expectNoAxeFaults();
  fireEvent.click(clinics);
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Continue" }));
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/Save")?.body).toMatchObject({
      Items: [{ PrefName: "EasyNoClinics", ValueString: "0" }],
    }),
  );
});

test("where the images are is said, and not changed here", async () => {
  openAt("/setup/advanced/data-paths", { has: ["Setup"] });
  expect(await screen.findByText(/In a folder/)).toBeTruthy();
  expect(await screen.findByLabelText("Export Path")).toBeTruthy();
  await expectNoAxeFaults();
});

test("who may see the jobs of Workflow sees how those of a setting went", async () => {
  const job = (JobType: string, more: object) => ({ JobNum: 1, JobType, Enabled: true, Settings: {}, ...more });
  const jobs = [
    job("InsuranceCheck", { Enabled: false }),
    job("HieExport", {
      Settings: { HieClinicNum: 9901 },
      LastRunAt: "2027-01-11T21:05:00-08:00",
      LastRunState: "Failed",
    }),
  ];
  const given = { has: ["Setup", "WorkflowSetup"] };
  openAt("/setup/advanced/hie", given).routes["GET /api/v1/workflow/jobs"] = () => ({ Items: jobs, Next: null });
  const row = (await screen.findByText("Failed")).closest("tr") as HTMLElement;
  expect(within(row).getByText("01/11/2027 9:05 PM")).toBeTruthy();
  cleanup();
  openAt("/setup/advanced/scheduled-processes", given).routes["GET /api/v1/workflow/jobs"] = () => ({
    Items: jobs,
    Next: null,
  });
  expect(await screen.findByText("Off in Workflow")).toBeTruthy();
  expect(screen.getByText("Not in Workflow")).toBeTruthy();
});
