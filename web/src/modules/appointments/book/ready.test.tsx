// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import type { Period } from "./answers";
import { ReadyPeriod, useReadyLine } from "./ready";

const Line = ({ PatNum }: { PatNum: number }) => <p>{useReadyLine(PatNum) ?? "nothing"}</p>;
const period = { ReadyComparisons: [{ PatNum: 912, Count: 3 }] } as unknown as Period;

test("the card counts the ready ones of its own patient, and says nothing for anybody else or without the part", () => {
  const says = (PatNum: number, value?: Period) =>
    render(
      <ReadyPeriod value={value}>
        <Line PatNum={PatNum} />
      </ReadyPeriod>,
    ).container.textContent;
  expect(says(912, period)).toBe("Before and after: 3 ready");
  expect(says(913, period)).toBe("nothing");
  expect(says(912, {} as Period)).toBe("nothing");
  expect(says(912)).toBe("nothing");
});
