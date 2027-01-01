// SPDX-License-Identifier: AGPL-3.0-or-later
// Attachments for the Claim: what is chosen for procedures before their claim, whom the claim waits for, and what goes to the API.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { PatNum, TestServer } from "../testServer";
import {
  beginning,
  bodyOf,
  type Entry,
  entryOf,
  type Facts,
  fitting,
  groupsOf,
  isChanged,
  isEdited,
  type Kept,
  needsOf,
  placeText,
} from "./choice";

giveSizes();

const made = (ProcNum: number, more: Partial<Kept> = {}): Kept => ({
  ProcNum,
  PatNum,
  ProvNum: 1,
  ProcCode: `EX${ProcNum}`,
  State: "Needed",
  Requirements: [{ Ordinal: 1, PayerNum: 5, Required: ["RB", "03"], Recommended: ["XP"] }],
  Missing: ["RB", "03"],
  DocNums: [],
  SuggestedDocNums: [31],
  Narrative: null,
  ...more,
});
const facts = (ProcNum: number, more: Partial<Facts> = {}): Facts => ({
  ProcNum,
  ProcDate: "2026-05-04",
  ToothNum: "3",
  ToothRange: "",
  Surf: "",
  CodeNum: 2,
  ...more,
});
const entry = (ProcNum: number, kept: Partial<Kept> = {}, own: Partial<Facts> = {}): Entry =>
  entryOf(made(ProcNum, kept), `"a${ProcNum}"`, facts(ProcNum, own));
const numbers = (groups: readonly (readonly Entry[])[]) => groups.map((one) => one.map(({ ProcNum }) => ProcNum));

describe("the choice", () => {
  test("begins with what the API suggests, which goes with a save but is nobody's edit", () => {
    const one = entry(1);
    expect(one.DocNums).toEqual([31]);
    expect([isChanged(one), isEdited(one)]).toEqual([true, false]);
    // A draft without pictures is somebody's choice.
    expect(entry(1, { State: "Draft", Narrative: "Words" }).DocNums).toEqual([]);
  });

  test("procedures of one tooth, day and provider share it until they are parted or differ", () => {
    const all = beginning([
      entry(1),
      entry(2, { SuggestedDocNums: [32] }),
      entry(3, {}, { ToothNum: "14" }),
      entry(4, { State: "NotNeeded" }),
      entry(5, { ProvNum: 2 }),
    ]);
    expect(numbers(groupsOf(all, new Set()))).toEqual([[1, 2], [3], [5]]);
    expect(all.slice(0, 2).map(({ DocNums }) => DocNums)).toEqual([
      [31, 32],
      [31, 32],
    ]);
    const family = "tooth 3|2026-05-04|1";
    expect(numbers(groupsOf(all, new Set([family])))).toEqual([[1], [2], [3], [5]]);
    const other = all.map((one) => (one.ProcNum === 2 ? { ...one, DocNums: [32] } : one));
    expect(numbers(groupsOf(other, new Set()))).toEqual([[1], [2], [3], [5]]);
  });

  test("the narrative goes with the line breaks of the Windows app, and no longer than the API takes it", () => {
    expect(bodyOf({ DocNums: [1], Narrative: "One\nTwo" })).toEqual({ DocNums: [1], Narrative: "One\r\nTwo" });
    expect(bodyOf({ DocNums: [], Narrative: "  " }).Narrative).toBeNull();
    const long = fitting("a\n".repeat(1000));
    expect(bodyOf({ DocNums: [], Narrative: long }).Narrative?.length).toBeLessThanOrEqual(2000);
    expect(isChanged(entry(1, { State: "Draft", Narrative: "One\r\nTwo" }))).toBe(false);
  });

  test("the words for what the payers want, and where it was done", () => {
    const second = { Ordinal: 2, Required: [], Recommended: ["P6"] };
    expect(needsOf([entry(1), entry(2, { Requirements: [second] })])).toEqual([
      ["Primary payer", "radiographs, a narrative (recommended: photographs)"],
      ["Secondary payer", "nothing required (recommended: periodontal charts)"],
    ]);
    const where = (more: Partial<Facts>) => placeText(facts(1, { ToothNum: "", ...more }), (tooth) => tooth);
    expect([
      where({ ToothNum: "3" }),
      where({ ToothRange: "2,3" }),
      where({ Surf: "UR" }),
      where({ Surf: "2" }),
    ]).toEqual(["tooth 3", "teeth 2, 3", "upper right quadrant", "sextant 2"]);
    expect(where({})).toBe("");
  });
});

describe("the procedure's page, where the alert leads", () => {
  let server: TestServer;
  const image = (DocNum: number, more: object = {}) => ({
    DocNum,
    DocCategory: 301,
    Description: `Picture ${DocNum}`,
    DateCreated: "2026-05-01T09:00:00",
    FileName: `${DocNum}.jpg`,
    HasSmallPicture: false,
    ...more,
  });
  const signInAs = (ProvNum: number | null) => {
    server.lists = {
      ...server.lists,
      Userods: [
        { UserNum: 1, UserName: "Front Desk", ProvNum },
        { UserNum: 2, UserName: "Dr. Gray", ProvNum: 1 },
      ],
    } as never;
  };
  const keep = (...kept: readonly Kept[]) =>
    server.answer("GET /procedurelogs/12/Attachments", ...kept.map((body, at) => ({ body, etag: `"v${at + 1}"` })));
  beforeEach(() => {
    server = new TestServer();
    server.features = ["ProcedurePicks", "ProcedureAttachments"];
    server.permissions = [{ PermType: "ChartModule" }];
    keep(made(12));
    server.answer("GET /procedurelogs", { body: { Items: [facts(12)], Next: null } });
    server.answer(`GET /patients/${PatNum}/ImagesToChoose`, {
      body: { PatNum, Images: [image(31, { ToothNumbers: "3" }), image(30)] },
    });
  });
  afterEach(() => {
    cleanup();
    setSession(null);
    localStorage.clear();
    vi.unstubAllGlobals();
  });
  const open = async () => {
    vi.stubGlobal("fetch", server.fetch);
    vi.stubGlobal(
      "EventSource",
      class extends EventTarget {
        close() {}
      },
    );
    history.replaceState(null, "", "/procedures/12");
    render(createElement(Frame));
    return within(await screen.findByRole("region", { name: "Attachments for the Claim" }));
  };
  const sent = () =>
    server.saves
      .filter(({ path }) => path.startsWith("/procedurelogs"))
      .map(({ method, path, body, headers }) => [method, path, body, headers.get("If-Match")]);

  test("says whom the claim waits for, and anybody may prepare it as a draft", async () => {
    signInAs(null);
    server.answer("PUT /procedurelogs/12/Attachments", {
      body: made(12, { State: "Draft", DocNums: [31, 30], Narrative: "Made up", Missing: [] }),
      etag: '"v2"',
    });
    const part = await open();
    await part.findByText(/Waiting for DOC1\. A claim with this procedure is held/);
    part.getByText("radiographs, a narrative (recommended: photographs)");
    fireEvent.click(await part.findByRole("checkbox", { name: /Picture 30/ }));
    expect((part.getByRole("checkbox", { name: /Tooth: 3/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.change(part.getByLabelText(/^Narrative/), { target: { value: "Made up" } });
    const complete = part.getByRole("button", { name: /^Complete/ });
    expect(complete.getAttribute("aria-disabled")).toBe("true");
    await expectNoAxeFaults();
    fireEvent.click(part.getByRole("button", { name: "Save Draft" }));
    await screen.findByText("The draft is saved. Its provider completes it.");
    expect(sent()).toEqual([
      ["PUT", "/procedurelogs/12/Attachments", { DocNums: [31, 30], Narrative: "Made up" }, '"v1"'],
    ]);
  });

  test("its provider completes it: what is chosen is saved first, and then completed at that version", async () => {
    signInAs(1);
    // The practice is eight hours behind.
    const done = { CompletedByUserNum: 1, DateTimeCompleted: "2027-01-01T20:58:00Z" };
    server.answer("PUT /procedurelogs/12/Attachments", {
      body: made(12, { State: "Draft", DocNums: [31], Missing: [] }),
      etag: '"v2"',
    });
    server.answer("POST /procedurelogs/12/Attachments/Complete", {
      body: made(12, { State: "Completed", DocNums: [31], Missing: [], ...done }),
      etag: '"v3"',
    });
    const part = await open();
    const words = await part.findByText(/held until you have completed these/);
    // While it is asked whether its patient may be opened the page is there already, covered: nobody can press anything, and it isn't begun anew.
    const complete = await part.findByRole("button", { name: "Complete" });
    expect(words.isConnected).toBe(true);
    fireEvent.click(complete);
    await part.findByText(/Completed by Front Desk 01\/01\/2027 12:58 PM/);
    expect(sent()).toEqual([
      ["PUT", "/procedurelogs/12/Attachments", { DocNums: [31], Narrative: null }, '"v1"'],
      ["POST", "/procedurelogs/12/Attachments/Complete", undefined, '"v2"'],
    ]);
  });

  test("what is still missing is said, and what was typed stays", async () => {
    signInAs(1);
    const draft = made(12, { State: "Draft", DocNums: [31], Missing: ["03"] });
    keep(made(12), draft);
    server.answer("PUT /procedurelogs/12/Attachments", { body: draft, etag: '"v2"' });
    server.answer("POST /procedurelogs/12/Attachments/Complete", server.refuse("attachments_missing"));
    const part = await open();
    fireEvent.click(await part.findByRole("button", { name: "Complete" }));
    await screen.findByText(/EX12, tooth 3: .*Still missing: a narrative\./);
    expect((part.getByRole("checkbox", { name: /Tooth: 3/ }) as HTMLInputElement).checked).toBe(true);
  });

  test("a colleague was faster: nothing is saved over theirs before one was told", async () => {
    signInAs(null);
    keep(made(12), made(12, { State: "Draft", DocNums: [30] }));
    server.answer("PUT /procedurelogs/12/Attachments", server.refuse("precondition_failed", {}, 412), {
      body: made(12, { State: "Draft", DocNums: [31] }),
      etag: '"v3"',
    });
    const part = await open();
    fireEvent.change(await part.findByLabelText(/^Narrative/), { target: { value: "Made up" } });
    fireEvent.click(await part.findByRole("button", { name: "Save Draft" }));
    await screen.findByText(/somebody else has changed these attachments meanwhile/);
    fireEvent.click(part.getByRole("button", { name: "Save Draft" }));
    await screen.findByText("The draft is saved. Its provider completes it.");
    expect(sent().map(([, , , version]) => version)).toEqual(['"v1"', '"v2"']);
  });

  test("who has changed nothing sees what the colleague has chosen", async () => {
    signInAs(null);
    keep(made(12), made(12, { State: "Draft", DocNums: [30] }));
    server.answer("PUT /procedurelogs/12/Attachments", server.refuse("precondition_failed", {}, 412));
    const part = await open();
    fireEvent.click(await part.findByRole("button", { name: "Save Draft" }));
    await screen.findByText(/What they have chosen stands here now/);
    await waitFor(() =>
      expect((part.getByRole("checkbox", { name: /Picture 30/ }) as HTMLInputElement).checked).toBe(true),
    );
  });

  test("where the payers want nothing it says so, and leads to the procedure and the Chart", async () => {
    keep(made(12, { State: "NotNeeded", Requirements: [], Missing: [] }));
    const part = await open();
    await part.findByText("The payers need no pictures or narrative for this procedure.");
    fireEvent.click(await screen.findByRole("button", { name: "Chart" }));
    await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/chart`));
  });
});
