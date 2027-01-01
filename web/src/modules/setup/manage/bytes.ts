// SPDX-License-Identifier: AGPL-3.0-or-later
// A file from this computer, as the server takes it.
import type { Operations } from "../../../api/types";

export async function base64Of(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}

/** As `uploadEmailAttach` takes it. */
export async function attachForm(file: File): Promise<Operations["uploadEmailAttach"]["Body"]> {
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const Sha256 = Array.from(sum, (one) => one.toString(16).padStart(2, "0")).join("");
  const attach = { DisplayedFileName: file.name.slice(-255), FileKey: crypto.randomUUID(), Sha256 };
  const form = new FormData();
  form.append("Attach", new Blob([JSON.stringify(attach)], { type: "application/json" }));
  form.append("File", file);
  return form;
}

/** Gives the browser a file of the server to keep. Nothing when it went well, otherwise what went wrong. */
export async function download(read: () => Promise<{ data: unknown }>, name: string): Promise<unknown> {
  try {
    const { data } = await read();
    const address = URL.createObjectURL(data as Blob);
    const link = document.createElement("a");
    link.href = address;
    link.download = name.replace(/[\\/:*?"<>|]/g, "-");
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
    return null;
  } catch (error) {
    return error;
  }
}
