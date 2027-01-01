// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads a file of XML. The web server tells the browser to take no plain text as markup (`require-trusted-types-for`), and the browser's reader of XML is under
// that rule too, though what it makes is never shown and runs nothing. So this one place vouches for it, and gives nobody else what it vouched for.

interface Vouching {
  createPolicy: (
    name: string,
    rules: { createHTML: (text: string) => string },
  ) => { createHTML: (text: string) => string };
}
const vouching = (globalThis as { trustedTypes?: Vouching }).trustedTypes?.createPolicy("read-xml", {
  createHTML: (text) => text,
});

/** The outermost element, or nothing when it is no whole XML. */
export function rootOf(text: string): Element | null {
  const bare = text.replace(/^\uFEFF/, "");
  const read = new DOMParser().parseFromString(vouching?.createHTML(bare) ?? bare, "application/xml");
  // Of a file that ends too soon the browser gives what it has, with this in it.
  return read.getElementsByTagName("parsererror").length > 0 ? null : read.documentElement;
}
