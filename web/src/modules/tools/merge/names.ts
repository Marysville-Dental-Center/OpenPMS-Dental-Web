// SPDX-License-Identifier: AGPL-3.0-or-later
// The merges in their order: those of the old menu, then those that stood in a list of their own.
export const mergeKinds = [
  ["billing-types", "Billing Types"],
  ["discount-plans", "Discount Plans"],
  ["image-categories", "Image Categories"],
  ["medications", "Medications"],
  ["patients", "Patients"],
  ["providers", "Providers"],
  ["referrals", "Referrals"],
  ["allergies", "Allergies"],
  ["carriers", "Carriers"],
  ["employers", "Employers"],
  ["insurance-plans", "Insurance Plans"],
  ["problems", "Problems"],
] as const;
export type MergeKind = (typeof mergeKinds)[number][0];

export const isMergeKind = (word: string | undefined): word is MergeKind => mergeKinds.some(([kind]) => kind === word);
