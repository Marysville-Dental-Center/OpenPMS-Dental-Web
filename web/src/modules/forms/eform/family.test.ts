// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { familyOf, summaryOf } from "./family";

const jon = { PatNum: 911, FName: "Jon", LName: "Demo", MiddleI: "Q", Preferred: "Jonny" };
const plan = { InsSubNum: 12, PlanNum: 3, CarrierName: "Invented Dental", SubscriberName: jon, SubscriberID: "A-1" };
const waiting = { InsPendingNum: 5, PatNum: 912, PatNumSubscriber: 911, CarrierName: "Test Plan", SubscriberName: jon };

test("only what the program's own windows show a patient", () => {
  const family = familyOf({
    PatNum: 912,
    Family: [jon],
    InsSubs: [
      { ...plan, IsPlanGone: false, IsPlanHidden: false },
      { ...plan, InsSubNum: 13, IsPlanGone: true, IsPlanHidden: false },
      { ...plan, InsSubNum: 14, IsPlanGone: false, IsPlanHidden: true },
    ],
    InsPendings: [
      { ...waiting, SubscriberID: "TD-88" },
      { ...waiting, InsPendingNum: 6, PatNum: 913, SubscriberID: "td 88" },
    ],
  } as never);
  expect(family).toStrictEqual({
    people: [{ PatNum: 911, name: "Jon Demo" }],
    insurances: [
      {
        value: "InsSubNum:12",
        carrier: "Invented Dental",
        subscriber: "Jon Demo",
        SubscriberID: "A-1",
        isPending: false,
      },
      {
        value: "InsPendingNum:5",
        carrier: "Test Plan",
        subscriber: "Jon Demo",
        SubscriberID: "TD-88",
        isPending: true,
      },
    ],
  });
  expect(family.insurances.map(summaryOf)).toEqual([
    "Invented Dental (subscriber: Jon Demo)",
    "Test Plan (subscriber: Jon Demo) (pending)",
  ]);
});
