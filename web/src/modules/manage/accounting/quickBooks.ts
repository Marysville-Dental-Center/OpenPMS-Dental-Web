// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of QuickBooks Online Setup: the address to which Intuit sends the browser back, and what stands in it (QboRedirectRules,
// QboRedirectParser).
export type Environment = "Production" | "Sandbox";

const isLocal = (host: string) => ["localhost", "127.0.0.1", "[::1]"].includes(host);
const urlOf = (text: string): URL | null => {
  try {
    return new URL(text.trim());
  } catch {
    return null;
  }
};

/** Why Intuit wouldn't take it; `null`: it can be used with the keys of this environment. */
export function redirectFault(environment: Environment, text: string): string | null {
  if (!text.trim()) return "Enter the redirect URI registered for your Intuit app.";
  const url = urlOf(text);
  if (!url || !["http:", "https:"].includes(url.protocol) || !url.hostname)
    return "The redirect URI must be a full address that starts with https:// (or http://localhost for sandbox keys).";
  if (text.includes("#")) return "The redirect URI can't contain '#'.";
  if (url.username || url.password) return "The redirect URI can't contain a user name or password.";
  const isSecure = url.protocol === "https:";
  if (environment === "Production") {
    const isNumber = /^\d+(\.\d+){3}$/.test(url.hostname) || url.hostname.startsWith("[");
    return !isSecure || isNumber || url.hostname === "localhost" || url.hostname.endsWith(".localhost")
      ? "Intuit only accepts HTTPS redirect addresses for production keys."
      : null;
  }
  if (isSecure) return null;
  if (!isLocal(url.hostname)) return "Use an https:// address, or http://localhost:<port>/<path> with sandbox keys.";
  return url.search ? "A localhost redirect URI can't have a query string." : null;
}
export const portFault = (text: string): string | null =>
  !text.trim() || (/^\d{1,5}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 65_535)
    ? null
    : "The relay port must be a number from 1 to 65535, or blank.";

export interface SentBack {
  State: string;
  Code?: string;
  RealmID?: string;
  Error?: string;
}
/** What the address says at which the browser ended, whole or only what follows its "?". */
export function readSentBack(text: string, state: string): SentBack | { fault: string } {
  const query = text
    .trim()
    .replace(/^[^?]*\?/, "")
    .replace(/#.*$/, "");
  const found = new URLSearchParams(query);
  const [Code, RealmID, State, Refused] = ["code", "realmId", "state", "error"].map((name) => found.get(name)?.trim());
  if (!Code && !Refused)
    return { fault: "The address has no authorization code. Copy the full address from the browser's address bar." };
  if (State !== state)
    return {
      fault: "This address belongs to another attempt. Open Intuit's page from here, and copy the address after it.",
    };
  if (Refused) return { State, Error: Refused.slice(0, 200) };
  if (!RealmID || !/^[A-Za-z0-9]{1,64}$/.test(RealmID))
    return {
      fault: "The address has no valid company ID (realmId). Copy the full address from the browser's address bar.",
    };
  return { State, Code: Code ?? "", RealmID };
}

/** The only page that is opened from here. */
export function isIntuitPage(address: string): boolean {
  const url = urlOf(address);
  return url?.protocol === "https:" && (url.hostname === "intuit.com" || url.hostname.endsWith(".intuit.com"));
}
