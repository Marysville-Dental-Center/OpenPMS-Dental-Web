// SPDX-License-Identifier: AGPL-3.0-or-later
// The page with its lists, one task beside it, a new one, the menus and the search, against the made-up tasks.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();

const rows = async (name: string) => within(await screen.findByRole("list", { name })).getAllByRole("listitem");
const row = async (words: RegExp) => {
  const found = (await rows("Inbox of Fran Dummy")).find((one) => words.test(one.textContent ?? ""));
  if (!found) throw new Error(`No row with ${words}`);
  return found;
};
const panel = () => within(screen.getByRole("complementary"));

test("it opens with one's inbox, what is new first", async () => {
  const { last } = openAt("/tasks");
  const all = await rows("Inbox of Fran Dummy");
  expect(all).toHaveLength(7);
  expect(all[0]?.textContent).toMatch(/Call the laboratory about the crown, new.*Specimen, Gina.*The lab says.*Urgent/);
  // The short words stand for the task. What is due tomorrow isn't there yet.
  expect(all[1]?.textContent).toMatch(/Ask about the new insurance card/);
  expect(last("GET /api/v1/tasks/View")?.query).toMatchObject({
    Tab: "User",
    TaskListNum: "101",
    TopTaskListNum: "101",
  });
  const lists = within(screen.getByRole("navigation", { name: "Task lists" }));
  expect(lists.getAllByRole("link", { name: /Inbox of Fran Dummy/ })[0]?.getAttribute("aria-current")).toBe("page");
  await expectNoAxeFaults();
});

test("arrow keys, and a list below a list", async () => {
  openAt("/tasks?show=main&list=110");
  const all = await rows("Front desk");
  expect(all.map((one) => one.textContent)).toEqual([
    expect.stringMatching(/^Morning round/),
    expect.stringMatching(/^Call back/),
    expect.stringMatching(/New patient form/),
  ]);
  const [first, second] = screen.getAllByRole("button", { name: /^(Morning round|Call back)$/ });
  first?.focus();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "ArrowDown" });
  expect(document.activeElement).toBe(second);
  fireEvent.click(first ?? document.body);
  await screen.findByRole("list", { name: "Morning round" });
  expect(window.location.search).toBe("?show=main&list=111&top=110");
  fireEvent.click(screen.getByRole("button", { name: "Front desk" }));
  await screen.findByRole("list", { name: "Front desk" });
});

test("done with one tick, and back", async () => {
  const { last, taskOf } = openAt("/tasks");
  fireEvent.click(within(await row(/Order gloves/)).getByRole("checkbox"));
  await screen.findByText("Done. It is done for all users.");
  expect(last("PUT /api/v1/tasks/{}")).toMatchObject({ body: { TaskStatus: "Done" }, ifMatch: expect.any(String) });
  await waitFor(async () => expect(await rows("Inbox of Fran Dummy")).toHaveLength(6));
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(async () => expect(await rows("Inbox of Fran Dummy")).toHaveLength(7));
  expect(taskOf(505).TaskStatus).toBe("Viewed");
});

test("a task beside the page: reading, a note, an answer", async () => {
  const { last, taskOf } = openAt("/tasks");
  fireEvent.click(within(await row(/insurance card/)).getByRole("button", { name: /^Ask about/ }));
  await screen.findByRole("heading", { name: "Ask about the new insurance card" });
  expect(panel().getByText(/carrier changes on February 1/)).toBeTruthy();
  expect(panel().getByText("She has arrived.")).toBeTruthy();
  await expectNoAxeFaults();
  // Opening it isn't reading it. Save takes the mark away.
  fireEvent.click(panel().getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("POST /api/v1/tasks/{}/MarkRead")).toBeDefined());
  await waitFor(() => expect(document.querySelector("[data-panel]")).toBeNull());
  fireEvent.click(within(await row(/insurance card/)).getByRole("button", { name: /^Ask about/ }));
  await screen.findByRole("heading", { name: "Ask about the new insurance card" });
  // An answer needs words.
  fireEvent.click(panel().getByRole("button", { name: "Reply" }));
  expect(panel().getByText("Write what you answer R. Muster.")).toBeTruthy();
  fireEvent.change(panel().getByLabelText("Add a note"), { target: { value: "I have the card." } });
  fireEvent.click(panel().getByRole("button", { name: "Reply" }));
  await screen.findByText("Sent.");
  expect(last("POST /api/v1/tasknotes")?.body).toEqual({ TaskNum: 502, Note: "I have the card." });
  expect(last("PUT /api/v1/tasks/{}")?.body).toEqual({
    TaskListNum: 103,
    Notify: true,
    NotesChanged: true,
    MarkRead: true,
  });
  expect(taskOf(502).TaskListNum).toBe(103);
  await waitFor(async () => expect(await rows("Inbox of Fran Dummy")).toHaveLength(6));
});

test("sending it on", async () => {
  const { taskOf } = openAt("/tasks");
  fireEvent.click(within(await row(/Order gloves/)).getByRole("button", { name: /^Order/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Send to" }));
  const field = await screen.findByRole("textbox", { name: "Send to" });
  await panel().findByRole("grid", { name: "Task lists" });
  expect(panel().getByText("My Inbox: Inbox of Fran Dummy")).toBeTruthy();
  fireEvent.change(field, { target: { value: "example" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await screen.findByText("Sent.");
  expect(taskOf(505).TaskListNum).toBe(102);
});

test("the menu of a row says why something can't be done", async () => {
  openAt("/tasks", { has: [] });
  fireEvent.contextMenu(await row(/payment plan/));
  const menu = within(await screen.findByRole("menu"));
  expect(menu.getByRole("menuitem", { name: /^Cut/ }).textContent).toMatch(/read only/);
  expect(menu.getByRole("menuitem", { name: /^Paste/ }).textContent).toMatch(/Nothing is copied/);
  fireEvent.keyDown(menu.getAllByRole("menuitem")[0] ?? document.body, { key: "Escape" });
  fireEvent.contextMenu(await row(/gloves/));
  const other = within(await screen.findByRole("menu"));
  expect(other.getByRole("menuitem", { name: /^Delete/ }).textContent).toMatch(/Task Delete/);
  await expectNoAxeFaults();
});

test("cut here, paste there", async () => {
  const { last, taskOf } = openAt("/tasks");
  fireEvent.contextMenu(await row(/gloves/));
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Cut/ }));
  const [mine] = screen.getAllByRole("link", { name: /^Insurance/ });
  fireEvent.click(mine ?? document.body);
  await screen.findByRole("list", { name: "Insurance" });
  fireEvent.click(screen.getByRole("button", { name: "More for tasks" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Paste" }));
  await screen.findByRole("button", { name: /^Order gloves/ });
  expect(last("PUT /api/v1/tasks/{}")?.body).toEqual({
    TaskListNum: 120,
    DateTask: null,
    DateType: "None",
    IsRepeating: false,
    Reason: "Cut",
  });
  expect(taskOf(505).TaskListNum).toBe(120);
});

test("a new task for the open list, about a patient", async () => {
  const { last } = openAt("/tasks?list=110");
  await screen.findByRole("list", { name: "Front desk" });
  fireEvent.click(screen.getByRole("button", { name: "Add Task" }));
  await screen.findByRole("heading", { name: "New Task" });
  fireEvent.click(panel().getByRole("button", { name: "Save" }));
  await panel().findByText("Please enter a description.");
  fireEvent.change(panel().getByLabelText(/^Description/), { target: { value: "Call her" } });
  fireEvent.click(panel().getByRole("button", { name: "A patient" }));
  fireEvent.change(panel().getByLabelText("Patient"), { target: { value: "Model" } });
  fireEvent.click(await panel().findByRole("button", { name: /Model, Carla/ }));
  await expectNoAxeFaults();
  fireEvent.click(panel().getByRole("button", { name: "Save" }));
  await screen.findByText("The task is there.");
  expect(last("POST /api/v1/tasks")?.body).toMatchObject({
    TaskListNum: 110,
    Descript: "Call her",
    ObjectType: "Patient",
    KeyNum: 440,
    PriorityDefNum: 7813,
    TaskStatus: "New",
  });
  await screen.findByRole("button", { name: /^Call her/ });
});

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const compose = async (answer: string) => {
  fireEvent.click(await screen.findByLabelText("Select Auto Note"));
  fireEvent.click(await screen.findByRole("option", { name: "Call back" }));
  fireEvent.click(await screen.findByRole("radio", { name: answer }));
  press("Insert");
};

test("an auto note goes into a new task, and what was chosen and typed stays", async () => {
  const { last } = openAt("/tasks?list=110");
  await screen.findByRole("list", { name: "Front desk" });
  press("Add Task");
  const text = await screen.findByLabelText(/^Description/);
  fireEvent.change(text, { target: { value: "Ann Sample. " } });
  press("Auto Note, Description");
  await compose("nobody there");
  expect(await screen.findByLabelText(/^Description/)).toHaveProperty("value", "Ann Sample. Called, nobody there.");
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/tasks")?.body).toMatchObject({ Descript: "Ann Sample. Called, nobody there." }),
  );
});

test("a note that is being changed comes back from the composer as it was typed, and a prompt that is open can be answered", async () => {
  const { last } = openAt("/tasks");
  fireEvent.click(within(await row(/insurance card/)).getByRole("button", { name: /^Ask about/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Change the note of R. Muster" }));
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: 'Was [Prompt:"Reached"]' } });
  press("Edit Auto Note, Note");
  fireEvent.click(await screen.findByRole("radio", { name: "spoke with them" }));
  press("Save");
  expect(await screen.findByLabelText("Note")).toHaveProperty("value", "Was spoke with them");
  press("Save note");
  await waitFor(() => expect(last("PUT /api/v1/tasknotes/{}")?.body).toMatchObject({ Note: "Was spoke with them" }));
});

test("options are kept for the person, the filter for the list", async () => {
  const { last } = openAt("/tasks");
  await rows("Inbox of Fran Dummy");
  fireEvent.click(screen.getByRole("button", { name: "More for tasks" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Options/ }));
  await screen.findByRole("heading", { name: "Task Options" });
  fireEvent.click(panel().getByLabelText("Show Finished Tasks"));
  await waitFor(() =>
    expect(panel().getByLabelText("Default tasks to collapsed state").hasAttribute("disabled")).toBe(false),
  );
  fireEvent.click(panel().getByLabelText("Default tasks to collapsed state"));
  await expectNoAxeFaults();
  fireEvent.click(panel().getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("GET /api/v1/tasks/View")?.query.FinishedSince).toBeDefined());
  expect(last("POST /api/v1/userodprefs/Set")?.body).toEqual({
    Items: [{ FkeyType: "TaskCollapse", ValueString: "1" }],
  });
});

test("the search marks what it found", async () => {
  const { last } = openAt("/tasks?show=search");
  await screen.findByText("11 found");
  fireEvent.change(screen.getByLabelText("Including"), { target: { value: "driver" } });
  await screen.findByText("1 found");
  expect(last("POST /api/v1/tasks/Search")?.body).toMatchObject({ Including: "driver", IncludeNotes: true });
  expect(document.querySelector("mark")?.textContent).toBe("driver");
  await expectNoAxeFaults();
});

test("the number in the header, and a task that comes up over another page", async () => {
  const { hear, last, taskOf, routes } = openAt("/patients/912/chart");
  // Four new ones of the lists that one follows; the reminder for tomorrow isn't counted.
  await waitFor(() => expect(screen.getByRole("link", { name: /^Tasks\s*4/ })).toBeTruthy());
  expect(screen.queryByRole("region", { name: /^New task/ })).toBeNull();
  const filed = routes["POST /api/v1/tasks"]?.(2, { TaskListNum: 101, Descript: "Ring her", PriorityDefNum: 7811 });
  const { TaskNum } = filed as { TaskNum: number };
  act(() => hear("change", { EventNum: 9, Type: "task.popup", Resource: "tasks", Key: TaskNum }));
  const card = await screen.findByRole("region", { name: "New task from Dr. Example" });
  expect(card.textContent).toMatch(/Inbox of Fran Dummy · Urgent.*Ring her/);
  expect(last("GET /api/v1/tasks/Mine")?.query).toEqual({ TaskNums: String(TaskNum) });
  await expectNoAxeFaults();
  fireEvent.click(within(card).getByRole("button", { name: "Done" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: /^New task/ })).toBeNull());
  expect(taskOf(TaskNum).TaskStatus).toBe("Done");
});

test("in the older lists of a day the repeating tasks of that day are copied once, and a day is asked for by its date", async () => {
  const { asked } = openAt("/tasks?show=day&date=2027-01-14", { prefs: { TasksUseRepeating: "1" } });
  const copies = () => asked.filter(({ name }) => name === "POST /api/v1/tasks/RefreshDated").map(({ body }) => body);
  await waitFor(() => expect(copies()).toEqual([{ Date: "2027-01-14", DateType: "Day" }]));
});
