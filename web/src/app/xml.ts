// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads XML: files of the Windows app, and the text of an e-mail, whose tags must all have their ends. The web server tells the browser to take no plain text as
// markup (`require-trusted-types-for`, docs/design.md, section 15), and the browser's reader of XML is under that rule too, though what it makes is never shown
// and runs nothing. So this one place vouches for it. What it vouched for stays here: others get the elements that were read, to take words and numbers
// from, and never to put them into the page.

interface Vouching {
  createPolicy: (
    name: string,
    rules: { createHTML: (text: string) => string },
  ) => { createHTML: (text: string) => string };
}
const vouching = (globalThis as { trustedTypes?: Vouching }).trustedTypes?.createPolicy("read-xml", {
  createHTML: (text) => text,
});

/**
 * The outermost element, or nothing when it is no whole XML. Nothing either for one with a document type: none of the files that are read here has one,
 * and with its entities a few lines can be made to stand for more words than the browser has room for.
 */
export function rootOf(text: string): Element | null {
  const bare = text.replace(/^\uFEFF/, "");
  if (/<!DOCTYPE/i.test(bare)) return null;
  const read = new DOMParser().parseFromString(vouching?.createHTML(bare) ?? bare, "application/xml");
  // Of a file that ends too soon the browser gives what it has, with this in it.
  return read.getElementsByTagName("parsererror").length > 0 ? null : read.documentElement;
}

/** Whether each tag in the text of an e-mail has its end. A lone "&" is no fault, and "&<" and "&>" are the signs themselves. */
export const areTagsClosed = (body: string): boolean =>
  rootOf(`<body>${body.replaceAll("&", "&amp;").replaceAll("&amp;<", "&lt;").replaceAll("&amp;>", "&gt;")}</body>`) !==
  null;
