// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test, vi } from "vitest";

test("a browser that takes no plain text as markup, as the web server tells it to, reads a file too", async () => {
  class Vouched {
    constructor(readonly text: string) {}
  }
  const Reader = DOMParser;
  vi.stubGlobal("trustedTypes", {
    createPolicy: (_: string, { createHTML }: { createHTML: (text: string) => string }) => ({
      createHTML: (text: string) => new Vouched(createHTML(text)),
    }),
  });
  vi.stubGlobal(
    "DOMParser",
    class {
      parseFromString(given: unknown, type: DOMParserSupportedType) {
        if (!(given instanceof Vouched)) throw new TypeError("This document requires 'TrustedHTML' assignment.");
        return new Reader().parseFromString(given.text, type);
      }
    },
  );
  expect(() => new DOMParser().parseFromString("<a/>", "application/xml")).toThrow(/TrustedHTML/);
  const { fromXml } = await import("./file");
  const form = "<EFormDef><FormType>Consent</FormType><Description>Made-up consent</Description></EFormDef>";
  expect(fromXml(form)).toMatchObject({ def: { Description: "Made-up consent" } });
  vi.unstubAllGlobals();
});
