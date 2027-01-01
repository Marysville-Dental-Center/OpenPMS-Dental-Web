// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of one contact.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { newer, savesMeanwhile } from "../../../app/colleague";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { open, serve } from "../testing";

giveSizes();
beforeEach(cleanup);

const all = ["CommContacts", "TextMessageView", "TextMessageSend", "PatientEdit", "CommlogEdit"];
const press = (name: string, at: HTMLElement = document.body) =>
  fireEvent.click(within(at).getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const history = () => screen.findByRole("list", { name: "History" });
const line = (text: string | RegExp) => screen.getByText(text).closest("li") as HTMLElement;
const panel = (name: string) => screen.findByRole("complementary", { name });

test("who it is, how far along, and everything that was", async () => {
  serve(all);
  open("/crm?contact=83");
  expect(await screen.findByRole("heading", { level: 1, name: "Nils Sample" })).toBeTruthy();
  expect(screen.getByText("(503) 555-0183 · Also: (503) 555-0139 · In the inbox: Voicemail")).toBeTruthy();
  expect(within(await history()).getAllByRole("listitem")).toHaveLength(7);
  expect(screen.getByText(/I am looking for a dentist/)).toBeTruthy();
  expect(await screen.findByText(/^Fran: Thanks for calling!.*Delivered/)).toBeTruthy();
  expect(within(line("Lena, edited: No answer, try again in the morning.")).getByText("Call out")).toBeTruthy();
  await expectNoAxeFaults();
});

test("a text is sent once, and stands in the history", async () => {
  const { own, refuse, saves } = serve(all);
  open("/crm?contact=83");
  await history();
  await screen.findByRole("button", { name: "Template" });
  press("Template");
  // Without a chart a template with a patient's details can't be filled in.
  expect(screen.getByRole("menuitem", { name: /Next visit/ }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("menuitem", { name: "Good time to call?" }));
  expect((screen.getByLabelText("Text") as HTMLTextAreaElement).value).toBe("When may we call you?");
  own["POST /comm/texts"] = () => refuse(409, "quiet_hours", "Quiet hours");
  press("Send text");
  await screen.findByRole("button", { name: "Send anyway" });
  expect((screen.getByLabelText("Text") as HTMLTextAreaElement).value).toBe("When may we call you?");
  delete own["POST /comm/texts"];
  own["GET /comm/texts/Check"] = () => ({ Allowed: true, NeedsQuietHoursConfirmation: true });
  press("Send anyway");
  expect(await screen.findByText(/^Sent at/)).toBeTruthy();
  expect(saves().map(({ given }) => given)).toEqual([
    { ContactNum: 83, Body: "When may we call you?" },
    { ContactNum: 83, Body: "When may we call you?", AllowQuietHours: true },
  ]);
  expect(await screen.findByText("Fran: When may we call you?")).toBeTruthy();
});

test("after a lost answer other words don't go out without a question, and the same ones do", async () => {
  const { own, saves } = serve(all);
  open("/crm?contact=83");
  await history();
  const text = "When may we call you?";
  own["POST /comm/texts"] = () => {
    throw new TypeError("Failed to fetch");
  };
  type("Text", text);
  press("Send text");
  await screen.findByText(/^No answer came/);
  type("Text", `${text} Tomorrow?`);
  press("Send text");
  const dialog = await screen.findByRole("dialog", { name: "Send this one too?" });
  press("Don't send", dialog);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves()).toHaveLength(1);
  delete own["POST /comm/texts"];
  type("Text", text);
  press("Send text");
  expect(await screen.findByText(/^Sent at/)).toBeTruthy();
  expect(saves()).toHaveLength(2);
});

test("somebody who replied STOP gets no text", async () => {
  const { own } = serve(all);
  own["GET /comm/texts/Check"] = () => ({ Allowed: false, Code: "opted_out" });
  open("/crm?contact=83");
  expect(await screen.findByText(/They replied STOP/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send text" })).toBeNull();
});

test("a note goes to the call that waits for one, and can be changed later", async () => {
  const { saves } = serve(all);
  open("/crm?contact=47");
  await history();
  expect(screen.getByText(/No note yet for the call answered at 8:12 AM/)).toBeTruthy();
  press("Save note");
  expect(screen.getByText("Write the note first.")).toBeTruthy();
  type("Write a note", "Wants a cleaning.");
  press("Save note");
  expect(await screen.findByText("Fran: Wants a cleaning.")).toBeTruthy();
  expect(saves()).toEqual([
    { name: "POST /comm/notes", given: { ContactNum: 47, Body: "Wants a cleaning.", CallNum: 44 } },
  ]);
  await waitFor(() => expect(screen.queryByText(/No note yet for the call/)).toBeNull());
  press("Edit", line("Fran: Wants a cleaning."));
  const field = (await screen.findByLabelText("The note")) as HTMLTextAreaElement;
  expect(field.value).toBe("Wants a cleaning.");
  await expectNoAxeFaults();
  fireEvent.change(field, { target: { value: "Wants a cleaning on a Friday." } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  expect(await screen.findByText("Fran, edited: Wants a cleaning on a Friday.")).toBeTruthy();
});

test("Not going ahead asks why, and the one it is assigned to saves by itself", async () => {
  const { saves } = serve(all);
  open("/crm?contact=83");
  await history();
  press("Status: Lead");
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Not going ahead" }));
  const why = screen.getByLabelText("Why") as HTMLSelectElement;
  const option = [...why.options].find(({ text }) => text.endsWith("Cost"));
  fireEvent.change(why, { target: { value: option?.value } });
  expect(await screen.findByRole("button", { name: "Status: Not going ahead" })).toBeTruthy();
  press("Assigned to: Fran");
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Lena" }));
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()).toEqual([
    { name: "POST /comm/contacts/83/Classify", given: { Stage: "Lost", LostReason: "Cost" } },
    { name: "PUT /comm/contacts/83", given: { AssignedUserNum: 2 } },
  ]);
});

test("details: what is wrong is said, and only what changed is saved", async () => {
  const { saves } = serve(all);
  open("/crm?contact=83");
  await history();
  type("Email", "nils");
  press("Save details");
  expect(screen.getByText(/needs one @ and a domain/)).toBeTruthy();
  expect(saves()).toEqual([]);
  type("Email", "nils@example.com");
  press("Save details");
  expect(await screen.findByText("Saved")).toBeTruthy();
  expect(saves()).toEqual([{ name: "PUT /comm/contacts/83", given: { Email: "nils@example.com" } }]);
});

test("a chart that is there is linked, and a new one only after a question", async () => {
  const { saves } = serve(all);
  open("/crm?contact=83");
  await history();
  press("Add to Open PMS...");
  const beside = await panel("Add to Open PMS");
  expect(await within(beside).findByText("Demo, Ines")).toBeTruthy();
  await expectNoAxeFaults();
  press("Create a new chart", beside);
  press("Cancel", await screen.findByRole("dialog"));
  expect(saves()).toEqual([]);
  press("Link to this chart", beside);
  await waitFor(() => expect(location.pathname).toMatch(/^\/patients\/912/));
  expect(saves()).toEqual([{ name: "POST /comm/contacts/83/LinkPatient", given: { PatNum: 912, SetGuarantor: true } }]);
});

test("another contact goes into this one", async () => {
  const { saves } = serve(all);
  open("/crm?contact=83");
  await history();
  press("Merge...");
  const beside = await panel("Merge a contact into this one");
  fireEvent.change(within(beside).getByLabelText("Name or number"), { target: { value: "olga" } });
  press("Search", beside);
  fireEvent.click(await within(beside).findByRole("button", { name: "Merge" }));
  press("Merge", await screen.findByRole("dialog"));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toEqual({ name: "POST /comm/contacts/83/Merge", given: { FromContactNum: 64 } });
  expect(await screen.findByText(/Also: \(503\) 555-0139, \(503\) 555-0164/)).toBeTruthy();
});

test("those who hid their number have no details, no text and no chart", async () => {
  serve(all);
  open("/crm?contact=90");
  await history();
  expect(screen.getByRole("heading", { level: 1, name: "(no caller ID)" })).toBeTruthy();
  expect(screen.queryByText("Send a text")).toBeNull();
  expect(screen.queryByRole("button", { name: "Add to Open PMS..." })).toBeNull();
  press("Status: New");
  expect(screen.getAllByRole("menuitemradio").map(({ textContent }) => textContent)).toEqual([
    "New",
    "Spam",
    "Business",
  ]);
  await expectNoAxeFaults();
});

test("without the permission for texts their words stay hidden", async () => {
  const { asked } = serve(["CommContacts"]);
  open("/crm?contact=83");
  await history();
  expect(screen.getByText(/Texts are hidden/)).toBeTruthy();
  expect(screen.queryByText("Send a text")).toBeNull();
  expect(asked.filter(({ name }) => name.startsWith("GET /comm/texts"))).toEqual([]);
});

test("a voicemail and a recording are played, and what isn't there says so", async () => {
  const { asked, own, refuse } = serve([...all, "CallRecordingListen"]);
  const made = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:sound");
  const gone = vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
  open("/crm?contact=83");
  await history();
  press("Play", line(/I am looking for a dentist/));
  const player = await screen.findByRole("region", { name: "Playing" });
  expect(player.querySelector("audio")?.getAttribute("src")).toBe("blob:sound");
  expect(asked.at(-1)?.name).toBe("GET /comm/voicemails/51/audio");
  await expectNoAxeFaults();
  press("Stop", player);
  expect(gone).toHaveBeenCalledWith("blob:sound");
  press("Play", line("Call in"));
  expect(await screen.findByText("This call has no recording.")).toBeTruthy();
  own["GET /comm/voicemails/51/audio"] = () => refuse(404, "not_found", "Gone");
  press("Play", line(/I am looking for a dentist/));
  expect(await screen.findByText("The phone system no longer has this recording.")).toBeTruthy();
  expect(made).toHaveBeenCalledTimes(1);
});

test("listening to calls wants a permission of its own", async () => {
  serve(all);
  open("/crm?contact=47");
  await history();
  const button = within(line(/Call in, answered by Lena/)).getByRole("button", { name: "Play" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
});

test("details: what a colleague enters meanwhile isn't written over unseen", async () => {
  serve(all);
  open("/crm?contact=83");
  await history();
  type("Email", "mine@example.com");
  await savesMeanwhile({
    read: /^GET \/comm\/contacts\/83$/,
    write: /^PUT \/comm\/contacts\/83$/,
    change: (one) => ({ ...one, Email: "theirs@example.com", ETag: newer }),
    seen: () => screen.getByText(/Stored now: theirs@example.com/),
    save: () => press("Save details"),
  });
  expect(await screen.findByText("Saved")).toBeTruthy();
});

test("a date of birth isn't emptied because another one was mistyped", async () => {
  const { saves } = serve(all);
  open("/crm?contact=83");
  await history();
  type("First name", "Nilsson");
  type("Date of birth", "13/45/1990");
  press("Save details");
  await screen.findByText(/^Please fix data entry errors first\. Date of birth: /);
  expect(saves()).toEqual([]);
});

/** The browser's drawing, which the test's has not: each try is smaller than the one before. */
function drawing(sizes: number[]) {
  const made: { width: number; quality: number | undefined }[] = [];
  vi.stubGlobal("createImageBitmap", async () => ({ width: 3200, height: 1600, close: () => {} }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:picture");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: () => {},
    drawImage: () => {},
  } as unknown as null);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    done,
    _,
    quality,
  ) {
    made.push({ width: this.width, quality });
    done(new Blob([new Uint8Array(sizes.shift() ?? 10)], { type: "image/jpeg" }));
  });
  return made;
}
const choosePicture = (name: string, type: string) =>
  fireEvent.change(screen.getByLabelText("Picture for the text"), {
    target: { files: [new File(["a made-up picture"], name, { type })] },
  });

test("a picture goes with the text, small enough for the line, and after a lost answer as the very same", async () => {
  const made = drawing([2_000_000, 1_500_000, 900_000]);
  const { own, saves } = serve(all);
  open("/crm?contact=83");
  await history();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Picture..." }).getAttribute("aria-disabled")).toBeNull(),
  );
  choosePicture("plan.pdf", "application/pdf");
  await screen.findByText("This file can't be used as a picture: choose a JPEG, PNG, GIF or BMP.");
  choosePicture("parking.png", "image/png");
  await screen.findByRole("img", { name: "What goes with the text" });
  expect(made).toEqual([0.9, 0.8, 0.7].map((quality) => ({ width: 1600, quality })));
  // A picture needs its words.
  screen.getByText("Goes as a picture message (MMS); write the words too.");
  type("Text", "Where to park.");
  await expectNoAxeFaults();
  own["POST /comm/texts"] = () => {
    throw new TypeError("Failed to fetch");
  };
  press("Send text");
  await screen.findByText(/^No answer came/);
  delete own["POST /comm/texts"];
  press("Send text");
  expect(await screen.findByText(/^Sent at/)).toBeTruthy();
  const [first, second] = saves().map(({ given }) => given);
  expect(first).toMatchObject({ ContactNum: 83, Body: "Where to park." });
  expect(first?.file).toHaveProperty("size", 900_000);
  expect(second).toEqual(first);
  expect(screen.queryByRole("img", { name: "What goes with the text" })).toBeNull();
});

test("a received picture is saved in a category of the chart's images, once in each", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:picture");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
  const { own, asked } = serve([...all, "ImageCreate"]);
  own["GET /comm/texts/73/media/0"] = () =>
    new Response("a made-up picture", { headers: { "Content-Type": "image/png" } });
  own["POST /documents/Files"] = ({ PatNum, FileKey, Sha256 }) => ({ PatNum, FileKey, Sha256, FileName: "one.png" });
  own["POST /documents"] = (given) => ({ ...given, DocNum: 71 });
  const contact = {
    ContactNum: 83,
    PatNum: 912,
    Stage: "ExistingPatient",
    DisplayName: "Nils Sample",
    Phone: "+15035550183",
  };
  own["GET /comm/contacts/83"] = () => contact;
  open("/crm?contact=83");
  press("Picture", await waitFor(() => line(/Here is my insurance card/)));
  const beside = await panel("Picture");
  const save = await within(beside).findByRole("button", { name: "Save to the chart's images" });
  const categories = within(beside).getByLabelText("Category for picture 1") as HTMLSelectElement;
  expect([...categories.options].map(({ text }) => text)).toEqual(["Photos", "Letters"]);
  await expectNoAxeFaults();
  fireEvent.click(save);
  await within(beside).findByText("Saved in Photos");
  expect(save.getAttribute("aria-disabled")).toBe("true");
  const [file, record] = ["POST /documents/Files", "POST /documents"].map(
    (name) => asked.find((one) => one.name === name)?.given,
  );
  expect(file).toMatchObject({ Extension: ".png", Sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
  expect(record).toMatchObject({ DocCategory: 601, FileName: "one.png", ImgType: "Photo", Sha256: file?.Sha256 });
});
