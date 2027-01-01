// SPDX-License-Identifier: AGPL-3.0-or-later
import { CodeSystems } from "../code-systems/CodeSystems";
import { SetupFrame } from "../SetupFrame";

export default function CodeSystemsPage() {
  return (
    <SetupFrame>
      <CodeSystems />
    </SetupFrame>
  );
}
