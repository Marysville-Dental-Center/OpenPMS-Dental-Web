// SPDX-License-Identifier: AGPL-3.0-or-later
// A page of another company, in a window of its own. Its address may be a sign-in that counts once: it goes into that window and stays
// nowhere here.

/** At the click itself, as browsers want it. `null`: this browser doesn't let the page open one. */
export function openWindow(): globalThis.Window | null {
  const opened = window.open("", "_blank", "popup,width=1100,height=800");
  // The other page gets no way back to this one.
  if (opened) opened.opener = null;
  return opened;
}

/** False when it isn't an address that a browser shows safely. Then the window closes again. */
export function showThere(opened: globalThis.Window, address: string): boolean {
  if (!URL.canParse(address) || new URL(address).protocol !== "https:") {
    opened.close();
    return false;
  }
  opened.location.replace(address);
  return true;
}

export const blockedWords =
  "This browser doesn't let the page open a window. Allow pop-ups for this address, and try it again.";
