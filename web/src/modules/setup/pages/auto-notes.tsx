// SPDX-License-Identifier: AGPL-3.0-or-later
// Auto notes, and the quick paste notes beside them.
import { useAddress } from "../../../app/address";
import { AutoNotes } from "../notes/AutoNotes";
import { QuickPaste } from "../notes/QuickPaste";
import { SetupFrame } from "../SetupFrame";

export default function NotesPage() {
  const [{ view }] = useAddress();
  return <SetupFrame>{view === "quick" ? <QuickPaste /> : <AutoNotes />}</SetupFrame>;
}
