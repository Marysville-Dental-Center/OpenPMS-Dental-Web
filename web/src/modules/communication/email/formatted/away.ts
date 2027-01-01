// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures that a formatted message has on the web, for Show Images: which of them may be asked for, and the frame's own rule for these
// alone. They are fetched by the browser from whoever the sender named, so an address counts as written by somebody who wants more than that.

/** The web server's empty page for them, with a policy of its own (crates/web-server/src/page.rs, guard.rs). */
export const frameAddress = "/message-frame";

/** Names that lead somewhere within a building, or nowhere. */
const within = /(?:^|\.)(?:localhost|localdomain|local|lan|home|internal|intranet|corp|private|arpa|test|invalid)$/;
/** At least two parts, the last of them a word. So no address of numbers is one, in whatever way it was written: the browser has put it right. */
const publicName = /^(?:[a-z\d_-]+\.)+[a-z][a-z\d-]+$/;

/** The practice's own names: that of this page, and all that stand beside it. */
function isOwn(host: string, own: string): boolean {
  const above = own.replace(/^[^.]+\./, "");
  // "example.com" stands below "com", which is everybody's.
  const mine = above.includes(".") && publicName.test(own) ? above : own;
  return host === mine || host.endsWith(`.${mine}`);
}

/** Where a picture is asked for, or null: it isn't at a public address, or not with https. */
export function askedAt(source: string, own = location.hostname): URL | null {
  let url: URL;
  try {
    url = new URL(source, "https://none.invalid");
  } catch {
    return null;
  }
  const { protocol, port, username, password, hostname } = url;
  if (protocol !== "https:" || port || username || password) return null;
  return publicName.test(hostname) && !within.test(hostname) && !isOwn(hostname, own.toLowerCase()) ? url : null;
}

/**
 * What the frame may do, for just these pictures. The web server allows pictures from any place; this names the places, so that none of them can
 * send the browser on to another one.
 */
export function policyFor(pictures: readonly URL[]): string {
  const places = [...new Set(pictures.map(({ origin }) => origin))];
  return `default-src 'none'; img-src ${["blob:", ...places].join(" ")}; base-uri 'none'; form-action 'none'`;
}

/** Puts the policy into the empty page before anything of the message. False when it isn't that page, as with another version of the web server. */
export function closeFrame(doc: Document, policy: string): boolean {
  if (doc.title !== "E-mail" || doc.body.hasChildNodes()) return false;
  const rule = doc.createElement("meta");
  rule.httpEquiv = "Content-Security-Policy";
  rule.content = policy;
  doc.head.append(rule);
  return true;
}
