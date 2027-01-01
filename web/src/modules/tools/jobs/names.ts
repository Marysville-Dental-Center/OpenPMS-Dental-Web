// SPDX-License-Identifier: AGPL-3.0-or-later
// The small jobs by the word in their address, as the old menu entries lead to them.
export const jobNames = [
  ["close-payment-plans", "Close Payment Plans"],
  ["family-balancer", "Family Balancer"],
  ["move-subscribers", "Move Subscribers"],
  ["patient-status-setter", "Patient Status Setter"],
  ["procedure-lock-tool", "Procedure Lock Tool"],
  ["telephone-numbers", "Telephone Numbers"],
] as const;
export type JobName = (typeof jobNames)[number][0];
