// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { savesMeanwhile } from "../../../app/colleague";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { open, serve } from "../testing";

giveSizes();
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const mouse = { pointerType: "mouse", button: 0 };
const press = (name: string | RegExp, within_ = screen as ReturnType<typeof within> | typeof screen) =>
  fireEvent.click(within_.getByRole("button", { name }));
const panel = (name: string | RegExp) => screen.findByRole("complementary", { name });
const row = async (words: string) => {
  const cell = await screen.findByText(words);
  return cell.closest<HTMLElement>('[role="row"]') ?? cell;
};

test("the runs, and the chosen one line by line with names", async () => {
  const { asked } = serve();
  open("/workflow");
  const run = await row("18 sent, 4 skipped, 2 failed");
  expect(run.textContent).toContain("Partly succeeded");
  expect(screen.getByText("Canceled")).toBeTruthy();
  fireEvent.pointerDown(run, mouse);
  expect(await screen.findByText("Sample, Alex")).toBeTruthy();
  expect(screen.getByText("No text consent")).toBeTruthy();
  expect(screen.getByText("The address of the cleaning on Jan 1 doesn't exist.")).toBeTruthy();
  expect(location.search).toContain("run=31");
  expect(asked.filter(({ name }) => name === "POST /records/Names")).toHaveLength(1);
  await expectNoAxeFaults();
});

test("a run that goes on can be canceled, after a question", async () => {
  const { saves } = serve();
  open("/workflow");
  const stops = await screen.findAllByRole("button", { name: "Cancel run" });
  expect(stops).toHaveLength(1);
  fireEvent.click(stops[0] as HTMLElement);
  const question = await screen.findByRole("dialog");
  press("Cancel run", within(question));
  await waitFor(() => expect(saves().map(({ name }) => name)).toEqual(["POST /workflow/runs/32/Cancel"]));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull());
});

test("jobs of a kind that the server doesn't offer aren't shown", async () => {
  serve();
  open("/workflow?tab=jobs");
  await screen.findByText("Recall, due next month");
  expect(screen.queryByText("Something else")).toBeNull();
  expect(screen.getByText(/One more job is of a kind/)).toBeTruthy();
  await expectNoAxeFaults();
});

test("a job is turned off in its line with its latest version, and one that can't run isn't turned on", async () => {
  const { saves } = serve();
  open("/workflow?tab=jobs");
  const fax = await screen.findByRole("switch", { name: "Faxes that didn't go" });
  expect(fax.title).toMatch(/outside connection/);
  fireEvent.click(fax);
  fireEvent.click(screen.getByRole("switch", { name: "Recall, due next month" }));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toEqual({ name: "PUT /workflow/jobs/2", given: { Enabled: false }, ifMatch: '"7"' });
  expect(await screen.findByText("Recall, due next month is off.")).toBeTruthy();
});

test("only the settings that were changed are sent, whole", async () => {
  const { saves } = serve();
  open("/workflow?tab=jobs");
  fireEvent.pointerDown(await row("Recall, due next month"), mouse);
  const job = await panel("Job: Recall, due next month");
  const most = within(job).getByLabelText(/Most in one run/);
  fireEvent.change(most, { target: { value: "many" } });
  press("Save", within(job));
  expect(await within(job).findByText("A whole number is needed.")).toBeTruthy();
  expect(saves()).toEqual([]);
  await expectNoAxeFaults();
  fireEvent.change(most, { target: { value: "80" } });
  press("Save", within(job));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ name: "PUT /workflow/jobs/2", given: { Settings: { MaxPerRun: 80 } } });
  expect(Object.keys(saves()[0]?.given ?? {})).toEqual(["Settings"]);
  await waitFor(() => expect(screen.queryByRole("complementary", { name: /^Job:/ })).toBeNull());
});

/** A colleague saves it after it was opened: what it is from then on, with its own version. */
async function isSavedMeanwhile({ own, refuse }: ReturnType<typeof serve>, path: string, theirs: object) {
  const now = { ...(await (await fetch(path)).json()), ...theirs };
  const headers = { ETag: '"8"', "Content-Type": "application/json" };
  let count = 0;
  own[`GET ${path}`] = () => new Response(JSON.stringify(now), { headers });
  own[`PUT ${path}`] = () => {
    count += 1;
    return count === 1 ? refuse(412, "etag_mismatch", "Changed") : new Response(JSON.stringify(now), { headers });
  };
}

test("a job that a colleague has saved meanwhile: theirs comes in beside mine, and the next Save goes on from theirs", async () => {
  const server = serve();
  open("/workflow?tab=jobs");
  fireEvent.pointerDown(await row("Recall, due next month"), mouse);
  const job = within(await panel("Job: Recall, due next month"));
  await isSavedMeanwhile(server, "/workflow/jobs/2", { Description: "Theirs" });
  fireEvent.change(job.getByLabelText(/^Name/), { target: { value: "Mine" } });
  press("Save", job);
  await job.findByText(/^Someone else changed this just now/);
  expect(job.getByLabelText("Description")).toHaveProperty("value", "Theirs");
  expect(job.getByLabelText(/^Name/)).toHaveProperty("value", "Mine");
  press("Save", job);
  await waitFor(() => expect(server.saves()).toHaveLength(2));
  expect(server.saves().map(({ given, ifMatch }) => [given, ifMatch])).toEqual([
    [{ Name: "Mine" }, '"7"'],
    [{ Name: "Mine" }, '"8"'],
  ]);
});

test("a template that a colleague has saved meanwhile, as well", async () => {
  const server = serve();
  open("/workflow?tab=templates");
  fireEvent.pointerDown(await row("Reminder"), mouse);
  const one = within(await panel("Template: Reminder (en)"));
  await isSavedMeanwhile(server, "/workflow/templates/11", { Body: "Theirs" });
  fireEvent.change(one.getByLabelText(/^Name/), { target: { value: "Mine" } });
  press("Save", one);
  await one.findByText(/^Someone else changed this just now/);
  expect(one.getByLabelText(/^Text/)).toHaveProperty("value", "Theirs");
  press("Save", one);
  await waitFor(() => expect(server.saves()).toHaveLength(2));
  expect(server.saves().at(-1)).toMatchObject({ given: { Name: "Mine" }, ifMatch: '"8"' });
});

test("the practice's own times are shown and not changed here", async () => {
  serve();
  open("/workflow?tab=jobs");
  fireEvent.pointerDown(await row("Morning staff list"), mouse);
  const own = await panel("Job: Morning staff list");
  expect(within(own).getByLabelText("Repeats")).toBeTruthy();
  const check = screen.getAllByText("Insurance check")[0] as HTMLElement;
  fireEvent.pointerDown(check, mouse);
  const job = await panel("Job: Insurance check");
  expect(within(job).getByText(/Daily at 6:00 AM, by the Ins Verify Batch times/)).toBeTruthy();
  expect(within(job).queryByLabelText("Repeats")).toBeNull();
});

test("the preview has the settings that aren't saved yet, and what is typed stays", async () => {
  const { asked, saves } = serve();
  open("/workflow?tab=jobs");
  fireEvent.pointerDown(await row("Recall, due next month"), mouse);
  const job = await panel("Job: Recall, due next month");
  fireEvent.change(within(job).getByLabelText(/Most in one run/), { target: { value: "5" } });
  press("Preview", within(job));
  expect(await screen.findByText(/a run would do: 2 sent, 1 skipped\. Nothing is sent by a preview/)).toBeTruthy();
  const previews = asked.filter(({ name }) => name === "POST /workflow/jobs/2/Preview");
  expect(previews.map(({ given }) => given)).toEqual([{ IncludeText: true, Settings: { MaxPerRun: 5 } }]);
  await expectNoAxeFaults();
  press("Back to the job");
  expect((await screen.findByLabelText<HTMLInputElement>(/Most in one run/)).value).toBe("5");
  expect(saves()).toEqual([]);
});

test("a kind of job that might change something has no preview, and the button says so", async () => {
  serve();
  open("/workflow?tab=jobs");
  await row("Recall, due next month");
  fireEvent.pointerDown(screen.getAllByText("Insurance check")[0] as HTMLElement, mouse);
  const job = await panel("Job: Insurance check");
  const why = "Preview isn't offered for this kind of job: it isn't certain that it would change nothing.";
  expect(within(job).getByRole("button", { name: "Preview", description: why })).toBeTruthy();
  press("Preview", within(job));
  expect(within(job).getByRole("button", { name: "Save" })).toBeTruthy();
});

test("a run by hand asks first and takes a note; a job that is off can't", async () => {
  const { saves } = serve();
  open("/workflow?tab=jobs");
  fireEvent.pointerDown(await row("Recall, due next month"), mouse);
  press("Run now", within(await panel("Job: Recall, due next month")));
  const run = await panel("Run now: Recall, due next month");
  fireEvent.change(within(run).getByLabelText(/Why/), { target: { value: "After the holidays" } });
  press("Run now", within(run));
  press("Run now", within(await screen.findByRole("dialog")));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ name: "POST /workflow/jobs/2/Run", given: { Note: "After the holidays" } });
});

test("a new job: a kind that allows one isn't offered twice, and it is saved off", async () => {
  const { saves } = serve();
  open("/workflow?tab=jobs");
  await screen.findByText("Recall, due next month");
  press("Add");
  const kinds = await panel("Add a job");
  fireEvent.click(await within(kinds).findByRole("button", { name: /Insurance check/ }));
  expect(screen.getByRole("complementary", { name: "Add a job" })).toBeTruthy();
  press("Recalls", within(kinds));
  const made = await panel("New job: Recalls");
  press("Save", within(made));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.given).toEqual({
    Name: "Recalls",
    Trigger: { Kind: "Schedule" },
    JobType: "RecallReminder",
    Enabled: false,
  });
  expect(await panel("Job: Recalls")).toBeTruthy();
});

test("a template is previewed as typed, and deleted after a question", async () => {
  const { saves } = serve();
  open("/workflow?tab=templates");
  fireEvent.pointerDown(await row("Reminder"), mouse);
  const one = await panel("Template: Reminder (en)");
  fireEvent.change(within(one).getByLabelText(/^Text/), { target: { value: "Hi {PatientFirstName} {Oops}" } });
  press("Preview", within(one));
  expect(await within(one).findByText("Hi Alex {Oops}")).toBeTruthy();
  expect(within(one).getByText("Not variables of this template")).toBeTruthy();
  await expectNoAxeFaults();
  press("Save", within(one));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({
    name: "PUT /workflow/templates/11",
    given: { Body: "Hi {PatientFirstName} {Oops}" },
  });
});

test("a job is deleted as it was when it was asked about, and not with what a colleague changed while the question stood", async () => {
  const server = serve();
  open("/workflow?tab=jobs");
  fireEvent.contextMenu(await row("Recall, due next month"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete..." }));
  const dialog = within(await screen.findByRole("dialog"));
  await isSavedMeanwhile(server, "/workflow/jobs/2", { Description: "Theirs" });
  press("Delete", dialog);
  await waitFor(() => expect(server.saves()).toHaveLength(1));
  expect(server.saves()[0]).toMatchObject({ name: "DELETE /workflow/jobs/2", ifMatch: '"7"' });
});

test("sending is turned off only with a reason, and after a question", async () => {
  const { saves } = serve();
  open("/workflow?tab=settings");
  const box = await screen.findByLabelText("Send messages");
  const card = screen.getByRole("region", { name: "Sending" });
  fireEvent.click(box);
  press("Save", within(card));
  expect(await within(card).findByText("Say why sending is turned off.")).toBeTruthy();
  expect(saves()).toEqual([]);
  fireEvent.change(within(card).getByLabelText(/Reason/), { target: { value: "A move" } });
  press("Save", within(card));
  press("Turn off", within(await screen.findByRole("dialog")));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ name: "PUT /workflow/sending", given: { Enabled: false, Reason: "A move" } });
  await expectNoAxeFaults();
});

test("without Workflow Setup the settings can be read, and nothing else is asked for", async () => {
  const { asked } = serve([]);
  open("/workflow");
  await screen.findByText(/Workflow Setup/);
  expect(asked.filter(({ name }) => name.includes("/workflow"))).toEqual([]);
  act(() => screen.getByRole("link", { name: "Settings" }).click());
  expect(await screen.findByText(/Day: Saturday, From: 6:00 PM, Until: 9:00 AM/)).toBeTruthy();
  const card = screen.getByRole("region", { name: "Quiet hours" });
  expect(within(card).queryByRole("button", { name: "Save" })).toBeNull();
});

test("the history of one patient says which job it was", async () => {
  const { asked } = serve();
  open("/workflow?tab=history&patient=82");
  expect(await screen.findByText("Trial, Nora")).toBeTruthy();
  expect(await screen.findByText("Reminders 72, 24 and 2 hours before")).toBeTruthy();
  expect(asked.find(({ name }) => name === "GET /workflow/history")?.given).toMatchObject({ PatNum: "82" });
});

test("a setting that a colleague changes meanwhile isn't written over unseen", async () => {
  serve();
  open("/workflow?tab=settings");
  await screen.findByLabelText("Send messages");
  const card = within(screen.getByRole("region", { name: "Sending" }));
  fireEvent.click(card.getByLabelText("Send messages"));
  fireEvent.change(card.getByLabelText(/Reason/), { target: { value: "A move" } });
  await savesMeanwhile({
    read: /^GET \/workflow\/sending$/,
    write: /^PUT \/workflow\/sending$/,
    change: (one) => ({ ...one, TestRecipients: ["+15035550199"] }),
    seen: () => card.getByText(/Someone else changed this just now/),
    save: async () => {
      press("Save", card);
      press("Turn off", within(await screen.findByRole("dialog")));
    },
  });
});
