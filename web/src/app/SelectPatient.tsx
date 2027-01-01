// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Patient, as the pages open it. The panel itself comes a moment after the frame, as its list is a large part: nobody waits for it before
// the first page stands, and it is there before somebody has read that page.
import { CatchBoundary } from "@tanstack/react-router";
import { Suspense } from "react";
import { Panel } from "../ui/Panel";
import { Loading } from "../ui/States";
import { Parts } from "./built";
import { useSidePanel } from "./panel";
import { Wrong } from "./Wrong";

export interface SelectPatientProps {
  /** What becomes of the patient that is chosen. Without it, it is the one of all pages from then on. */
  onSelect?: (PatNum: number) => void;
}

const load = () => import("./SelectPatientPanel");
const parts = new Parts<SelectPatientProps>({ "SelectPatientPanel.tsx": load });

/** Once the first page stands. Without an answer now it is asked for again when somebody opens it. */
export const loadSelectPatient = (): void => void load().catch(() => {});

export function SelectPatient(props: SelectPatientProps) {
  const { close } = useSidePanel();
  const Part = parts.get("SelectPatientPanel");
  return (
    Part && (
      <CatchBoundary getResetKey={() => "select"} errorComponent={Wrong}>
        <Suspense
          fallback={
            <Panel title="Select Patient" onClose={close}>
              <Loading />
            </Panel>
          }
        >
          <Part {...props} />
        </Suspense>
      </CatchBoundary>
    )
  );
}
