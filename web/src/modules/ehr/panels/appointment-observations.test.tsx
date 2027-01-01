// SPDX-License-Identifier: AGPL-3.0-or-later
// The observations of a visit, as an appointment opens them.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { useOpenPanel } from "../../../app/panels";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { open, savedByColleague } from "../testing";

vi.mock("../../../app/NotBuilt", async (original) => ({
  ...(await original<object>()),
  Where: function Other() {
    const openPanel = useOpenPanel();
    const isOpened = useRef(false);
    useEffect(() => {
      if (!isOpened.current) void openPanel("appointment-observations", { AptNum: 71, PatNum: 912, ClinicNum: 4 });
      isOpened.current = true;
    });
    return <h1>An appointment</h1>;
  },
}));
giveSizes();
afterEach(() => vi.unstubAllGlobals());

const more = {
  Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }],
  Clinics: [
    { ClinicNum: 4, Abbr: "N", Address: "1 Example Way", Address2: "", City: "Sampletown", State: "OR", Zip: "0" },
  ],
};
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const press = (name: string | RegExp) => click(screen.getByRole("button", { name }));
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const choose = (label: string, text: string) => {
  const field = screen.getByLabelText(label) as HTMLSelectElement;
  type(field, [...field.options].find((one) => one.textContent === text)?.value ?? "missing");
};
const start = async () => {
  const opened = open("/where/appointment-observations", { more });
  const list = within(await screen.findByRole("table", { name: "Observations" }, { timeout: 15_000 }));
  return { ...opened, list };
};
const add = async () => {
  await press("Add");
  await screen.findByLabelText("Observation Question");
};

test("the list says what each code means, and the address is the clinic's", async () => {
  const { list } = await start();
  expect(await list.findByText("Made-up finding: a cough")).toBeTruthy();
  expect(await list.findByText("Made-up old diagnosis")).toBeTruthy();
  expect(list.getByText("Coded - ICD-9")).toBeTruthy();
  expect(list.getByText("101.5 mL")).toBeTruthy();
  expect(list.getByText("1 Example Way Sampletown OR 0")).toBeTruthy();
  await expectNoAxeFaults();
}, 20_000);

test("a new one needs its value; an address belongs to the facility's location only", async () => {
  const { of } = await start();
  await add();
  await expectNoAxeFaults();
  await press("Save");
  expect(screen.getByText("Missing value.")).toBeTruthy();
  choose("Value Type", "Address");
  await press("Save");
  expect(screen.getByText("Value type Address must be used with question Treat Facility Location.")).toBeTruthy();
  expect(of("POST /ehraptobses")).toHaveLength(0);
  choose("Observation Question", "Treat Facility Location");
  await press("Save");
  await waitFor(() => expect(of("POST /ehraptobses")).toHaveLength(1));
  expect(of("POST /ehraptobses")[0]?.body).toEqual({
    AptNum: 71,
    IdentifyingCode: "TreatFacilityLocation",
    ValType: "Address",
    ValReported: "",
    ValCodeSystem: "",
    UcumCode: "",
  });
  // The list is there again.
  expect(await screen.findByRole("table", { name: "Observations" })).toBeTruthy();
});

test("a code is found in the chosen system", async () => {
  const { of } = await start();
  await add();
  choose("Value Type", "Coded");
  await press("Save");
  expect(screen.getByText("Missing value code.")).toBeTruthy();
  choose("Value Code System", "ICD-10");
  await click(screen.getByRole("combobox", { name: "Value" }));
  type(document.activeElement as HTMLElement, "diagnosis");
  await click(await screen.findByRole("option", { name: /Made-up diagnosis/ }));
  await press("Save");
  await waitFor(() => expect(of("POST /ehraptobses")).toHaveLength(1));
  expect(of("POST /ehraptobses")[0]?.body).toMatchObject({
    ValType: "Coded",
    ValReported: "EX601",
    ValCodeSystem: "ICD10",
  });
});

test("a colleague's other field stays; only what was changed goes", async () => {
  const { of } = await start();
  await press(/^Body Temp/);
  const value = await screen.findByLabelText("Value");
  type(value, "99");
  await savedByColleague("/ehraptobses/1", "/ehraptobses/1", { UcumCode: "mg" });
  await press("Save");
  await waitFor(() => expect(of("PUT /ehraptobses/1").filter(({ body }) => body.ValReported)).not.toHaveLength(0));
  for (const { body } of of("PUT /ehraptobses/1").filter((one) => one.body.ValReported))
    expect(body).toEqual({ ValReported: "99" });
});

test("one is deleted after a question, with the version that it was asked about", async () => {
  const { of } = await start();
  await press(/^Body Temp/);
  await screen.findByLabelText("Value");
  await press("Delete");
  await click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(of("DELETE /ehraptobses/1")).toHaveLength(1));
  expect(of("DELETE /ehraptobses/1")[0]?.headers.get("If-Match")).toBe('"ehraptobses 1 v1"');
});
