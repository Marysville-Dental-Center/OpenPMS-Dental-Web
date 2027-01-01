// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment needs the room of a page. Who opens it as a panel, as New does, is led there.
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import type { PanelProps } from "../../../app/panels";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";

export default function Payment({ inputs, onClose }: PanelProps<"payment">) {
  const router = useRouter();
  const address = "PayNum" in inputs ? `/payments/${inputs.PayNum}` : `/payments/new?patient=${inputs.PatNum}`;
  // The panel belongs to the page one comes from, so it closes by itself.
  useEffect(() => void router.history.push(address), [router, address]);
  return (
    <Panel title="Payment" onClose={onClose}>
      <Loading />
    </Panel>
  );
}
