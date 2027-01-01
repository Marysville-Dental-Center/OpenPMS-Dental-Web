// SPDX-License-Identifier: AGPL-3.0-or-later
// Images on paper, by the browser: each on a sheet of its own, with a heading where one is wanted. Beside the page and not in it, so that it
// stays until the browser has read it, whatever the page shows meanwhile.
import styles from "./paper.module.css";

export interface PaperSheet {
  /** The lines above it: the first is the patient's name. */
  heading: readonly string[];
  picture: Blob;
  /** On paper that lies on its side. */
  isWide: boolean;
}

/** The last paper, until the browser is through with it. */
let clearLast = () => {};

/** Opens the browser's print window. Whether paper came out only a person knows. */
export async function putOnPaper(sheets: readonly PaperSheet[]): Promise<void> {
  clearLast();
  const paper = document.createElement("div");
  paper.dataset.paper = "";
  paper.className = styles.paper ?? "";
  const addresses: string[] = [];
  const pictures: HTMLImageElement[] = [];
  for (const { heading, picture, isWide } of sheets) {
    const sheet = document.createElement("section");
    sheet.className = [styles.sheet, isWide ? styles.across : styles.upright].join(" ");
    for (const line of heading) sheet.append(Object.assign(document.createElement("p"), { textContent: line }));
    const address = URL.createObjectURL(picture);
    addresses.push(address);
    const image = Object.assign(new Image(), { src: address, alt: "" });
    pictures.push(image);
    sheet.append(image);
    paper.append(sheet);
  }
  const clear = () => {
    window.removeEventListener("afterprint", clear);
    paper.remove();
    for (const address of addresses) URL.revokeObjectURL(address);
  };
  clearLast = clear;
  document.body.append(paper);
  try {
    // The browser doesn't wait for a picture that isn't there yet.
    await Promise.all(pictures.map((one) => one.decode()));
  } catch (error) {
    clear();
    throw error;
  }
  window.addEventListener("afterprint", clear);
  window.print();
}
