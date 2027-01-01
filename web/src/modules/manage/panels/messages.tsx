// SPDX-License-Identifier: AGPL-3.0-or-later
// Short messages and lights between the computers of the office, over any page.
import type { PanelProps } from "../../../app/panels";
import { Panel } from "../../../ui/Panel";
import { Messaging } from "../messages/Messaging";

declare module "../../../app/panels" {
  interface PanelInputs {
    messages: Record<string, never>;
  }
}

export default function MessagesPanel({ onClose }: PanelProps<"messages">) {
  return (
    <Panel title="Messaging" onClose={onClose}>
      <Messaging />
    </Panel>
  );
}
