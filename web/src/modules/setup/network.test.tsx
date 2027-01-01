// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Scanners and Printers: the one list that both are kept in, the test of a scanner, and the simple view of the Windows app's printers.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { devices } from "./made-up/network.mjs";
import { addressFault, devicesIn, idFor, inOrder, nameFault, queueFault, tooMuch, withEntry } from "./network/list";
import { openAt } from "./testing";

const address = "/setup/this-computer?view=network";
const features = [["/preferences", "NetworkScannersAndPrinters"]] as const;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (name: RegExp, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const saved = (last: ReturnType<typeof openAt>["last"]) => {
  const [item] = (last("POST /api/v1/preferences/Save")?.body?.Items ?? []) as {
    ValueString: string;
    ValueOld: string;
  }[];
  return item && { now: JSON.parse(item.ValueString), before: JSON.parse(item.ValueOld) };
};

test("a scanner behind https is saved with the mark that its test gave", async () => {
  const { last } = openAt(address, { features });
  await screen.findByRole("table", { name: "Scanners" });
  await expectNoAxeFaults();
  fireEvent.click(screen.getAllByRole("button", { name: "Add" })[0] as HTMLElement);
  await screen.findByRole("complementary", { name: /Add Scanner/ });
  type(/^Name/, "Consultation");
  type(/^Address/, "https://nobody.example.com");
  press("Save");
  expect(await screen.findByText(/^Test the scanner first/)).toBeTruthy();
  press("Test");
  expect(await screen.findByText(/The scanner doesn't answer/)).toBeTruthy();
  type(/^Address/, "https://192.168.1.22");
  press("Test");
  expect(await screen.findByText("Feeder, both sides: black and white, gray, up to 600 dpi")).toBeTruthy();
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(saved(last)).toBeTruthy());
  const CertificateMark = Array(32).fill("0B").join(":");
  const made = { Id: "consultation", Name: "Consultation", Address: "https://192.168.1.22", CertificateMark };
  // The others stay as they were, with what this page doesn't know.
  expect(saved(last)).toEqual({ now: { ...devices, Scanners: [...devices.Scanners, made] }, before: devices });
  await screen.findByRole("button", { name: "Consultation" });
});

test("a new name goes into the list as a colleague has left it, and not over the colleague's own name", async () => {
  const { last, theySave } = openAt(address, { features });
  fireEvent.click(await screen.findByRole("button", { name: "Back office" }));
  await screen.findByRole("complementary", { name: /Edit Scanner/ });
  const write = (change: (all: typeof devices) => object) =>
    theySave("preference.updated", (put) => {
      const ValueOld = JSON.stringify(last("POST /api/v1/preferences/Save") ? saved(last)?.now : devices);
      const ValueString = JSON.stringify(change(JSON.parse(ValueOld)));
      put("POST /api/v1/preferences/Save", {
        Items: [{ PrefName: "NetworkScannersAndPrinters", ValueString, ValueOld }],
      });
    });
  await write((all) => ({ ...all, Printers: [] }));
  type(/^Name/, "Office");
  press("Save");
  await screen.findByRole("button", { name: "Office" });
  expect(saved(last)?.now.Printers).toEqual([]);
  expect(saved(last)?.now.Scanners[1]).toEqual({ ...devices.Scanners[1], Name: "Office" });

  fireEvent.click(screen.getByRole("button", { name: "Office" }));
  await screen.findByRole("complementary", { name: /Edit Scanner/ });
  await write((all) => ({ ...all, Scanners: all.Scanners.map((one) => ({ ...one, Name: `${one.Name} 2` })) }));
  type(/^Name/, "Mine");
  press("Save");
  expect(await screen.findByText(/^Someone else has changed this just now/)).toBeTruthy();
});

test("a printer is one that the print system knows, and can be deleted", async () => {
  const { last } = openAt(address, { features });
  await screen.findByRole("table", { name: "Printers" });
  fireEvent.click(screen.getAllByRole("button", { name: "Add" })[1] as HTMLElement);
  await screen.findByRole("complementary", { name: /Add Printer/ });
  type(/^Name/, "Labels, front desk");
  press("Save");
  expect(await screen.findByText("Another one has this name already.")).toBeTruthy();
  type(/^Name/, "Letters");
  fireEvent.click(await screen.findByRole("combobox", { name: /^In the print system/ }));
  const queues = within(await screen.findByRole("listbox"));
  expect(queues.getByText("Back office, No paper")).toBeTruthy();
  fireEvent.click(queues.getByText("Letter.2"));
  press("Save");
  await screen.findByRole("button", { name: "Letters" });
  expect(saved(last)?.now.Printers[1]).toEqual({ Id: "letters", Name: "Letters", Queue: "Letter.2" });

  const row = screen.getByRole("button", { name: "Labels, front desk" }).closest("tr") as HTMLElement;
  fireEvent.click(within(row).getByRole("button", { name: /^What can be done/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(saved(last)?.now.Printers).toHaveLength(1));
});

test("without the preference, or without the permission, nothing is asked for", async () => {
  const older = openAt(address);
  expect(await screen.findByText(/^This practice's server can't keep the list yet/)).toBeTruthy();
  expect(older.last("GET /api/v1/preferences")).toBeUndefined();
  const without = openAt(address, { features, has: [] });
  expect((await screen.findAllByText(/^You need the permission/)).length).toBe(2);
  expect(without.last("GET /api/v1/preferences")).toBeUndefined();
});

test("the simple view asks before it deletes each computer's choices", async () => {
  const { last } = openAt(address, { features, has: ["Setup", "PrinterSetup"] });
  fireEvent.click(await screen.findByRole("switch", { name: /^One printer for all papers/ }));
  const question = within(await screen.findByRole("dialog"));
  expect(last("POST /api/v1/printers/UseSimple")).toBeUndefined();
  fireEvent.click(question.getByRole("button", { name: "Delete the choices" }));
  await screen.findByText("Each computer has one printer now.");
  expect(last("POST /api/v1/printers/UseSimple")?.body).toEqual({ IsSimple: true, CompName: "FRONT-1" });
  await waitFor(() => expect(screen.getByRole("switch", { name: /^One printer/ })).toHaveProperty("checked", true));
  fireEvent.click(screen.getByRole("switch", { name: /^One printer/ }));
  await waitFor(() => expect(last("POST /api/v1/printers/UseSimple")?.body).toMatchObject({ IsSimple: false }));
});

test("what may stand in the list", () => {
  expect(devicesIn("")).toEqual({ Scanners: [], Printers: [] });
  for (const text of ["nonsense", "{}", "5", '{"Scanners":5,"Printers":[]}']) expect(devicesIn(text)).toBeNull();
  expect(idFor("Réception, 1st floor!", [])).toBe("reception-1st-floor");
  expect(idFor("Front", ["front", "front-2"])).toBe("front-3");
  expect(idFor("受付", [])).toBe("device");
  expect(nameFault(" ", [])).toMatch(/Enter a name/);
  for (const good of ["http://scanner", "HTTPS://192.168.1.20:8443/eSCL", "http://[fd12::20]:80/a"])
    expect(addressFault(good)).toBeNull();
  for (const bad of ["", "scanner", "ftp://scanner", "http://a:b@scanner", "http://scanner?x", "http://scan ner"])
    expect(addressFault(bad)).toBeTruthy();
  expect(queueFault("Letter.2")).toBeNull();
  for (const bad of ["", "../admin", ".a", "a b"]) expect(queueFault(bad)).toBeTruthy();
  const Printers = Array.from({ length: 51 }, (_, at) => ({ Id: `p${at}`, Name: `P ${at}`, Queue: "Labels" }));
  expect(tooMuch({ Scanners: [], Printers })).toMatch(/at most 50/);
  expect(tooMuch(devices)).toBeNull();
  const [one] = devices.Printers;
  expect(withEntry({ ...devices, Printers: [] }, "Printers", one, null)).toMatch(/deleted it meanwhile/);
  expect(inOrder(devices, "Scanners", ["back"]).Scanners.map(({ Id }) => Id)).toEqual(["back", "front"]);
});
