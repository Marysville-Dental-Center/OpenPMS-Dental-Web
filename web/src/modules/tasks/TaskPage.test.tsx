// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of one task against the made-up tasks: saving, notes, a colleague's change, a read-only one, history.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { renew } from "../../app/colleague";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();

const ready = () => screen.findByRole("button", { name: "Save" });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("only what was changed is saved", async () => {
  const { last } = openAt("/tasks/502");
  await ready();
  await expectNoAxeFaults();
  expect(screen.getByText("Reply goes to R. Muster")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Priority"), { target: { value: "0" } });
  press("Save");
  await screen.findByText("The task is saved.");
  expect(last("PUT /api/v1/tasks/{}")?.body).toEqual({ PriorityDefNum: 7811, MarkRead: true });
});

test("a note is saved at once, and the task's save ends the entry in the history", async () => {
  const { last } = openAt("/tasks/502");
  await ready();
  press("Add");
  expect(screen.getByText("Please enter a note.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Write a note"), { target: { value: "It came by mail." } });
  press("Add");
  await screen.findByText("It came by mail.");
  expect(last("POST /api/v1/tasknotes")?.body).toEqual({ TaskNum: 502, Note: "It came by mail.", KeepDone: true });
  press("Save");
  await screen.findByText("The task is saved.");
  expect(last("PUT /api/v1/tasks/{}")?.body).toEqual({ NotesChanged: true, MarkRead: true });
});

test("changing and deleting a note", async () => {
  const { last } = openAt("/tasks/502");
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "Change the note of R. Muster" }));
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "She is here." } });
  press("Save note");
  // In the list, and not in the field that is still open.
  await screen.findByText("She is here.", { selector: "p" });
  expect(last("PUT /api/v1/tasknotes/{}")).toMatchObject({
    body: { Note: "She is here.", KeepDone: true },
    ifMatch: '"1"',
  });
  fireEvent.click(screen.getByRole("button", { name: "Change the note of R. Muster" }));
  press("Delete");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByText("She is here.")).toBeNull());
});

test("a colleague changes it meanwhile", async () => {
  const { byOthers, asked } = openAt("/tasks/502");
  await ready();
  const text = screen.getByLabelText(/^Description/);
  fireEvent.change(text, { target: { value: "Mine" } });
  act(() => void byOthers(5, 502, { Descript: "Theirs" }));
  // A note of one's own reads the task again, and shows it.
  fireEvent.change(screen.getByLabelText("Write a note"), { target: { value: "x" } });
  const before = asked.length;
  press("Save");
  await waitFor(() => expect(asked.length).toBeGreaterThan(before));
  await screen.findByText(/changed this just now/);
  expect((text as HTMLTextAreaElement).value).toBe("Mine");
});

test("a read-only task of somebody else", async () => {
  openAt("/tasks/507");
  await ready();
  expect(screen.getByLabelText(/^Description/).hasAttribute("readonly")).toBe(true);
  expect(screen.getByLabelText("Priority").hasAttribute("disabled")).toBe(true);
  // It is in one's own inbox: one may say that it is done and send it on.
  expect(screen.getByLabelText("Done (affects all users)").hasAttribute("disabled")).toBe(false);
  await expectNoAxeFaults();
});

test("a reminder, an attachment, the history", async () => {
  const { last } = openAt("/tasks/511");
  await ready();
  fireEvent.click(screen.getByLabelText("Monday"));
  press("Save");
  await screen.findByText(/at least one day option/);
  fireEvent.click(screen.getByLabelText("Friday"));
  fireEvent.change(screen.getByLabelText("Every"), { target: { value: "2" } });
  press("Save");
  await screen.findByText("The task is saved.");
  expect(last("PUT /api/v1/tasks/{}")?.body).toMatchObject({
    ReminderType: ["Weekly", "Friday"],
    ReminderFrequency: 2,
  });
  press("History");
  await screen.findByRole("heading", { name: "Task History" });
});

test("a task that is gone", async () => {
  openAt("/tasks/999");
  await screen.findByText("The task has been deleted.");
});

test("From User changes with the sign-in of the other user, and the save is one's own", async () => {
  const { asked } = openAt("/tasks/502");
  await ready();
  press("Change From User");
  fireEvent.click(await screen.findByRole("button", { name: "K. Pattern" }));
  await waitFor(() => expect(screen.getByLabelText("From User")).toHaveProperty("value", "K. Pattern"));
  // That sign-in has done its work, and nothing is saved yet.
  await waitFor(() => expect(asked.some(({ name }) => name === "DELETE /app/signers/k1")).toBe(true));
  const saves = () =>
    asked.flatMap(({ name, body }) => (name === "PUT /api/v1/tasks/{}" && body?.UserNum ? [body] : []));
  expect(saves()).toEqual([]);
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("The task is saved.");
  expect(saves()).toEqual([{ UserNum: 6, MarkRead: true }]);
});

test("deleting asks first", async () => {
  const { last } = openAt("/tasks/505");
  await ready();
  press("More for this task");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await screen.findByText("The task is deleted.");
  expect(last("DELETE /api/v1/tasks/{}")?.ifMatch).toMatch(/^"/);
  await waitFor(() => expect(window.location.pathname).toBe("/tasks"));
});

test("a note that a colleague changes while one has it open isn't written over", async () => {
  const { asked } = openAt("/tasks/502");
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "Change the note of R. Muster" }));
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Mine" } });
  const saves = () => asked.filter(({ name }) => name.startsWith("PUT /api/v1/tasknotes/"));
  const numbers = asked.length;
  await fetch("/api/v1/tasknotes/602", {
    method: "PUT",
    headers: new Headers({ "If-Match": '"1"' }),
    body: JSON.stringify({ Note: "Theirs" }),
  });
  await renew();
  await waitFor(() => expect(asked.length).toBeGreaterThan(numbers + 1));
  press("Save note");
  await screen.findByText(/Someone else has changed this note just now/);
  // Only the colleague's.
  expect(saves()).toHaveLength(1);
  expect(screen.getByLabelText("Note")).toHaveProperty("value", "Mine");
});
