// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { bodyOf, copyOf, draftOf, type FieldRow, faultOf, segmentFault, sendingFault, type Whole } from "./hl7/rules";
import { openAt } from "./testing";

const features = [
  ["/hl7msgs", "Hl7Interface"],
  ["/hl7msgs", "Hl7MedLab"],
] as const;
const both = { ordinary: true, lab: true };
const list = (name: string) => screen.findByRole("table", { name });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const choose = async (row: string, entry: string) => {
  fireEvent.click(await button(`What can be done with ${row}`));
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
const openAlertText = async () =>
  (await screen.findByRole("alertdialog").catch(() => screen.findByRole("dialog"))).textContent;

const whole = (more: Partial<Whole> = {}): Whole => ({
  HL7DefNum: 5,
  Description: "Clinic",
  InternalType: "HL7v2_6",
  IsEnabled: true,
  ModeTx: "File",
  IncomingFolder: "\\\\files.example.com\\in",
  OutgoingFolder: "\\\\files.example.com\\out",
  ...more,
});
const faultWith = (more: Partial<Whole>, typed = {}) => {
  const one = whole(more);
  return faultOf({ ...draftOf(one), ...typed }, one);
};

test("one that is on says where its messages go", () => {
  expect(faultWith({})).toBeNull();
  expect(faultWith({ OutgoingFolder: " " })).toContain("outbound folder");
  expect(faultWith({ IsEnabled: false, OutgoingFolder: "" })).toBeNull();
  const tcp = { ModeTx: "TcpIp", IncomingPort: "5845", OutgoingIpPort: "192.0.2.7:5846" } as const;
  expect(faultWith(tcp)).toBeNull();
  expect(faultWith({ ...tcp, IncomingPort: "70000" })).toContain("inbound port");
  for (const OutgoingIpPort of ["192.0.2.7", "files.example.com:22", "192.0.2.300:5", "1.2.3.4:5:6"])
    expect(faultWith({ ...tcp, OutgoingIpPort })).toContain("Outbound needs");
  expect(faultWith(tcp, { addresses: "192.0.2.7\n2001:db8::7" })).toBeNull();
  expect(faultWith(tcp, { addresses: "192.0.2.0/24" })).toContain("“192.0.2.0/24” is no IP address");
  const sftp = { ModeTx: "Sftp", SftpInSocket: "files.example.com:22", SftpUsername: "lab" } as const;
  expect(faultWith(sftp)).toContain("password");
  expect(faultWith(sftp, { password: "x" })).toBeNull();
  expect(faultWith({ ...sftp, SftpPasswordIsSet: true })).toBeNull();
  expect(faultWith({ ...sftp, SftpPasswordIsSet: true }, { SftpInSocket: "other.example.com" })).toContain(
    "typed again",
  );
  expect(faultWith({ FieldSeparator: "||" })).toBe("The field separator must be a single character.");
  const Messages = [{ MessageType: "SIU", InOrOut: "Incoming" } as const];
  expect(faultWith({ ShowAppts: true, Messages })).toContain("Appointments module should be hidden");
  expect(
    faultWith({ ShowAppts: true, Messages, InternalType: "MedLabv2_3", ...sftp, SftpPasswordIsSet: true }),
  ).toBeNull();
});

test("what the chosen way doesn't use is emptied, and a password is sent only when it was typed", () => {
  const one = whole({
    ModeTx: "Sftp",
    SftpInSocket: "files.example.com:22",
    SftpUsername: "lab",
    SftpPasswordIsSet: true,
  });
  const stays = bodyOf(draftOf(one), one, both);
  expect(stays).toMatchObject({ IncomingFolder: one.IncomingFolder, OutgoingFolder: "", SftpUsername: "lab" });
  expect(stays).not.toHaveProperty("SftpPassword");
  expect(stays).not.toHaveProperty("SftpPasswordIsSet");
  const folders = bodyOf({ ...draftOf(one), ModeTx: "File" }, one, both);
  expect(folders).toMatchObject({ SftpInSocket: "", SftpUsername: "", SftpPassword: "", AllowedAddresses: [] });
  // A server without them doesn't know these addresses.
  expect(bodyOf(draftOf(one), one, { ordinary: false, lab: true })).not.toHaveProperty("AllowedAddresses");
});

test("a copy has the same messages with numbers of its own, and is off", () => {
  const Fields = [{ HL7DefFieldNum: 3, OrdinalPos: 8, FieldName: "messageType", DataType: "MSG" } as const];
  const Segments = [{ HL7DefSegmentNum: 2, SegmentName: "MSH", Fields } as const].map((one) => ({ ...one, Fields }));
  const made = copyOf(
    whole({ IsInternal: true, Messages: [{ HL7DefMessageNum: 1, MessageType: "ADT", Segments }] }),
    both,
  );
  expect(made).toMatchObject({ HL7DefNum: null, IsInternal: false, IsEnabled: false, InternalType: "HL7v2_6" });
  const [message] = made.Messages;
  expect([message?.HL7DefMessageNum, message?.Segments[0]?.HL7DefSegmentNum]).toEqual([null, null]);
  expect(message?.Segments[0]?.Fields[0]).toMatchObject({
    HL7DefFieldNum: null,
    FieldName: "messageType",
    OrdinalPos: 8,
  });
});

test("the header says at its place what a message is, and the sending application has no marks in it", () => {
  const field = (FieldName: string, OrdinalPos: number) => ({ FieldName, OrdinalPos }) as FieldRow;
  const fault = (ItemOrder: number, ...Fields: FieldRow[]) =>
    segmentFault({
      at: 1,
      HL7DefSegmentNum: null,
      SegmentName: "MSH",
      ItemOrder,
      CanRepeat: false,
      IsOptional: false,
      Note: "",
      Fields,
    });
  expect(fault(0, field("separators^~\\&", 1), field("messageType", 8))).toBeNull();
  expect(fault(0, field("messageType", 9))).toContain("position 8");
  expect(fault(0, field("separators^~\\&", 2))).toContain("position 1");
  expect(fault(3, field("messageType", 9))).toBeNull();
  expect(["", "Open PMS", "A|B", "x".repeat(21), "a\u0007"].map((name) => sendingFault(name) === null)).toEqual([
    true,
    true,
    false,
    false,
    false,
  ]);
});

test("without a server that exchanges the messages nothing can be changed", async () => {
  const { asked } = openAt("/setup/hl7");
  expect(await screen.findByText(/doesn't exchange HL7 messages itself yet, so nothing can be changed/)).toBeTruthy();
  const own = await list("Own Definitions");
  fireEvent.click(within(own).getByRole("button", { name: "Clinic system" }));
  expect(((await screen.findByRole("textbox", { name: "Description" })) as HTMLInputElement).readOnly).toBe(true);
  fireEvent.click(await button("Save"));
  expect(asked.filter(({ name }) => !name.startsWith("GET"))).toEqual([]);
});

test("a built-in one is copied, and the copy gets a field and is turned on by the rules of the server", async () => {
  const { last, lists } = openAt("/setup/hl7", { features });
  await list("Built-in Definitions");
  await choose("HL7 version 2.6", "Copy");
  await waitFor(() => expect(lists.HL7Defs).toHaveLength(2));
  const own = await list("Own Definitions");
  fireEvent.click(await within(own).findByRole("button", { name: "HL7 version 2.6" }));
  // The patient's segment of the first message, and a field more in it.
  fireEvent.click(await button("PID"));
  fireEvent.click(await button("Add Field"));
  const panel = await screen.findByRole("complementary");
  fireEvent.change(within(panel).getByRole("textbox", { name: "Fixed Text" }), { target: { value: "X" } });
  fireEvent.change(within(panel).getByRole("textbox", { name: "Position" }), { target: { value: "3" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  const fields = await list("Fields");
  await waitFor(() =>
    expect(
      within(fields)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent?.replace(/\D+/g, "")),
    ).toEqual(["2", "3", "5", "7"]),
  );
  fireEvent.click(screen.getByRole("switch", { name: /^Enabled/ }));
  type("Inbound Folder", "\\\\files.example.com\\in");
  type("Outbound Folder", "\\\\files.example.com\\out");
  fireEvent.click(screen.getByRole("switch", { name: /Show Appointments Module/ }));
  fireEvent.click(await button("Save"));
  // The made-up practice has another one that is on.
  expect(await screen.findByText(/Another definition is enabled/)).toBeTruthy();
  const sent = last("POST /api/v1/hl7defs/Save");
  expect(sent?.ifMatch).toBeTruthy();
  const Messages = sent?.body?.Messages as Whole["Messages"];
  expect(Messages?.[0]?.Segments?.[1]?.Fields?.map((one) => [one.OrdinalPos, one.FieldName || one.FixedText])).toEqual([
    [2, "pat.PatNum"],
    [3, "X"],
    [5, "pat.nameLFM"],
    [7, "pat.birthdateTime"],
  ]);
});

test("a built-in one is stored by turning it on, and its messages are fixed", async () => {
  const { last, lists } = openAt("/setup/hl7?BuiltIn=MedLabv2_3", { features });
  fireEvent.click(await screen.findByRole("switch", { name: /^Enabled/ }));
  type(/SFTP Server/, "files.example.com:22");
  type(/User Name/, "lab");
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  const add = screen.getByRole("button", { name: /Add Message/ });
  expect(add.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(await button("Save"));
  await list("Own Definitions");
  expect(last("POST /api/v1/hl7defs/Save")?.body).toMatchObject({
    HL7DefNum: null,
    IsInternal: true,
    IsEnabled: true,
    SftpPassword: "secret",
    InternalType: "MedLabv2_3",
  });
  expect(lists.HL7Defs?.filter((one) => one.IsInternal)).toHaveLength(1);
  // Off again: it isn't stored any more, which is asked first.
  const all = await list("Built-in Definitions");
  await waitFor(() => expect(within(all).getByText("On")).toBeTruthy());
  fireEvent.click(within(all).getByRole("button", { name: "MedLab HL7 v2.3" }));
  fireEvent.click(await screen.findByRole("switch", { name: /^Enabled/ }));
  fireEvent.click(await button("Save"));
  expect(await openAlertText()).toContain("stored only while it is on");
  fireEvent.click(await button("Turn off"));
  await waitFor(() => expect(lists.HL7Defs?.filter((one) => one.IsInternal)).toHaveLength(0));
});

test("a definition that is turned on says that it takes the place of eClinicalWorks' own messages", async () => {
  const Programs = [{ ProgramNum: 1, ProgName: "eClinicalWorks", ProgDesc: "eClinicalWorks", Enabled: true }];
  openAt("/setup/hl7?BuiltIn=MedLabv2_3", { features, lists: { Programs } });
  fireEvent.click(await screen.findByRole("switch", { name: /^Enabled/ }));
  expect(await screen.findByText(/This definition will now control the HL7 messages/)).toBeTruthy();
});

test("what a colleague has saved since is never written over", async () => {
  const { theySave, asked } = openAt("/setup/hl7?Definition=9901", { features });
  expect(await screen.findByText(/The server exchanges the messages/)).toBeTruthy();
  type("Note", "Mine");
  await theySave("hl7def.updated", (save) =>
    save(
      "POST /api/v1/hl7defs/Save",
      { HL7DefNum: 9901, IsEnabled: true, InternalType: "HL7v2_6", Note: "Theirs", Messages: [] },
      9901,
    ),
  );
  const before = asked.filter(({ name }) => name === "POST /api/v1/hl7defs/Save").length;
  fireEvent.click(await button("Save"));
  await waitFor(() =>
    expect(asked.filter(({ name }) => name === "POST /api/v1/hl7defs/Save")).toHaveLength(before + 1),
  );
  expect((screen.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement).value).toBe("Mine");
  expect((await screen.findAllByText(/changed/i)).length).toBeGreaterThan(0);
});

test("messages of today, and the note of one", async () => {
  const { last, lists, asked } = openAt("/setup/hl7?view=messages", { features });
  const all = await list("HL7 messages");
  await waitFor(() => expect(within(all).getAllByRole("row")).toHaveLength(3));
  expect(asked.find(({ name }) => name === "GET /api/v1/hl7msgs")?.query).toMatchObject({
    DateStart: "2027-01-12",
    DateEnd: "2027-01-12",
  });
  fireEvent.change(screen.getByRole("combobox", { name: "Status" }), { target: { value: "3" } });
  await waitFor(() => expect(within(all).getAllByRole("row")).toHaveLength(2));
  expect(last("GET /api/v1/hl7msgs")?.query.HL7Status).toBe("OutFailed");
  fireEvent.click(within(all).getAllByRole("button")[0] as HTMLElement);
  const panel = await screen.findByRole("complementary");
  expect(panel.textContent).toContain("PID|||902");
  fireEvent.change(within(panel).getByRole("textbox", { name: "Note" }), { target: { value: "Told them." } });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(lists.HL7Msgs?.find((one) => one.HL7MsgNum === 9932)?.Note).toBe("Told them."));
  expect(last("PUT /api/v1/hl7msgs/{}/Note")?.ifMatch).toBeTruthy();
});

test("the sending application is saved with what stood there", async () => {
  const { last } = openAt("/setup/hl7", { features });
  await list("Own Definitions");
  const field = await screen.findByRole("textbox", { name: "Name" });
  expect((field as HTMLInputElement).value).toBe("Open PMS");
  fireEvent.change(field, { target: { value: "Front & back" } });
  expect((await screen.findAllByText(/may not have \|/)).length).toBeGreaterThan(0);
  fireEvent.change(field, { target: { value: "Front" } });
  const card = field.closest("section") as HTMLElement;
  fireEvent.click(within(card).getByRole("button", { name: /^Save/ }));
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/UpdateProgramSettings")?.body).toEqual({
      Items: [{ SettingKey: "Hl7SendingApplication", SettingValue: "Front", ValueOld: null }],
    }),
  );
});
