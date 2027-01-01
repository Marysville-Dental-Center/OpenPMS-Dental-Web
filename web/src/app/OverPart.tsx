// SPDX-License-Identifier: AGPL-3.0-or-later
// A part over every page. It works for the staff alone: while the page is in a patient's hands, or the session has ended, it shows nothing, asks
// nothing, hears nothing and plays nothing, whether its code has just arrived or it has been going for hours. What somebody was doing in it is there
// again with the staff.
import { Activity, type ComponentType, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { currentSession, onSession } from "../api/client";
import { useHand } from "./hand";

function Begun({ say }: { say: (is: boolean) => void }) {
  useEffect(() => say(true), [say]);
  return null;
}

export function OverPart({ part: Part }: { part: ComponentType }) {
  const session = useSyncExternalStore(onSession, currentSession);
  const hand = useHand();
  /** From the moment on that the page is given to the patient, and until somebody of the staff has signed in. */
  const isOfStaff = session !== null && session.InHand !== true && hand === null;
  const [hasBegun, setBegun] = useState(false);
  if (!isOfStaff && !hasBegun) return null;
  return (
    <Activity mode={isOfStaff ? "visible" : "hidden"}>
      <Suspense>
        <Part />
        <Begun say={setBegun} />
      </Suspense>
    </Activity>
  );
}
