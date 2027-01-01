// SPDX-License-Identifier: AGPL-3.0-or-later
// To whom: each address by itself, and a list of those that fit to what is typed. Anything else can be typed too.
import { type KeyboardEvent, type ReactNode, type Ref, useEffect, useId, useState } from "react";
import { Button } from "../../../ui/Button";
import { Field } from "../../../ui/Field";
import { isAddress, isSame, simple, split } from "./address";
import styles from "./email.module.css";

export interface Person {
  /** As it goes into the message. */
  address: string;
  name: string;
  /** "Family", "Referral". */
  about: string;
}

/** So long one waits with a question while somebody types. */
const pause = 250;
/** From so many letters on the mailbox is asked. */
const least = 2;
const most = 8;

export function AddressField({
  label,
  value,
  people,
  search,
  fault,
  required,
  ref,
  actions,
  onChange,
}: {
  label: string;
  value: readonly string[];
  /** Who is known here already: their names show beside their addresses. */
  people: readonly Person[];
  /** Whom the mailbox has written to or heard from. */
  search: ((typed: string, signal: AbortSignal) => Promise<readonly string[]>) | null;
  fault?: string | undefined;
  required?: boolean;
  ref?: Ref<HTMLInputElement>;
  /** At the right end, inside the field. */
  actions?: ReactNode;
  onChange: (value: readonly string[]) => void;
}) {
  const [typed, setTyped] = useState("");
  const [heard, setHeard] = useState<{ of: string; found: readonly string[] }>({ of: "", found: [] });
  const [isOpen, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const id = useId();
  const text = typed.trim().toLowerCase();

  useEffect(() => {
    if (!search || text.length < least) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      // Nobody is kept from typing when there is no answer.
      search(text, stop.signal).then(
        (found) => !stop.signal.aborted && setHeard({ of: text, found }),
        () => {},
      );
    }, pause);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [search, text]);

  const isFree = (address: string) => !value.some((one) => isSame(one, address));
  const known = people.filter(
    ({ address, name }) => isFree(address) && `${name} ${address}`.toLowerCase().includes(text),
  );
  const found = [
    ...known,
    ...(heard.of === text ? heard.found : [])
      .filter((address) => isFree(address) && !known.some((one) => isSame(one.address, address)))
      .map((address) => ({ address, name: "", about: "" })),
  ].slice(0, most);
  const shown = isOpen && found.length > 0;

  const take = (addresses: readonly string[]) => {
    const fresh = addresses.filter(
      (one, index) => isFree(one) && addresses.findIndex((two) => isSame(one, two)) === index,
    );
    if (fresh.length > 0) onChange([...value, ...fresh]);
    setTyped("");
    setAt(-1);
  };
  const type = (next: string) => {
    setOpen(true);
    setAt(-1);
    // A comma ends an address; what comes from elsewhere may be several.
    if (/[,;\n]/.test(next) && split(next).every(isAddress)) take(split(next));
    else setTyped(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const { key } = event;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const count = found.length;
      if (count > 0) setAt((now) => (key === "ArrowDown" ? (now + 1) % count : (now <= 0 ? count : now) - 1));
    } else if (key === "Enter" && !event.ctrlKey) {
      event.preventDefault();
      const chosen = shown ? found[at] : undefined;
      if (chosen) take([chosen.address]);
      else if (text) take(split(typed));
    } else if (key === "Escape" && shown) {
      // Only the list closes, not the panel.
      event.preventDefault();
      setOpen(false);
    } else if (key === "Backspace" && typed === "" && value.length > 0) onChange(value.slice(0, -1));
  };
  const nameFor = (address: string) => people.find((one) => isSame(one.address, address))?.name;

  return (
    <Field label={label} labelHidden fault={fault} required={required}>
      {(ties) => (
        <div className={styles.address}>
          <div className={styles.addresses}>
            <div className={styles.chips}>
              {value.map((address) => (
                <span key={address} className={`${styles.chip} ${isAddress(address) ? "" : styles.wrong}`}>
                  <span>
                    {nameFor(address) && `${nameFor(address)} `}
                    <span className={nameFor(address) ? styles.quiet : undefined}>{address}</span>
                  </span>
                  <Button
                    kind="subtle"
                    icon="close"
                    iconOnly
                    onPress={() => onChange(value.filter((one) => one !== address))}
                  >
                    {`Remove ${simple(address)}`}
                  </Button>
                </span>
              ))}
              <input
                {...ties}
                ref={ref}
                className={styles.typed}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={shown}
                aria-controls={shown ? `${id}-list` : undefined}
                aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined}
                value={typed}
                maxLength={2000}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => type(event.target.value)}
                onKeyDown={onKeyDown}
                onBlur={() => {
                  setOpen(false);
                  if (text) take(split(typed));
                }}
              />
            </div>
            {actions && <span className={styles.actions}>{actions}</span>}
          </div>
          {shown && (
            <div id={`${id}-list`} role="listbox" aria-label={`${label}: who fits`} className={styles.found}>
              {found.map(({ address, name, about }, index) => (
                <div
                  key={address}
                  id={`${id}-${index}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === at}
                  className={styles.choice}
                  // The field keeps the focus.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => take([address])}
                  onKeyDown={() => {}}
                >
                  {name && <span>{name}</span>}
                  <span className={name ? styles.quiet : undefined}>{address}</span>
                  {about && <span className={styles.quiet}>{about}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Field>
  );
}
