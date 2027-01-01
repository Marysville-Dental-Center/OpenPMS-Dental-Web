// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as the Chart and other pages open it.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { type PanelInputs, useOpenPanel } from "../../../app/panels";
import { giveSizes } from "../../../ui/testing";
import { open } from "../testing";

giveSizes();
let inputs: PanelInputs["prescriptions"];
// Another page that opens the panel, in the place of the list.
vi.mock("../Prescriptions", () => ({
  Prescriptions: function Other() {
    const openPanel = useOpenPanel();
    const isOpened = useRef(false);
    useEffect(() => {
      if (!isOpened.current) void openPanel("prescriptions", inputs);
      isOpened.current = true;
    });
    return <h1>Another page</h1>;
  },
}));
afterEach(() => vi.unstubAllGlobals());

const drug = () => screen.findByRole("combobox", { name: "Drug" });
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

test("New Rx beside another page: the chart is opened first, and it closes with Save", async () => {
  inputs = { PatNum: 912 };
  const { asked, of } = open("/patients/912/prescriptions");
  const field = await drug();
  expect(document.activeElement).toBe(field);
  const names = asked.map((one) => one.name);
  expect(names.indexOf("GET /chartmodules/912")).toBeGreaterThan(-1);
  expect(names.indexOf("GET /chartmodules/912")).toBeLessThan(names.indexOf("GET /rxpats/NewEditData"));
  fireEvent.change(field, { target: { value: "My own words" } });
  await press("Save");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(of("POST /rxpats")).toHaveLength(1);
  expect(screen.getByRole("heading", { name: "Another page" })).toBeTruthy();
});

test("one that is there, and one that is gone", async () => {
  inputs = { PatNum: 912, RxNum: 305 };
  open("/patients/912/prescriptions");
  expect(((await drug()) as HTMLInputElement).value).toBe("Sample paste");
  const panel = within(screen.getByRole("complementary", { name: "Edit Rx" }));
  expect(panel.getByText("Sample Pharmacy, 1 Invented Road, Sampletown")).toBeTruthy();
  inputs = { PatNum: 912, RxNum: 999 };
  open("/patients/912/prescriptions");
  expect(await screen.findByText("This prescription no longer exists.")).toBeTruthy();
});
