// SPDX-License-Identifier: AGPL-3.0-or-later
// Overview for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { lists, overviewAnswers } from "./overview.mjs";

export { lists };
export const rights = ["AccountModule", "AdjustmentCreate", "PaymentCreate"];
export const looks = [
  "/patients/912/overview",
  "/patients/1204/overview",
  "/patients/105/overview",
  "/patients/917/overview",
];

export const begin = ({ patients }) => patterns(overviewAnswers(patients, refuse));
