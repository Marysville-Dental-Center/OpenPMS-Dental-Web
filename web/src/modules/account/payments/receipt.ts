// SPDX-License-Identifier: AGPL-3.0-or-later
// The receipt of a card payment on a strip of paper 3 inches wide, as a PDF: its text line by line, in letters of one width.

import type { Operations } from "../../../api/types";
import { inch, linesOn, type Paper, textPdf } from "../text-pdf";

/** 3 inches wide, and as long as the receipt. */
const strip: Paper = { width: 3 * inch, margin: 0.25 * inch, size: 8, lineHeight: 0.181 * inch };

export const receiptLines = (receipt: string): readonly string[] => linesOn(receipt, strip);
export const receiptPdf = (receipt: string): Blob => textPdf(receiptLines(receipt), strip);

export const receiptName = "Receipt.pdf";

/** As `uploadEmailAttach` takes it. */
export async function receiptForm(receipt: string): Promise<Operations["uploadEmailAttach"]["Body"]> {
  const file = receiptPdf(receipt);
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const Sha256 = Array.from(sum, (one) => one.toString(16).padStart(2, "0")).join("");
  const attach = { DisplayedFileName: receiptName, FileKey: crypto.randomUUID(), Sha256 };
  const form = new FormData();
  form.append("Attach", new Blob([JSON.stringify(attach)], { type: "application/json" }));
  form.append("File", new File([file], receiptName, { type: "application/pdf" }));
  return form;
}
