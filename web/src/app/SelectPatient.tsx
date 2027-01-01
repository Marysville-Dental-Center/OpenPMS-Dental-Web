// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Patient, as the pages open it. The panel itself has the list, which is a large part.
import { PanelLater, panelCode } from "./PanelLater";

export interface SelectPatientProps {
  /** What becomes of the patient that is chosen. Without it, it is the one of all pages from then on. */
  onSelect?: (PatNum: number) => void;
  /** Only asks who: for a referral source, a provider's own record. The patient of the pages stays, and nobody new is added here. Wants `onSelect`. */
  onlyAsks?: boolean;
}

const load = () => import("./SelectPatientPanel");
const code = panelCode<SelectPatientProps>(load);
export const SelectPatient = (props: SelectPatientProps) => (
  <PanelLater title="Select Patient" code={code} inputs={props} />
);

/** Once the first page stands, so that it is there before somebody wants it. Without an answer now it is asked for again when it is opened. */
export const loadSelectPatient = (): void => void load().catch(() => {});
