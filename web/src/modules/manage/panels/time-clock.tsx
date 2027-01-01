// SPDX-License-Identifier: AGPL-3.0-or-later
// The time clock of who is signed in, from the menu at the person's letters, over any page (docs/pages/time-clock.md).
import type { PanelProps } from "../../../app/panels";
import { Panel } from "../../../ui/Panel";
import { OwnClock } from "../clock/OwnClock";

export default function TimeClockPanel({ onClose }: PanelProps<"time-clock">) {
  return (
    <Panel title="Time Clock" onClose={onClose}>
      <OwnClock />
    </Panel>
  );
}
