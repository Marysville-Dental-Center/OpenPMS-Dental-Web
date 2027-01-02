// SPDX-License-Identifier: AGPL-3.0-or-later
// What the panels of the page have in common: the record it is about, Save, Delete, and what is said when something stands in the way.
import { type ReactNode, useEffect, useRef } from "react";
import { useSidePanel } from "../../app/panel";
import { type Permission, useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import type { Form } from "./form";
import type { History, MedicalLists, Names } from "./history";
import styles from "./Medical.module.css";
import { type Medical, refusalOf, useMedicalBeside } from "./reading";
import type { AnySaved } from "./saves";

export interface Ready extends Medical {
  history: History;
  lists: MedicalLists;
  names: Names;
}

/** The page has read it all already; a panel only waits when it is opened at the same moment. */
export function Beside({
  PatNum,
  title,
  children,
}: {
  PatNum: number;
  title: string;
  children: (medical: Ready) => ReactNode;
}) {
  const { close } = useSidePanel();
  const medical = useMedicalBeside(PatNum);
  const { history, lists, names, error, retry } = medical;
  const refusal = error ? refusalOf(error) : null;
  if (history && lists && names && !refusal?.isFinal) return children({ ...medical, history, lists, names });
  return (
    <Panel title={title} onClose={close}>
      {refusal ? (
        <Failed title={refusal.title} request={refusal.request} onRetry={retry}>
          <p>{refusal.text}</p>
        </Failed>
      ) : (
        <Loading>{`Reading ${title}`}</Loading>
      )}
    </Panel>
  );
}

/** What somebody may only look at. */
export function useMayChange(permission: Permission | null): { isLocked: boolean; why: string | undefined } {
  const rights = useRights();
  const why = permission ? blockedText(rights.missing(permission)) : undefined;
  return { isLocked: why !== undefined, why };
}

export function Entry<F extends object>({
  title,
  about,
  form,
  why,
  remove,
  buttons,
  staysOpen,
  beginsAt,
  children,
}: {
  title: string;
  about?: ReactNode;
  form: Form<F>;
  /** Why nothing can be changed here. */
  why?: string | undefined;
  /** For a record that is there: the word of the button, the question or how else it is asked, and what is sent. */
  remove?:
    | {
        word: string;
        question: string | (() => Promise<boolean>);
        send: (etag: string | undefined) => Promise<AnySaved>;
      }
    | undefined;
  buttons?: ReactNode;
  /** After Save, where another panel comes in place of this one. */
  staysOpen?: () => boolean;
  /** The label of the field in which one types first, for a new entry. Without it one begins at the title, as everywhere. */
  beginsAt?: string | false;
  children: ReactNode;
}) {
  const { close } = useSidePanel();
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const label = [...(body.current?.querySelectorAll("label") ?? [])].find(
      ({ textContent }) => beginsAt && textContent?.startsWith(beginsAt),
    );
    if (label?.htmlFor) document.getElementById(label.htmlFor)?.focus();
  }, [beginsAt]);
  const ask = useAsk();
  const isLocked = why !== undefined;
  const erase = async () => {
    if (!remove) return;
    const { word, question } = remove;
    const isYes =
      typeof question === "function"
        ? await question()
        : await ask({ title: question, text: "Nothing brings it back.", yes: word, isDanger: true });
    if (isYes && (await form.sendWith((_, etag) => remove.send(etag), { isAnyway: true }))) close();
  };
  return (
    <Panel
      title={title}
      about={about}
      message={
        (form.trouble || why) && (
          <>
            {why && <Bar kind="info">{`You can only look at this. ${why}`}</Bar>}
            {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
          </>
        )
      }
      buttons={
        !isLocked && (
          <>
            {buttons}
            {remove && (
              <Button kind="danger" onPress={() => void erase()}>
                {remove.word}
              </Button>
            )}
          </>
        )
      }
      {...(!isLocked && {
        onSave: async () => {
          const isSaved = await form.save();
          // As the old windows, which closed with Save.
          if (isSaved && !staysOpen?.()) close();
          return false;
        },
      })}
      isSaving={form.isSaving}
      isUnsaved={form.isUnsaved}
      onClose={close}
    >
      <div ref={body} className={styles.entry}>
        {children}
      </div>
    </Panel>
  );
}
