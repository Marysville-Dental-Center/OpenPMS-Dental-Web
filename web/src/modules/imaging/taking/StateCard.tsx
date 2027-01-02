// SPDX-License-Identifier: AGPL-3.0-or-later
// What the sensor does, in words, and what one can do about it. What not to do stands first, never scrolls away, and is read out once.
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "../../../app/Link";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Mark } from "../../../ui/Mark";
import { notToldOf } from "./refusals";
import styles from "./Taking.module.css";
import type { Series } from "./useSeries";
import type { Said, Way } from "./words";

/** So often a sensor that doesn't answer is said again: whoever stands beside the patient doesn't look here. */
const AGAIN = 30_000;

interface StateCardProps {
  said: Said;
  trouble: Series["trouble"];
  isBusy: boolean;
  onWay: (way: Way) => void;
  patNum: number;
  /** "Teeth: 14, 15", the marks of what comes next, quiet lines. */
  children?: ReactNode;
  /** What else one can do in this state. */
  actions?: ReactNode;
}

export function StateCard({ said, trouble, isBusy, onWay, patNum, children, actions }: StateCardProps) {
  const isDanger = said.kind === "danger";
  const [count, setCount] = useState(0);
  const { isUrgent = false } = said;
  useEffect(() => {
    if (!isUrgent) return;
    const timer = setInterval(() => setCount((before) => before + 1), AGAIN);
    return () => clearInterval(timer);
  }, [isUrgent]);
  const key = `${said.key} ${isUrgent ? count : 0}`;
  const words = (
    <span key={key}>
      {said.first && <strong>{said.first} </strong>}
      {said.mark && (
        <>
          <Mark kind="accent" icon="alert">
            {said.mark}
          </Mark>{" "}
        </>
      )}
      {said.words}
    </span>
  );
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: with many lines it is scrolled, also by the keyboard
    <section className={styles.state} aria-label="What the sensor does" tabIndex={0}>
      {/* Both always stand there, and what is in them changes only with the words: so it is read out once and not at each event. */}
      <div className={isDanger ? styles.danger : "only-read"}>
        {isDanger && <Icon name="warning" />}
        <p role="alert" aria-atomic="true">
          {isDanger && words}
        </p>
      </div>
      <p
        role="status"
        aria-atomic="true"
        className={isDanger ? "only-read" : `${styles.words} ${said.mark ? styles.waiting : ""}`}
      >
        {!isDanger && words}
      </p>
      {said.more.map((one) => (
        <p key={one}>{one}</p>
      ))}
      {children}
      {trouble && <Bar kind="warning">{troubleWords(trouble)}</Bar>}
      {(said.ways.length > 0 || said.links.length > 0 || actions) && (
        <div className={styles.ways}>
          {said.ways.map((way) => (
            <Button key={way.does} kind={way.kind ?? "plain"} busy={isBusy} onPress={() => onWay(way.does)}>
              {way.words}
            </Button>
          ))}
          {actions}
          {said.links.includes("import") && (
            <Link to={`/patients/${patNum}/images`}>I have the image: import it in Imaging</Link>
          )}
          {said.links.includes("waiting") && <Link to="/images/unassigned">Unassigned Captures</Link>}
        </div>
      )}
    </section>
  );
}

function troubleWords({ does, is, error }: NonNullable<Series["trouble"]>): string {
  if (is === "notTold") return notToldOf(error);
  if (is === "passed")
    return "The helper was further already, so that changed nothing. Look what is next, and choose again.";
  const what = "What stands above is the helper's last word, and only that counts.";
  if (is === "silent") return `The helper hasn't answered to that yet. ${what}`;
  return does === "stop"
    ? `The answer was lost, so nobody knows whether the helper was told. ${what} It doesn't change? End it in the helper's window on this computer.`
    : `The answer was lost, so nobody knows whether the helper was told. ${what}`;
}
