// SPDX-License-Identifier: AGPL-3.0-or-later
// A document of the patient as an attachment of a task. What Imaging shows within it has tests there; here it only says what was chosen.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();
const { given } = vi.hoisted(() => ({ given: [] as Record<string, unknown>[] }));
vi.mock("../../app/Inside", () => ({
  Inside: (props: Record<string, unknown>) => {
    given.push(props);
    if (props.id === "image-picker") {
      const row = { DocNum: 8101, Description: "Consent", DateCreated: "2027-01-11T10:00:00-08:00" };
      const pick = props.onPick as (picked: object, row: object) => void;
      return (
        <button type="button" onClick={() => pick({ DocNum: 8101 }, row)}>
          Take the consent
        </button>
      );
    }
    if (props.id !== "image-file-in") return <p>{`Shown: ${props.DocNum}`}</p>;
    const there = props.onThere as (there: object) => void;
    return (
      <button type="button" onClick={() => there({ DocNum: 8102, name: "Letter.pdf" })}>
        Import
      </button>
    );
  },
}));
beforeEach(() => given.splice(0));

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const ready = () => screen.findByRole("heading", { name: "Attachments" });
const nameField = () =>
  within(screen.getByRole("region", { name: "Edit Task Attachment" })).getByLabelText(
    /^Description/,
  ) as HTMLInputElement;

test("one of the patient's images is chosen, gives its name, and is saved with the task", async () => {
  const { last } = openAt("/tasks/502");
  await ready();
  press("Add an attachment");
  press("Choose a document");
  const panel = await screen.findByRole("complementary", { name: "Images of the patient" });
  const picker = given.find(({ id }) => id === "image-picker");
  expect(picker).toMatchObject({ PatNum: 912, chosenFor: { For: "Task", TaskNum: 502 } });
  const whyNot = picker?.whyNot as (row: object) => string | undefined;
  expect(whyNot({ MountNum: 5 })).toMatch(/mount/);
  expect(whyNot({ DocNum: 5 })).toBeUndefined();
  fireEvent.click(within(panel).getByRole("button", { name: "Take the consent" }));
  await screen.findByText("Document of 01/11/2027");
  expect(nameField().value).toBe("Consent");
  await expectNoAxeFaults();
  press("View");
  await screen.findByText("Shown: 8101");
  // A name alone is enough: the document stands for the text.
  press("Save attachment");
  await waitFor(() =>
    expect(last("POST /api/v1/taskattachments")?.body).toEqual({
      TaskNum: 502,
      Description: "Consent",
      TextValue: "",
      DocNum: 8101,
    }),
  );
});

test("a file from this computer goes to the practice's category for it, and needs a name", async () => {
  const { last } = openAt("/tasks/502");
  await ready();
  press("Change What the carrier wrote");
  press("Import");
  await screen.findByText("Imported: Letter.pdf");
  expect(given.find(({ id }) => id === "image-file-in")).toMatchObject({
    PatNum: 912,
    category: 7801,
    origin: "TaskAttachment",
    TaskNum: 502,
  });
  fireEvent.change(nameField(), { target: { value: "" } });
  press("Save attachment");
  await screen.findByText("Description field cannot be empty.");
  expect(last("PUT /api/v1/taskattachments/{}")).toBeUndefined();
  fireEvent.change(nameField(), { target: { value: "The carrier's letter" } });
  press("Save attachment");
  await waitFor(() =>
    expect(last("PUT /api/v1/taskattachments/{}")?.body).toMatchObject({
      Description: "The carrier's letter",
      DocNum: 8102,
    }),
  );
});
