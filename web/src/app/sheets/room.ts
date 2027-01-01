// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes on paper of a text that needs more room than its field has, where the layout says that it doesn't grow, and the words for it.

/**
 * Whether the paper lets such a text grow all the same, and move what stands below, as `measure.ts` and crates/paper are to do. Until both do, it ends at the
 * foot of its field everywhere, and this is false. Then it becomes true, and goes with what stands here for false.
 */
const doTextsGrow: boolean = false;

/** Nothing can go further down there. */
const always: readonly (string | undefined)[] = [
  "LabelPatient",
  "LabelCarrier",
  "LabelReferral",
  "LabelAppointment",
  "DepositSlip",
];
/** On a sheet of this kind a text ends at the foot of its field, and what comes after isn't on the paper. */
export const endsAtFoot = (kind: string | undefined): boolean => !doTextsGrow || always.includes(kind);

const counted = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`);

/** In a list, for so many texts of a layout. */
export const markOf = (kind: string | undefined, texts: number): string =>
  endsAtFoot(kind)
    ? counted(texts, "text doesn't fit", "texts don't fit")
    : counted(texts, "text needs more room", "texts need more room");

/** Over the names of these texts, and of each how many lines. */
export const wordsOf = (kind: string | undefined): { title: string; about: string; of: (lines: number) => string } =>
  endsAtFoot(kind)
    ? {
        title: "Texts that don't fit",
        about: "Their place is too low, so their end isn't on the paper.",
        of: (lines) => counted(lines, "line is missing", "lines are missing"),
      }
    : {
        title: "Texts that need more room than they have",
        about: "On paper they grow, and push down what stands below.",
        of: (lines) => counted(lines, "line more than its place has", "lines more than its place has"),
      };
