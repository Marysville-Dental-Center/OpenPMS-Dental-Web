// SPDX-License-Identifier: AGPL-3.0-or-later
// Save to Images: the file is given and then recorded, each once, whatever becomes of an answer. The drawing itself needs a graphics card.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { newMemory } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import type { ChartContent } from "../../ui/tooth-chart";
import { makeLists, PatNum, today } from "./testing";
import { pictureCategory, useToothPicture } from "./useToothPicture";

const pictureOf = vi.hoisted(() => vi.fn());
vi.mock("../../ui/tooth-chart/picture", async (original) => ({ ...(await original<object>()), pictureOf }));

const category = (DefNum: number, ItemValue: string, IsHidden = false) => ({
  DefNum,
  Category: "ImageCats",
  ItemOrder: DefNum,
  ItemName: "Made up",
  ItemValue,
  ItemColor: 0,
  IsHidden,
});
const lists = makeLists({ Defs: [category(1, "X"), category(2, "T", true), category(3, "XT")] } as never);
const content: ChartContent = { teeth: [{ kind: "missing", tooth: "4" }] };

interface Asked {
  path: string;
  key: string | null;
  body: unknown;
  about?: { FileKey: string };
}
let asked: Asked[];
/** What becomes of the requests, one after the other. Nothing: it is done. */
let fates: ("lost" | "refused" | undefined)[];
let memory: QueryClient;
beforeEach(() => {
  asked = [];
  fates = [];
  memory = newMemory();
  pictureOf.mockReset().mockImplementation(async () => new Blob(["made up"], { type: "image/png" }));
  setSession({ CsrfToken: "secret" } as never);
  vi.stubGlobal("fetch", async (address: string, { headers, body }: RequestInit = {}) => {
    const path = new URL(address, "http://localhost").pathname.replace("/api/v1", "");
    const about = body instanceof FormData ? JSON.parse(await (body.get("Document") as Blob).text()) : undefined;
    const key = new Headers(headers).get("Idempotency-Key");
    asked.push({ path, key, body: typeof body === "string" ? JSON.parse(body) : body, about });
    const fate = fates.shift();
    if (fate === "lost") throw new TypeError("no answer");
    const json = { headers: { "Content-Type": "application/json" } };
    if (fate === "refused")
      return new Response(JSON.stringify({ type: "about:blank", title: "Refused", status: 409, code: "name_taken" }), {
        ...json,
        status: 409,
      });
    if (path === "/documents/Files/Discard") return new Response(null, { status: 204 });
    if (!about) return new Response(JSON.stringify({ DocNum: 9 }), { ...json, status: 201 });
    const { FileKey, Sha256 } = about;
    return new Response(JSON.stringify({ PatNum, FileName: "a1.png", FileKey, Sha256, Size: 7 }), json);
  });
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

const Around = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>
    <NoticeProvider>{children}</NoticeProvider>
  </QueryClientProvider>
);
const open = () => renderHook(() => useToothPicture(PatNum, lists, today), { wrapper: Around }).result;
const save = (to: ReturnType<typeof open>, day = today) => act(async () => void (await to.current.save(content, day)));
const paths = () => asked.map(({ path }) => path);

test("the practice's category for tooth charts, and none that is hidden", () => {
  expect(pictureCategory(lists)).toBe(3);
  expect(pictureCategory(makeLists({ Defs: [category(1, "X")] } as never))).toBeUndefined();
});

test("the file and its record say where it comes from and nobody's name; an earlier day is said", async () => {
  await save(open(), "2026-05-04");
  expect(paths()).toEqual(["/documents/Files", "/documents"]);
  expect(asked[0]?.about).toMatchObject({ PatNum, Extension: ".png", Origin: "ToothChart" });
  expect(asked[1]?.body).toMatchObject({
    PatNum,
    DocCategory: 3,
    FileName: "a1.png",
    ImgType: "Photo",
    PrintHeading: true,
    Origin: "ToothChart",
    Description: "Tooth chart as of 05/04/2026",
  });
  await screen.findByText("The tooth chart is saved to Images.");
});

test("a file whose answer was lost is sent again as the same one", async () => {
  fates = ["lost"];
  const to = open();
  await save(to);
  await waitFor(() => expect(screen.getAllByRole("status")[0]?.textContent).toContain("It may have been saved"));
  expect(screen.getAllByRole("status")[0]?.textContent).not.toMatch(/nothing was saved/i);
  await save(to);
  expect(paths()).toEqual(["/documents/Files", "/documents/Files", "/documents"]);
  expect(asked[1]?.key).toBe(asked[0]?.key);
  expect(asked[1]?.about?.FileKey).toBe(asked[0]?.about?.FileKey);
  expect(pictureOf).toHaveBeenCalledTimes(1);
  // It is done. Once more is another picture.
  await save(to);
  expect(asked[3]?.about?.FileKey).not.toBe(asked[0]?.about?.FileKey);
});

test("when only the record's answer was lost, the file isn't given again", async () => {
  fates = [undefined, "lost"];
  const to = open();
  await save(to);
  await save(to);
  expect(paths()).toEqual(["/documents/Files", "/documents", "/documents"]);
  expect(asked[2]?.key).toBe(asked[1]?.key);
});

test("a file that can't be recorded is taken back, or the server would file it by itself after a day", async () => {
  fates = [undefined, "refused"];
  await save(open());
  await waitFor(() => expect(paths()).toEqual(["/documents/Files", "/documents", "/documents/Files/Discard"]));
  expect(asked[2]?.body).toEqual({ FileKey: asked[0]?.about?.FileKey });
  expect(screen.getAllByRole("status")[0]?.textContent).toContain("nothing was saved");
});
