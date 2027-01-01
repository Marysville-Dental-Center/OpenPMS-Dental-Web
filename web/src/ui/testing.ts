// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: what every part and page is held to.
import axe from "axe-core";
import { expect } from "vitest";

/** Looks for faults of accessibility. Colors are checked elsewhere (tokens.test.ts), as there is no drawing here. */
export async function expectNoAxeFaults(element: Element = document.body): Promise<void> {
  const { violations } = await axe.run(element, {
    rules: {
      "color-contrast": { enabled: false },
      region: { enabled: false },
      "page-has-heading-one": { enabled: false },
    },
  });
  expect(violations.flatMap((fault) => fault.nodes.map((node) => `${fault.id}: ${fault.help}: ${node.html}`))).toEqual(
    [],
  );
}
