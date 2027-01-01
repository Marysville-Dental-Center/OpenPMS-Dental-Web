// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { makeChart, PatNum } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";
import {
  allPermanent,
  allPrimary,
  applied,
  edentulous,
  hiddenTeeth,
  type Mark,
  mixedDentition,
  movementsOf,
  permanent,
  primary,
  readMovement,
} from "./marks";

giveSizes();

const mark = (InitialType: Mark["InitialType"], ToothNum: string, Movement = 0) =>
  ({ ToothInitialNum: 1, InitialType, ToothNum, Movement }) as Mark;

test("for all teeth the marks of that kind go first", () => {
  expect(edentulous.ClearTypes).toEqual(["Missing"]);
  expect(edentulous.Changes).toHaveLength(32);
  expect(allPrimary.Changes?.[31]).toEqual({ ToothNum: "32", InitialType: "Primary", Do: "Set" });
  expect(allPermanent).toEqual({ ClearTypes: ["Primary"] });
  // First molars and the front teeth are permanent then.
  const teeth = mixedDentition.Changes?.map(({ ToothNum }) => Number(ToothNum));
  expect(Array.from({ length: 32 }, (_, at) => at + 1).filter((one) => !teeth?.includes(one))).toEqual([
    3, 7, 8, 9, 10, 14, 19, 23, 24, 25, 26, 30,
  ]);
});

test("whether a tooth is primary is said of its place", () => {
  expect(primary(["A", "5"]).Changes?.map(({ ToothNum }) => ToothNum)).toEqual(["4", "5"]);
  expect(permanent(["T"]).Changes).toEqual([{ ToothNum: "29", InitialType: "Primary", Do: "Clear" }]);
});

test("the hidden ones, by their numbers", () => {
  expect(hiddenTeeth([mark("Hidden", "17"), mark("Missing", "1"), mark("Hidden", "K"), mark("Hidden", "51")])).toEqual([
    "17",
    "K",
  ]);
});

test("the fields show what all selected teeth have, and are empty where they differ", () => {
  const marks = [mark("Rotate", "8", 20), mark("Rotate", "9", 20), mark("TipM", "8", 10)];
  expect(movementsOf(marks, ["8", "9"])).toMatchObject({ Rotate: "20", TipM: "", ShiftM: "0" });
  expect(movementsOf(marks, [])).toMatchObject({ Rotate: "", ShiftM: "" });
});

test("numbers as they are typed; an empty field changes nothing, 0 is a change", () => {
  expect(["2.5", "-3", "−3", " .5 ", "0", "", "2x", "1,5"].map(readMovement)).toEqual([
    2.5,
    -3,
    -3,
    0.5,
    0,
    undefined,
    null,
    null,
  ]);
  const typed = { ShiftM: "2", ShiftO: "", ShiftB: "0", Rotate: "", TipM: "", TipB: "" };
  expect(
    applied(["8", "9"], typed).Changes?.map(({ ToothNum, InitialType, Movement }) => [ToothNum, InitialType, Movement]),
  ).toEqual([
    ["8", "ShiftM", 2],
    ["8", "ShiftB", 0],
    ["9", "ShiftM", 2],
    ["9", "ShiftB", 0],
  ]);
});

// ---- Through the page ------------------------------------------------------------------------------------------------------------------

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.chart = makeChart({ ToothInitials: [mark("Hidden", "17"), mark("Hidden", "32"), mark("Rotate", "8", 20)] });
  server.answer("POST /toothinitials/SetMarks", { body: { Items: [] } });
});
afterEach(closeChart);

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const open = async (tab: string) => {
  await openChart(server);
  fireEvent.click(screen.getByRole("radio", { name: tab }));
};
/** The tooth chart has a button for each tooth, for those who don't use a mouse. */
const select = (tooth: RegExp) =>
  fireEvent.click(within(screen.getByRole("group", { name: /^Teeth\. / })).getByRole("button", { name: tooth }));
const bodies = () => server.saves.map(({ body }) => body);

test("Missing for the selected teeth is one save, and lets them go; without a tooth it says what to do first", async () => {
  await open("Missing/Primary");
  press("Missing");
  expect(server.saves).toEqual([]);
  select(/^Tooth 12\b/);
  select(/^Tooth 13\b/);
  expect(screen.getAllByText("Teeth 12, 13").length).toBeGreaterThan(0);
  await expectNoAxeFaults();
  press("Missing");
  await waitFor(() => expect(bodies()).toHaveLength(1));
  expect(bodies()[0]).toEqual({
    PatNum,
    Changes: ["12", "13"].map((ToothNum) => ({ ToothNum, InitialType: "Missing", Do: "Set" })),
  });
  expect(server.saves[0]?.headers.get("Openpms-Screen")).toContain("getChartModule");
  await waitFor(() => expect(screen.getAllByText("No tooth selected").length).toBeGreaterThan(0));
});

test("a hidden tooth comes back by its button, or all at once", async () => {
  await open("Missing/Primary");
  press("Unhide 17");
  await waitFor(() => expect(bodies()).toHaveLength(1));
  expect(bodies()[0]).toMatchObject({ Changes: [{ ToothNum: "17", InitialType: "Hidden", Do: "Clear" }] });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Unhide All" }).getAttribute("aria-busy")).not.toBe("true"),
  );
  press("Unhide All");
  await waitFor(() => expect(bodies()).toHaveLength(2));
  expect(bodies()[1]).toEqual({ PatNum, ClearTypes: ["Hidden"] });
});

test("a tooth is turned by a step or to a number, and stays selected", async () => {
  await open("Movements");
  select(/^Tooth 8\b/);
  const rotate = screen.getByRole("textbox", { name: "Rotate" }) as HTMLInputElement;
  expect(rotate.value).toBe("20");
  await expectNoAxeFaults();
  press("Rotate, 20 more");
  await waitFor(() => expect(bodies()).toHaveLength(1));
  expect(bodies()[0]).toMatchObject({ Changes: [{ ToothNum: "8", InitialType: "Rotate", Do: "Add", Movement: 20 }] });
  fireEvent.change(rotate, { target: { value: "x" } });
  press("Apply");
  expect(bodies()).toHaveLength(1);
  fireEvent.change(rotate, { target: { value: "-5" } });
  fireEvent.keyDown(rotate, { key: "Enter" });
  await waitFor(() => expect(bodies()).toHaveLength(2));
  // The other fields say 0, as the tooth has it, and go along.
  expect((bodies()[1] as { Changes: object[] }).Changes).toContainEqual({
    ToothNum: "8",
    InitialType: "Rotate",
    Do: "Set",
    Movement: -5,
  });
});

test("clearing all movements asks first", async () => {
  await open("Movements");
  press("All Teeth");
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(server.saves).toEqual([]);
  press("All Teeth");
  fireEvent.click(await screen.findByRole("button", { name: "Clear all" }));
  await waitFor(() => expect(bodies()).toHaveLength(1));
  expect(bodies()[0]).toEqual({ PatNum, ClearTypes: ["ShiftM", "ShiftO", "ShiftB", "Rotate", "TipM", "TipB"] });
});
