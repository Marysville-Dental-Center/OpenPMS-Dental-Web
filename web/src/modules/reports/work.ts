// SPDX-License-Identifier: AGPL-3.0-or-later
// Reports in whose list one works, each with columns, choices and a list of its own. All others look alike (ReportView.tsx).
import type { ComponentType, ReactNode } from "react";
import { birthdays } from "./Birthdays";
import { claims } from "./ClaimsList";
import type { Choices, Definition } from "./choices";
import { treatmentFinder } from "./FinderList";
import type { Sheet } from "./file";
import type { Names } from "./names";
import { overcharged } from "./OverchargedList";
import { ehrPatients, patientsRaw } from "./own-lists";
import { unfinalized } from "./PaymentsList";
import { notBilled } from "./ProcsList";
import { routingSlips } from "./RoutingSlips";
import type { Running } from "./run";
import { udsPlus } from "./UdsPlus";

export interface FiltersProps {
  choices: Choices;
  take: (choices: Choices, how?: { replace?: boolean }) => void;
  running: Running;
  names: Names;
}

export interface ListProps {
  title: string;
  /** Its first table, as the grid shows it. */
  sheet: Sheet;
  running: Running;
  names: Names;
}

/** What one can do with the whole report, beside Choices. */
export interface ActionsProps {
  running: Running;
}

export interface Work {
  /** The names one can choose from, where they are fewer than in other reports. */
  useNames?: (names: Names) => Names;
  useSheets?: (running: Running, definition: Definition, names: Names) => readonly Sheet[];
  /** In place of the period and of what the run took. */
  Filters?: ComponentType<FiltersProps>;
  /** Left out: as every report has it. */
  List?: ComponentType<ListProps>;
  Actions?: ComponentType<ActionsProps>;
  /** What is printed isn't the list. */
  usePrinting?: (running: Running) => { print: () => void; paper: ReactNode };
}

export const works: Readonly<Record<string, Work>> = {
  OutstandingInsClaims: claims,
  DynamicPayPlanOvercharged: overcharged,
  ProcsNotBilled: notBilled,
  UnfinalizedInsPay: unfinalized,
  RoutingSlips: routingSlips,
  PatientsRaw: patientsRaw,
  EhrPatientList: ehrPatients,
  UdsPlus: udsPlus,
  Birthdays: birthdays,
  TreatmentFinder: treatmentFinder,
};
