// SPDX-License-Identifier: AGPL-3.0-or-later
// A part over every page. Its code may arrive when the session has ended, as the page stays under the cover then: it begins only for somebody who
// is signed in. One that has begun stays as it is.
import { type ComponentType, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { currentSession, onSession } from "../api/client";

function Begun({ say }: { say: (is: boolean) => void }) {
  useEffect(() => say(true), [say]);
  return null;
}

export function OverPart({ part: Part }: { part: ComponentType }) {
  const isSignedIn = useSyncExternalStore(onSession, currentSession) !== null;
  const [hasBegun, setBegun] = useState(false);
  if (!isSignedIn && !hasBegun) return null;
  return (
    <Suspense>
      <Part />
      <Begun say={setBegun} />
    </Suspense>
  );
}
