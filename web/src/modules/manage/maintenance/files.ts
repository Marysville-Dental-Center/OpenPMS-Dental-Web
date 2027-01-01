// SPDX-License-Identifier: AGPL-3.0-or-later
// Files of an item: the picture of a step, and a file that is a result (MaintAttachments.cs). The name is given here, so that the same file
// sent again after a lost answer is the same one.
import type { Now } from "../../../app/clock";

const longest = 150;
const two = (number: number) => String(number).padStart(2, "0");

/** "20270112-091200_gauge.jpg", with the practice's time. */
export function nameOf(file: string, { day, minutes }: Now, isPicture: boolean): string {
  const last = file.split(/[\\/]/).at(-1) ?? "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: none of them may stand in the name of a file
  let name = last.replace(/[<>:"|?*\u0000-\u001f]/g, "_").trim() || "attachment";
  if (isPicture) name = name.replace(/[^\p{L}\p{Nd} ._-]/gu, "_");
  if (name.length > longest) {
    const end = /\.[^.]{1,19}$/.exec(name)?.[0] ?? "";
    name = name.slice(0, longest - end.length) + end;
  }
  const time = `${two(Math.floor(minutes / 60))}${two(minutes % 60)}00`;
  return `${day.replaceAll("-", "")}-${time}_${name}`;
}

const mostBytes = 20 * 1024 * 1024;
/** Whether it opens as a picture the API says. */
export function pictureFault({ name, size }: Pick<File, "name" | "size">): string | null {
  if (!/\.(jpe?g|png|bmp|gif)$/i.test(name)) return "Please choose a picture: a .jpg, .jpeg, .png, .bmp or .gif file.";
  if (size === 0) return "The file is empty.";
  return size > mostBytes ? "The picture is larger than 20 MB. Please choose a smaller one." : null;
}

/** As `uploadMaintFile` takes it. */
export async function formOf(file: Blob, FileName: string, Use: "StepPicture" | "Result"): Promise<FormData> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const Sha256 = Array.from(hash, (one) => one.toString(16).padStart(2, "0")).join("");
  const form = new FormData();
  form.append("About", new Blob([JSON.stringify({ Use, FileName, Sha256 })], { type: "application/json" }));
  form.append("File", file, FileName);
  return form;
}
