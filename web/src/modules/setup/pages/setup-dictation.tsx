// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictation Setup. docs/pages/setup-dictation.md.
import { Dictation } from "../dictation/Dictation";
import { SetupFrame } from "../SetupFrame";

export default function SetupDictationPage() {
  return (
    <SetupFrame>
      <Dictation />
    </SetupFrame>
  );
}
