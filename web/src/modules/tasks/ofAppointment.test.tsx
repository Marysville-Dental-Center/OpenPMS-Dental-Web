// SPDX-License-Identifier: AGPL-3.0-or-later
// The button Task of an appointment: a new task, the one that is open, or a list to choose from.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useOpenPanel } from "../../app/panels";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { stepFor } from "./ofAppointment";
import { openAt } from "./testing";

giveSizes();

// What stands over every page stands for the page of another module, which opens the panel.
vi.mock("./over/task-popups", () => ({
  default: function Other() {
    const openPanel = useOpenPanel();
    return (
      <button type="button" onClick={() => void openPanel("task", { PatNum: 912, AptNum: 7001 })}>
        Task of the appointment
      </button>
    );
  },
}));

const row = (TaskNum: number, TaskStatus: "New" | "Viewed" | "Done") => ({ Task: { TaskNum, TaskStatus } });

test("one open task at most, where the practice wants it so", () => {
  expect(stepFor([], false)).toEqual({ kind: "new" });
  expect(stepFor([row(1, "Done")], false)).toEqual({ kind: "new" });
  expect(stepFor([row(1, "Done"), row(2, "Viewed")], false)).toEqual({ kind: "open", number: 2 });
  expect(stepFor([row(1, "New"), row(2, "Viewed")], false)).toEqual({ kind: "list" });
  expect(stepFor([row(1, "New")], true)).toEqual({ kind: "new" });
});

const task = (made: ReturnType<typeof openAt>, more: object) =>
  made.routes["POST /api/v1/tasks"]?.(1, {
    Descript: "Call the laboratory",
    ObjectType: "Appointment",
    KeyNum: 7001,
    TaskListNum: null,
    ...more,
  });
const press = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const panel = () => within(screen.getByRole("complementary"));

test("a new one is about the appointment", async () => {
  const { last } = openAt("/tasks");
  await press("Task of the appointment");
  await screen.findByRole("heading", { name: "New Task" });
  expect(panel().getByText("This appointment")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.change(panel().getByLabelText(/^Description/), { target: { value: "Is the crown there?" } });
  await press("Send to");
  await screen.findByRole("grid", { name: "Task lists" });
  await press("Send");
  await waitFor(() =>
    expect(last("POST /api/v1/tasks")?.body).toMatchObject({ ObjectType: "Appointment", KeyNum: 7001 }),
  );
});

test("the one that is open opens, and of several one chooses", async () => {
  const made = openAt("/tasks");
  task(made, {});
  await press("Task of the appointment");
  await waitFor(() => expect(panel().getAllByText("Call the laboratory").length).toBeGreaterThan(0));
  const again = openAt("/tasks");
  task(again, {});
  task(again, { Descript: "Ask about the color" });
  await press("Task of the appointment");
  await screen.findByRole("heading", { name: "Tasks of the appointment" });
  await screen.findByRole("button", { name: "Ask about the color" });
  await expectNoAxeFaults();
  fireEvent.click(panel().getByRole("button", { name: "Call the laboratory" }));
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Tasks of the appointment" })).toBeNull());
});
