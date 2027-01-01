// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { asapSlotsIn, asapSlotText, blockoutsIn } from "./hours";

test("a slot that is offered to the ASAP list stands in its operatory, and is no blockout that one could change", () => {
  const operatory = { OperatoryNum: 4 } as Parameters<typeof asapSlotsIn>[0];
  const [slot, blockout] = ["WebSchedASAP", "Blockout"].map((SchedType, at) => ({
    ScheduleNum: at + 1,
    SchedType,
    OperatoryNums: [4],
    Note: at === 0 ? "Sample" : "",
  })) as unknown as Parameters<typeof asapSlotsIn>[1];
  const all = [slot, blockout].flatMap((one) => one ?? []);
  expect(asapSlotsIn(operatory, all)).toEqual([slot]);
  expect(blockoutsIn(operatory, all)).toEqual([blockout]);
  expect(asapSlotsIn({ ...operatory, OperatoryNum: 5 }, all)).toEqual([]);
  expect(all.map(asapSlotText)[0]).toBe("Online Scheduling ASAP Slot\nSample");
});
