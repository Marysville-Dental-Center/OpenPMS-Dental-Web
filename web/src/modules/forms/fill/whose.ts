// SPDX-License-Identifier: AGPL-3.0-or-later
// Whose signature a box is for. The API knows the practice's boxes, and nothing else tells one from another: a layout says it only in the words at the box.
// So an escort's or a later visit's box is known by its label, and where no label says anything, the staff reads which boxes are signed and which are empty.

export interface SignatureBox {
  key: string;
  label: string;
  isSigned: boolean;
  isOfPractice: boolean;
}

/** They sign for themselves, and never for the patient. */
const others = /\b(escort|driver|companion|accompany\w*|witness|interpreter|translator)/i;
/** Signed at another visit than today's. */
const later =
  /\b(second|2nd|third|3rd|try[- ]?in|delivery|follow[- ]?up|(next|later|final) (visit|appointment)|(visit|appointment) (2|3|two|three))\b/i;
/** A parent or a guardian signs in the patient's place. */
const patient = /\b(patient|parent|guardian|responsible|representative|self)/i;
const staff = /\b(doctor|dr|dentist|provider|hygienist|assistant|surgeon|staff|office|practice)\b/i;

const isOther = ({ label, isOfPractice }: SignatureBox): boolean =>
  isOfPractice || others.test(label) || later.test(label) || (staff.test(label) && !patient.test(label));

/**
 * Where the patient is to sign, when neither they nor a parent or guardian has: the first of those boxes. `null`: signed, or there is no such box. Boxes
 * whose label names the patient count alone; only when there are none do those without a telling label count.
 */
export function patientsEmptyBox(boxes: readonly SignatureBox[]): string | null {
  const own = boxes.filter((one) => !isOther(one));
  const named = own.filter(({ label }) => patient.test(label));
  const counted = named.length > 0 ? named : own;
  return counted.some(({ isSigned }) => isSigned) ? null : (counted[0]?.key ?? null);
}

/** "Signed: Patient's signature. Empty: Escort's signature." Nothing is called signed without saying where. Nothing when no box is empty. */
export function boxWords(boxes: readonly SignatureBox[]): string {
  if (boxes.every(({ isSigned }) => isSigned)) return "";
  const count = new Map<string, number>();
  const named = boxes.map(({ label, isSigned }) => {
    const number = (count.get(label) ?? 0) + 1;
    count.set(label, number);
    return { label, number, isSigned };
  });
  const list = (isSigned: boolean) =>
    named
      .filter((one) => one.isSigned === isSigned)
      .map(({ label, number }) => ((count.get(label) ?? 0) > 1 ? `${label} (box ${number})` : label))
      .join(", ");
  return [["Signed", list(true)] as const, ["Empty", list(false)] as const]
    .filter(([, names]) => names)
    .map(([word, names]) => `${word}: ${names}.`)
    .join(" ");
}
