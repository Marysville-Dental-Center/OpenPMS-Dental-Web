// SPDX-License-Identifier: AGPL-3.0-or-later
// What the web server says with each page and file, read from its source, so that it is never another policy. Whoever serves the page here takes it from here:
// the look, the development server, and the trial of the image viewer.
import { readFileSync } from "node:fs";

const source = new URL("../../crates/web-server/src/guard.rs", import.meta.url);

function headersIn(...lists) {
  const text = readFileSync(source, "utf8");
  const policy = /const POLICY: &str = "((?:[^"\\]|\\[\s\S])*)"/.exec(text)?.[1].replace(/\\\r?\n\s*/g, "");
  const listed = (name) => {
    const list = new RegExp(`const ${name}:[^=]*= \\[([\\s\\S]*?)\\n\\];`).exec(text)?.[1] ?? "";
    return [...list.matchAll(/\(\s*"([\w-]+)",\s*(?:"([^"]*)"|POLICY),?\s*\)/g)].map(([, name, value]) => [
      name,
      value ?? policy,
    ]);
  };
  const all = lists.map(listed);
  if (!policy || all.some((one) => one.length < 5))
    throw new Error("The headers of the web server aren't where they were: crates/web-server/src/guard.rs");
  return Object.fromEntries(all.flat());
}

export const headersOfServer = () => headersIn("ALWAYS");

/** The empty page for the pictures that an e-mail has on the web: it has some headers of its own. */
export function frameOfServer() {
  const text = readFileSync(new URL("page.rs", source), "utf8");
  const [address, page] = ["FRAME", "FRAME_PAGE"].map(
    (name) => new RegExp(`const ${name}: &str = ("(?:[^"\\\\]|\\\\.)*");`).exec(text)?.[1],
  );
  if (!address || !page) throw new Error("The page for the pictures of an e-mail isn't where it was: page.rs");
  return { address: JSON.parse(address), page: JSON.parse(page), headers: headersIn("ALWAYS", "FRAME") };
}

/**
 * For the development server, which writes scripts and styles into the page itself, so that the whole policy would stop it: the part that says which text a page
 * may read as markup, and who vouches for it.
 */
export function headersOfDevelopment() {
  const rules = (headersOfServer()["content-security-policy"] ?? "").split("; ");
  const own = rules.filter((rule) => /^(require-)?trusted-types/.test(rule));
  if (own.length !== 2) throw new Error("The web server's policy has no rules for markup any more");
  // A file that one has just changed is read once more there, and vouches again under the same name.
  const again = own.map((rule) => (rule.startsWith("trusted-types") ? `${rule} 'allow-duplicates'` : rule));
  return { "content-security-policy": again.join("; ") };
}
