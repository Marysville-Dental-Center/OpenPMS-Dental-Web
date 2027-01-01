// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { notMarked, warnedOf } from "./print";
import type { Claim } from "./waiting";

const claim = (ClaimNum: number) =>
  ({ ClaimNum, PatName: "Demo, Ines", DateService: "2026-12-30", CarrierName: "Sample Insurance" }) as Claim;
const failed = (ClaimNum: number, MayBeWithPayer: boolean) =>
  ({ ClaimNum, Parts: [{ State: "Failed", MayBeWithPayer }] }) as unknown as Schemas["ClearinghouseDelivery"];

test("only what may be with the payer is asked about, and only of these claims", () => {
  const all = [failed(1, true), failed(2, false), failed(9, true)];
  expect(warnedOf([claim(1), claim(2), claim(3)], all)).toEqual([
    { ClaimNum: 1, text: "This claim may already be with the payer. Ask the payer before you send it again." },
  ]);
});

test("a claim that is printed and not marked is named, with the reason and what not to do", () => {
  const text = notMarked([{ claim: claim(1), fault: "Its attachments are not finished." }]);
  expect(text).toContain("Demo, Ines, 12/30/2026, Sample Insurance. Its attachments are not finished.");
  expect(text).toContain("Do not send it electronically as well.");
});
