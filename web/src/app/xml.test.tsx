// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, expect, test, vi } from "vitest";
import { areTagsClosed, rootOf } from "./xml";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("the outermost element of what is whole, and nothing of anything else", () => {
  expect(rootOf('\uFEFF<?xml version="1.0"?><One><Two>a &amp; b</Two></One>')?.textContent).toBe("a & b");
  // Cut off, no XML at all, and nothing.
  for (const text of ["<One><Two>a</Two>", "One", ""]) expect(rootOf(text)).toBeNull();
});

test("what has a document type isn't read at all", () => {
  const entities = '<!DOCTYPE One [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]>';
  for (const type of ["<!DOCTYPE One>", entities, '<!DOCTYPE One SYSTEM "made-up.dtd">'])
    expect(rootOf(`<?xml version="1.0"?>\n<!-- made up -->${type}<One>&amp;</One>`)).toBeNull();
  // As words they are no document type.
  expect(rootOf("<One>&lt;!DOCTYPE html&gt;</One>")?.textContent).toBe("<!DOCTYPE html>");
});

test("the tags of an e-mail", () => {
  expect(areTagsClosed('<b>Hello</b> & <br></br> &< 5 &> 4 <span style="color:red">x</span>')).toBe(true);
  for (const wrong of ["Hello<br/>you", "<br />", "<b>one</b><br/>"]) expect(areTagsClosed(wrong)).toBe(false);
  for (const right of [
    "<b>one <b>two</b> three</b>",
    "<b>one<br/>two</b>",
    '{|\n!Width="100"|Day\n|-\n|One<br/>two\n|}',
  ])
    expect(areTagsClosed(right)).toBe(true);
  expect(areTagsClosed("<b>Hello")).toBe(false);
  expect(areTagsClosed("<b><i>Hello</b></i>")).toBe(false);
});

test("where the browser takes no plain text, it gets what was vouched for, under the name that the web server allows", async () => {
  class Vouched {
    constructor(readonly text: string) {}
  }
  const names: string[] = [];
  const Real = DOMParser;
  vi.stubGlobal("trustedTypes", {
    createPolicy: (name: string, rules: { createHTML: (text: string) => string }) => {
      names.push(name);
      return { createHTML: (text: string) => new Vouched(rules.createHTML(text)) };
    },
  });
  vi.stubGlobal(
    "DOMParser",
    class {
      parseFromString(given: unknown, type: DOMParserSupportedType) {
        if (!(given instanceof Vouched)) throw new TypeError("This document requires 'TrustedHTML' assignment.");
        return new Real().parseFromString(given.text, type);
      }
    },
  );
  vi.resetModules();
  const fresh = await import("./xml");
  expect(fresh.rootOf("<One/>")?.nodeName).toBe("One");
  expect(names).toEqual(["read-xml"]);
});
