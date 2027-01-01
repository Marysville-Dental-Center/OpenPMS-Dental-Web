// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup of imaging: the layouts that the program makes, what is saved of one, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  bodyOf,
  fresh,
  generate,
  generated,
  generateFault,
  isMixed,
  isText,
  type Layout,
  layoutFault,
  movedTo,
  numberOf,
  readRange,
  type Slot,
  scaleOf,
  scaleTo,
  sizedTo,
  standardLayouts,
  withHolds,
  withNew,
  withOrder,
  withStep,
} from "./imaging/layouts";
import { openAt } from "./testing";

giveSizes();

const asked = { width: 1700, height: 1300, columns: 3, rows: 2, isPhoto: false };
const made = (type: (typeof generated)[number]) => generate(fresh, { ...asked, type }, true, () => 7);
const overlaps = (one: Slot, other: Slot) =>
  one.Xpos < other.Xpos + other.Width &&
  other.Xpos < one.Xpos + one.Width &&
  one.Ypos < other.Ypos + other.Height &&
  other.Ypos < one.Ypos + one.Height;

test("the layouts that the program makes: inside the mount, and none over another", () => {
  for (const layout of [...generated.map(made), ...standardLayouts()]) {
    expect(layoutFault(layout)).toBeNull();
    for (const slot of layout.slots) {
      expect(slot.Xpos + slot.Width).toBeLessThanOrEqual(layout.Width);
      expect(slot.Ypos + slot.Height).toBeLessThanOrEqual(layout.Height);
      expect(layout.slots.filter((other) => other !== slot && overlaps(slot, other))).toEqual([]);
    }
  }
  const full = made("FMX with vert BW");
  expect(full).toMatchObject({ Description: "FMX", DefaultCat: 7, Width: 10_700, Height: 4300 });
  expect(full.slots.slice(0, 3)).toMatchObject([
    { Xpos: 200, Ypos: 1300, Width: 1300, Height: 1700, RotateOnAcquire: 90, ToothNumbers: "2,3,30,31" },
    { Xpos: 1900 },
    { Xpos: 9200 },
  ]);
  expect(full.slots.filter((one) => !isText(one))).toHaveLength(18);
  expect(made("Photo Grid").slots).toHaveLength(6);
  expect(made("4BW vert")).toMatchObject({ Width: 6500, Height: 1700 });
  expect(generateFault({ ...asked, type: "Photo Grid", rows: 0 })).toMatch(/columns and rows/);
  expect(generateFault({ ...asked, type: "Blank", rows: 0 })).toBeNull();
});

test("places that are moved, sized and put in order", () => {
  const layout = made("4BW horiz");
  const [first] = layout.slots;
  if (!first) throw new Error("no place");
  expect(movedTo(first, -50, 99_999, layout)).toMatchObject({ Xpos: 0, Ypos: 0 });
  expect(movedTo(first, 99_999, 0, layout)).toMatchObject({ Xpos: 5100 });
  expect(sizedTo(first, 99_999, 0, layout)).toMatchObject({ Width: 6800, Height: 1 });
  const { layout: more, key } = withNew(layout);
  expect(more.slots.at(-1)).toMatchObject({ key, Width: 1700, Xpos: 272, Ypos: 52 });
  expect(withStep(more.slots, key, -1).map((one) => one.key)).toEqual([-1, -2, -3, key, -4]);
  expect(withOrder(more.slots, [key, -2]).map((one) => one.key)).toEqual([key, -2, -1, -3, -4]);
  const withText: Layout = { ...layout, slots: [{ ...first, key: -9, TextShowing: "a" }, ...layout.slots] };
  expect(numberOf(withText.slots, withText.slots[1] as Slot)).toBe(1);
  expect(layoutFault(withText)).toMatch(/font size/);
});

test("a mount holds X-rays or photos, and every place follows", () => {
  const layout = made("4BW horiz");
  const photos = withHolds(layout, true);
  expect(photos.slots.every(({ kind }) => kind === "Intraoral")).toBe(true);
  expect(isMixed({ ...photos, slots: [...photos.slots, ...layout.slots] })).toBe(true);
  expect(bodyOf(layout, null)).not.toHaveProperty("MountDefNum");
  expect(bodyOf(layout, 5)).toMatchObject({
    MountDefNum: 5,
    IsPhotoMount: false,
    Items: [{ Guide: null }, {}, {}, {}],
  });
  const [slot] = photos.slots;
  const named = { ...photos, slots: [{ ...(slot as Slot), key: 12, guide: " Smile ", isMirror: true }] };
  expect(bodyOf(named, 5).Items).toMatchObject([
    { MountItemDefNum: 12, Guide: { GuideLabel: "Smile", IsMirror: true, SlotKind: "Intraoral" } },
  ]);
  expect(bodyOf({ ...named, isPhoto: false }, 5).Items).toMatchObject([
    { Guide: { IsMirror: false, SlotKind: "Radiograph" } },
  ]);
});

test("scale and teeth, in words and stored", () => {
  expect(scaleOf("50 1 mm")).toEqual({ scale: 50, decimals: 1, units: "mm" });
  expect(scaleOf("")).toEqual({ scale: 0, decimals: 0, units: "" });
  expect(scaleTo("12.5", "", "")).toBe("12.5 0");
  expect(layoutFault({ ...fresh, ScaleValue: "x 1" })).toMatch(/scale is a number/);
  expect(readRange("14, 3-5", "universal").stored).toBe("3,4,5,14");
  expect(readRange("5-3", "universal").fault).toMatch(/impossible/);
  expect(readRange("44", "universal").fault).toMatch(/not a valid tooth/);
  expect(readRange("11", "fdi").stored).toBe("8");
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("a device without a computer is there for all", async () => {
  const { last } = openAt("/setup/imaging/devices");
  fireEvent.click(await screen.findByRole("button", { name: "Sensor, room 1" }));
  fireEvent.change(await screen.findByLabelText(/^Computer Name/), { target: { value: "" } });
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(last("PUT /api/v1/imagingdevices/{}")?.body).toEqual({ ComputerName: "" }));
});

test("the standard layouts, without those that are there", async () => {
  const { last } = openAt("/setup/imaging/mounts", {
    lists: { MountDefs: [{ MountDefNum: 9, Description: "ortho photos 8", ItemOrder: 9, Width: 1, Height: 1 }] },
  });
  await screen.findByText("X-rays, 2 places");
  await screen.findByText("Photos, 2 places");
  await expectNoAxeFaults();
  press("Add standard templates");
  fireEvent.click(await screen.findByLabelText("Category for photos"));
  fireEvent.click(await screen.findByRole("option", { name: "Letters" }));
  press("Add 2");
  await screen.findByText("Added: Intraoral photos 5, Before and after photos.");
  expect(last("POST /api/v1/mountdefs/Save")?.body).toMatchObject({
    Description: "Before and after photos",
    DefaultCat: 3203,
    IsPhotoMount: true,
  });
});

test("one layout: a place is moved with the keys, gets other teeth and another number", async () => {
  const { last } = openAt("/setup/imaging/mounts/6801");
  const place = await screen.findByRole("button", { name: "Place 2" });
  fireEvent.click(place);
  fireEvent.keyDown(place, { key: "ArrowRight", shiftKey: true });
  fireEvent.change(screen.getByLabelText("Tooth Numbers"), { target: { value: "12-99" } });
  press("Save");
  await screen.findAllByText(/12-99 is not a valid tooth number/);
  fireEvent.change(screen.getByLabelText("Tooth Numbers"), { target: { value: "12-14" } });
  press("Lower");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/mountdefs/Save")).toBeDefined());
  expect(last("POST /api/v1/mountdefs/Save")?.body).toMatchObject({
    MountDefNum: 6801,
    Items: [
      { MountItemDefNum: 6851, TextShowing: "Patient: [NameLF]" },
      { MountItemDefNum: 6853, Xpos: 450, ToothNumbers: "12,13,14", RotateOnAcquire: 180 },
      { MountItemDefNum: 6852, Xpos: 0 },
    ],
  });
  await screen.findByRole("heading", { name: "Mount Definitions" });
});

test("a new one is generated, and all its places are numbered by clicking", async () => {
  const { last } = openAt("/setup/imaging/mounts/0");
  fireEvent.click(await screen.findByRole("button", { name: "Generate Mount" }));
  const type = await screen.findByLabelText<HTMLSelectElement>("Type");
  fireEvent.change(type, { target: { value: String(generated.indexOf("Comparison (2 side by side)")) } });
  fireEvent.click(screen.getAllByRole("button", { name: "Generate" }).at(-1) as HTMLElement);
  await screen.findByRole("button", { name: "Place 2" });
  press("Reorder All");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Reorder" }));
  await screen.findByText("Click place 1 of 2.");
  const open = screen.getAllByRole("button", { name: "Place without a number" });
  fireEvent.click(open[1] as HTMLElement);
  fireEvent.click(open[0] as HTMLElement);
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/mountdefs/Save")?.body).toMatchObject({
      Description: "Comparison",
      Items: [{ Xpos: 1700 }, { Xpos: 0 }],
    }),
  );
});
