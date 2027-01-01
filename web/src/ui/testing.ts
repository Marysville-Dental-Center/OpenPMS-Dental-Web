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

/**
 * Nothing has a size in the tests, so a grid would draw no rows. This makes each grid 600 pixels high and anything in it a row's height.
 * Call it once, above the tests.
 */
export function giveSizes(): void {
  const give = (name: string, size: (element: HTMLElement) => number) =>
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement) {
        return size(this);
      },
    });
  const height = (element: HTMLElement) => (/grid$/.test(element.getAttribute("role") ?? "") ? 600 : 24);
  for (const name of ["offsetWidth", "clientWidth"]) give(name, () => 800);
  for (const name of ["offsetHeight", "clientHeight"]) give(name, height);
}
