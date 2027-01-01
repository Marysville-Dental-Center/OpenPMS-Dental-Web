// SPDX-License-Identifier: AGPL-3.0-or-later
// What goes out with each save of a claim: the version that was read, a key, the screen that comes back; questions; and an answer that got lost.
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { newMemory, useApi } from "../../../app/data";
import { isCancelled } from "../../../app/questions";
import { isInDoubt, type Saved } from "../../../app/saving";
import { AskProvider } from "../../../ui/Dialog";
import { begin, closed } from "./making";
import { keepMaking, makingWith, useClaimSaves, useNewClaims } from "./saves";

interface Sent {
  name: string;
  query: string;
  body: Record<string, unknown> | undefined;
  etag: string | null;
  key: string | null;
  screen: string | null;
}
let sent: Sent[] = [];
/** One answer after the other; without one it is the claim. */
let answers: (() => Response)[] = [];
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const question = (code: string) =>
  json(409, {
    status: 409,
    code: "question",
    title: "Question",
    question: {
      code,
      text: `Made-up ${code}?`,
      choices: [
        { value: "Yes", label: "Do it" },
        { value: "No", label: "Leave it" },
      ],
    },
  });

beforeEach(() => {
  sent = [];
  answers = [];
  setSession({ SessionId: "s1", CsrfToken: "secret" } as never);
  vi.stubGlobal("fetch", async (address: string, { method = "GET", headers, body }: RequestInit = {}) => {
    const url = new URL(address, "http://x");
    if (method === "GET") return json(200, {});
    const of = new Headers(headers);
    sent.push({
      name: `${method} ${url.pathname.replace("/api/v1", "")}`,
      query: url.search,
      body: body ? JSON.parse(String(body)) : undefined,
      etag: of.get("If-Match"),
      key: of.get("Idempotency-Key"),
      screen: of.get("Openpms-Screen"),
    });
    return answers.shift()?.() ?? json(200, { ClaimNum: 14 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Saves = ReturnType<typeof useClaimSaves> & { ofNew: ReturnType<typeof useNewClaims> };
let saves: Saves | undefined;

/** Shows the claim, so that its saves have a screen to come back with. */
function Page() {
  useApi("getClaimEdit", { Path: { ClaimNum: 14 } });
  const ofNew = useNewClaims();
  const ofClaim = useClaimSaves({ ClaimNum: 14, ETag: '"c1"' });
  useEffect(() => {
    saves = { ...ofClaim, ofNew };
  }, [ofClaim, ofNew]);
  return null;
}

const current = (): Saves => {
  if (!saves) throw new Error("The page is not there.");
  return saves;
};

function start() {
  render(
    <QueryClientProvider client={newMemory()}>
      <AskProvider>
        <Page />
      </AskProvider>
    </QueryClientProvider>,
  );
  return {
    do: <T,>(what: (of: Saves) => Promise<T>): Promise<T> => act(() => what(current())),
    saves: current,
  };
}

test("each save with its version, its key and the claim that is on the screen", async () => {
  const page = start();
  await page.do((one) => one.save({ Claim: { ClaimNote: "Made up" } }));
  await page.do((one) => one.recalculate());
  await page.do((one) => one.resend(true));
  await page.do((one) => one.receive({ Mode: "ByProcedure", Procedures: [] }));
  await page.do((one) => one.remove());
  await page.do((one) => one.ofNew.cancel(14, '"c1"'));
  expect(sent.map(({ name }) => name)).toEqual([
    "POST /claims/14/Save",
    "POST /claims/14/Save",
    "POST /claims/14/Resend",
    "POST /claims/14/ReceivePayment",
    "POST /claims/14/Delete",
    "POST /claims/14/CancelNew",
  ]);
  expect(new Set(sent.map(({ etag }) => etag))).toEqual(new Set(['"c1"']));
  expect(new Set(sent.map(({ key }) => key)).size).toBe(6);
  expect(sent.every(({ key }) => key)).toBe(true);
  expect(sent[0]?.screen).toBe("getClaimEdit?ClaimNum=14");
  expect(sent[2]?.body).toEqual({ AsReplacement: true, Answers: {} });
  expect(sent[4]?.query).toBe("?Context=EditClaim");
});

test("those that name no version: sending, splitting, and the insurance payment until it is there", async () => {
  const page = start();
  await page.do((one) => one.send());
  await page.do((one) => one.split([11]));
  await page.do((one) => one.finalize(true));
  await page.do((one) => one.saveCheck(8, { CheckNum: "88213" }, '"p1"'));
  await page.do((one) => one.finish(8, true));
  await page.do((one) => one.dropCheck(8, '"p2"'));
  expect(sent.map(({ name, etag }) => [name, etag])).toEqual([
    ["POST /claims/Send", null],
    ["POST /claims/14/Split", null],
    ["POST /claimpayments/Batch", null],
    ["PUT /claimpayments/8", '"p1"'],
    ["POST /claimpayments/8/FinalizeDates", null],
    ["DELETE /claimpayments/8", '"p2"'],
  ]);
  expect(sent[0]?.body).toEqual({ ClaimNums: [14], Context: "EditClaim", Answers: {} });
  expect(sent[4]?.body).toEqual({ OnlyClaimNum: 14 });
});

test("a question is asked in the API's words, and the same is sent again with the answer", async () => {
  const page = start();
  answers = [() => question("zero_fee_procedures")];
  const Body = { PatNum: 1, ProcNums: [11], ClaimType: "P", Source: "Account" } as const;
  let saved: Saved<"createClaimsFromProcedures"> | undefined;
  act(() => {
    void page
      .saves()
      .ofNew.create({ ...Body, ProcNums: [11] })
      .then((one) => {
        saved = one;
      });
  });
  expect(await screen.findByText("Made-up zero_fee_procedures?")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Do it" }));
  await waitFor(() => expect(saved?.ok).toBe(true));
  expect(sent.map(({ body }) => body?.Answers)).toEqual([{}, { zero_fee_procedures: "Yes" }]);
});

test("somebody who says no gets no claim, and no fault is told", async () => {
  const page = start();
  const cancelled = { status: 409, code: "cancelled", title: "Cancelled" };
  answers = [() => question("zero_fee_procedures"), () => json(409, cancelled)];
  let saved: Saved<"createClaimsFromProcedures"> | undefined;
  act(() => {
    void page
      .saves()
      .ofNew.create({ PatNum: 1, ProcNums: [11], ClaimType: "P" })
      .then((one) => {
        saved = one;
      });
  });
  fireEvent.click(await screen.findByRole("button", { name: "Leave it" }));
  await waitFor(() => expect(saved).toBeDefined());
  expect(saved && !saved.ok && isCancelled(saved.error)).toBe(true);
});

test("a payment whose answer was lost is in doubt and is not sent again by itself; by hand it has the same key", async () => {
  const page = start();
  answers = [() => json(503, { status: 503, code: "save_in_doubt", title: "In doubt" })];
  const pay = () => page.do((one) => one.receive({ Mode: "ByTotal", InsPayAmt: 40, Procedures: [] }));
  const first = await pay();
  expect(first.ok).toBe(false);
  expect(!first.ok && isInDoubt(first.error)).toBe(true);
  expect(sent).toHaveLength(1);
  await pay();
  expect(sent[1]?.key).toBe(sent[0]?.key);
  await pay();
  expect(sent[2]?.key).not.toBe(sent[0]?.key);
});

test("what New Claim still has to do is known on the page of each of its claims, until that one is closed", () => {
  const memory = newMemory();
  const first = { PatNum: 1, ProcNums: [11], ClaimType: "P" as const };
  const making = begin(
    "Primary",
    first,
    { Claims: [{ ClaimNum: 14 }] },
    { dental: [], medical: undefined },
    {
      isCanada: false,
    },
  );
  keepMaking(memory, making);
  expect(makingWith(memory, 14)).toBe(making);
  expect(makingWith(memory, 15)).toBeUndefined();
  keepMaking(memory, closed(making, 14, { isSaved: true }));
  expect(makingWith(memory, 14)).toBeUndefined();
});
