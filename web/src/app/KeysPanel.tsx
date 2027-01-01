// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { useActiveKeys } from "../ui/keys";
import { Panel, Section } from "../ui/Panel";
import { Link } from "./Link";
import { OldNamesOf } from "./NotBuilt";
import { useSidePanel } from "./panel";
import { placeAt } from "./places";
import styles from "./Shell.module.css";

const arrows: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓" };
const written = (keys: string) => keys.replace(/Arrow\w+/, (name) => arrows[name] ?? name);

/** The ? of each page: its keys, and what it was in the Windows app. */
export function KeysPanel() {
  const { close } = useSidePanel();
  const path = useLocation({ select: (location) => location.pathname });
  const found = placeAt(path);
  const active = useActiveKeys();
  // Those of the page, without the panel's own, which came after.
  const [own] = useState(active);
  return (
    <Panel title="Help for this page" onClose={close}>
      {found && (
        <Section title={`In the Windows app: ${found.place.title}`}>
          <OldNamesOf place={found.place} address={path} />
        </Section>
      )}
      <Section title="Keys">
        <dl className={styles.keys}>
          {own.map((binding) => (
            <div key={binding.keys}>
              <dt>
                <kbd>{written(binding.keys)}</kbd>
              </dt>
              <dd>{binding.does}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="The old menus">
        <p>
          Setup, Lists and Tools are at the gear, Reports at the top. <Link to="/file">File</Link> and{" "}
          <Link to="/help">Help</Link> are here. The search finds every old menu and window by its name.
        </p>
      </Section>
    </Panel>
  );
}
