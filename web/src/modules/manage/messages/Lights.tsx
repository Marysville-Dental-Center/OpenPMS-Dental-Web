// SPDX-License-Identifier: AGPL-3.0-or-later
// The lights that stood at the left edge of the Windows app. One that is on is switched off by a click, for everybody; one that is off sends
// its message.
import { useToday } from "../../../ui/dates";
import styles from "./Messages.module.css";
import { bodyOfButton, whenText } from "./messages";
import type { Messages } from "./useMessages";

export function Lights({ of }: { of: Messages }) {
  const today = useToday();
  const { lights, elements } = of;
  if (lights.every(({ def }) => def === undefined)) return null;
  return (
    <ul className={styles.lights} aria-label="Lights">
      {lights.map(({ index, def, color, since }) => {
        if (!def && color === null) return null;
        const body = bodyOfButton(def, elements);
        const name = def?.ButtonText || `Light ${index + 1}`;
        const isOn = color !== null;
        return (
          <li key={index}>
            <button
              type="button"
              className={`${styles.light} ${isOn ? styles.on : ""}`}
              aria-disabled={of.isBusy || of.isSending || (!isOn && !body) || undefined}
              title={isOn ? "Acknowledge" : body ? "Send" : "It only lights up"}
              onClick={() => {
                if (of.isBusy || of.isSending) return;
                if (isOn) void of.switchOff(index);
                else if (body) void of.send(body);
              }}
            >
              <span>
                {isOn && <i style={{ backgroundColor: color }} />}
                {name}
              </span>
              <small>{isOn ? `on since ${whenText(since, today)}` : "off"}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
