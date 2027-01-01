// SPDX-License-Identifier: AGPL-3.0-or-later
// The Chart for the made-up web server (dev/world.mjs).
import { File, patterns, refuse } from "../../../../dev/world.mjs";
import { chartAnswers, chartLists } from "./chart.mjs";

export const lists = chartLists;
export const rights = [
  "AdjustmentCreate",
  "ChartModule",
  "ChartViewsEdit",
  "ClaimSentEdit",
  "GroupNoteEditSigned",
  "InsWriteOffEdit",
  "ProcComplCreate",
  "ProcCompleteEdit",
  "ProcCompleteEditMisc",
  "ProcCompleteNote",
  "ProcCompleteStatusEdit",
  "ProcDelete",
  "ProcEditShowFee",
  "ProcExistingEdit",
  "ProcTPEditFee",
  "ProcedureNoteFull",
  "ProcedureNoteUser",
  "Setup",
];
export const features = [["/procedurelogs", "NewProcedureDefaults"]];
export const without = { "Fran Dummy": ["ChartViewsEdit", "GroupNoteEditSigned", "ProcedureNoteFull", "Setup"] };
export const looks = [
  "/patients/912/chart",
  "/patients/901/chart",
  "/patients/904/chart",
  "/patients/905/chart",
  "/patients/911/chart",
  "/patients/920/chart",
  "/patients/920/chart/teeth",
  "/patients/930/chart",
  "/patients/935/chart",
];

export const begin = ({ patients, today, change }) =>
  patterns(chartAnswers(patients, refuse, (type, bytes) => new File(type, bytes), change, today));
