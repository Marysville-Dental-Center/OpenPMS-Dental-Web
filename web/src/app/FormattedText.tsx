// SPDX-License-Identifier: AGPL-3.0-or-later
// A look at an e-mail that goes out formatted, beside the field in which it is written.
import { createElement, Fragment, type ReactNode, useMemo } from "react";
import styles from "./FormattedText.module.css";
import { formattedOf, type Part } from "./formatted";

/** The names of headings belong to the page, so those of a text are only as large. */
const elementOf: Partial<Record<string, string>> = { h1: "div", h2: "div", h3: "div" };

const shown = (parts: readonly Part[]): ReactNode =>
  parts.map((part, at) => {
    const key = at;
    if (typeof part === "string") return <Fragment key={key}>{part}</Fragment>;
    if (part.is === "picture") return <span key={key} className={styles.picture}>{`Picture: ${part.name}`}</span>;
    if (part.is === "link")
      return (
        <span key={key} className={styles.link}>
          {shown(part.of)}
        </span>
      );
    if (part.is === "br") return <br key={key} />;
    if (part.is === "table")
      return (
        <table key={key}>
          <tbody>{shown(part.of)}</tbody>
        </table>
      );
    const style = { ...(part.color && { color: part.color }), ...(part.font && { fontFamily: part.font }) };
    return createElement(elementOf[part.is] ?? part.is, { key, style, "data-as": part.is }, shown(part.of));
  });

/** `isRaw`: HTML as it was written. */
export function FormattedText({ body, isRaw = false, label }: { body: string; isRaw?: boolean; label: string }) {
  const parts = useMemo(() => formattedOf(body, { isRaw }), [body, isRaw]);
  if (!body.trim()) return <p className={styles.quiet}>It is empty.</p>;
  if (!parts)
    return (
      <p className={styles.quiet}>
        {isRaw
          ? "This HTML can't be shown here. Send one to yourself to see it."
          : "It can't be shown: each tag needs its end, as in <b>text</b>."}
      </p>
    );
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a long text is scrolled with the keys
    <section className={styles.text} aria-label={label} tabIndex={0}>
      {shown(parts)}
    </section>
  );
}
