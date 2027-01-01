// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Patient, as the pages open it. The panel itself has the list, which is a large part.
import { Button } from "../ui/Button";
import { PanelLater, panelCode } from "./PanelLater";
import { useSidePanel } from "./panel";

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

/**
 * Beside a PatientField, which finds active patients only: the whole search, with inactive, archived and deceased ones. It opens over the form,
 * and what was typed there stays.
 */
export function AskPatient({ onSelect }: { onSelect: (PatNum: number) => void }) {
  const { open } = useSidePanel();
  const ask = () =>
    void open(<SelectPatient onlyAsks onSelect={onSelect} />, { name: "who", comesBack: true, keepsPage: true });
  return <Button onPress={ask}>Select Patient</Button>;
}

/** Once the first page stands, so that it is there before somebody wants it. Without an answer now it is asked for again when it is opened. */
export const loadSelectPatient = (): void => void load().catch(() => {});
