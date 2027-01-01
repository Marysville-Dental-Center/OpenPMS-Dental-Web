// SPDX-License-Identifier: AGPL-3.0-or-later
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Failed } from "../../ui/States";
import styles from "./Workflow.module.css";

export function Trouble({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={onRetry}>
      <p>{text}</p>
    </Failed>
  );
}

/** A switch in a line of a list. What it turns on is read out, not written again. */
export const LineSwitch = ({
  name,
  isOn,
  why,
  onChange,
}: {
  name: string;
  isOn: boolean;
  why?: string | undefined;
  onChange: (isOn: boolean) => void;
}) => (
  <input
    type="checkbox"
    role="switch"
    className={styles.switch}
    aria-label={name}
    aria-checked={isOn}
    aria-disabled={why ? true : undefined}
    title={why}
    checked={isOn}
    onChange={(event) => !why && onChange(event.target.checked)}
  />
);

/** What the server didn't take, for which there is no field on the page. */
export const Refused = ({ children }: { children: string | undefined }) =>
  children ? <Bar kind="danger">{children}</Bar> : null;
