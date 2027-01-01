// SPDX-License-Identifier: AGPL-3.0-or-later
// Blank forms of the practice, put among the patient's images. After ControlImages.cs (menuForms_Click, ToolBarForms) and ImageStore.cs (ImportForm).
import { useEffect, useRef, useState } from "react";
import { ApiError, api, ask, currentSession } from "../../api/client";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import { type Doubt, type Incoming, NO_ANSWER, useBring } from "./bring";
import type { Definition } from "./categories";
import styles from "./Forms.module.css";
import { useLoaded } from "./useLoaded";
import { useWho } from "./who";

const HOW = "Copy files into the folder Forms of the practice's A to Z folder, and they stand here.";

export function FormsPanel({
  patNum,
  category,
  onAdded,
}: {
  patNum: number;
  /** Where the form goes. It stays so, whatever is chosen meanwhile. */
  category: Definition | undefined;
  onAdded: (docNum: number, form: { name: string; who: string }) => void;
}) {
  const { close } = useSidePanel();
  const tell = useTell();
  const who = useWho(patNum);
  const forms = useLoaded(
    async (signal) => (await ask("listPracticeFiles", { Query: { Folder: "Forms" } }, { signal })).data.Items,
    "",
  );
  const { bring, forget } = useBring();
  const [adding, setAdding] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ name: string; error: unknown; doubt?: Doubt | undefined } | null>(null);
  /** The one that was begun, until it is there. */
  const begun = useRef<Incoming | null>(null);
  const isHere = useRef(true);
  const isBusy = useRef(false);
  const giveUp = () => {
    if (begun.current) forget(begun.current);
    begun.current = null;
  };
  const leave = useRef(giveUp);
  leave.current = giveUp;
  // However the panel closes: one that failed and isn't tried again is taken out of the store. One on its way comes to its end.
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      if (!isBusy.current) leave.current();
    };
  }, []);

  const notAdded = (name: string, error: unknown, doubt?: Doubt) => {
    if (isHere.current) return setFailed({ name, error, doubt });
    giveUp();
    const said = doubt === "unknown" ? "Nobody knows whether it was added" : "It was not added";
    tell({ kind: "danger", text: `"${name}": ${said} to the images of ${who}.` });
  };
  const add = async (name: string) => {
    if (!category || isBusy.current) return;
    isBusy.current = true;
    setAdding(name);
    setFailed(null);
    const began = currentSession();
    if (begun.current?.name !== name) giveUp();
    try {
      if (!begun.current) {
        const file = await api("getPracticeFile", { Query: { Folder: "Forms", Name: name } });
        // Nobody goes on with what another has begun.
        if (currentSession() !== began) return;
        begun.current = { file, name, patNum, category: category.DefNum, imageType: "Document", origin: "ImagesForm" };
      }
      const made = await bring(begun.current);
      if (!made.ok) {
        if (currentSession() === began) notAdded(name, made.error, made.doubt);
        return;
      }
      begun.current = null;
      if (isHere.current) onAdded(made.docNum, { name, who });
      else tell({ kind: "done", text: `"${name}" was added to the images of ${who}.` });
    } catch (error) {
      if (currentSession() === began) notAdded(name, error);
    } finally {
      isBusy.current = false;
      setAdding(null);
    }
  };
  const trouble = failed && troubleOf(failed.error);
  const isLost = failed?.doubt === "unknown";
  return (
    <Panel
      title="Forms"
      about={`For ${who}. The form goes into ${category ? `"${category.ItemName}"` : "no category"}.`}
      onClose={close}
      message={
        trouble && (
          <Bar kind="danger" actions={!isLost && <Button onPress={() => void add(failed.name)}>Try again</Button>}>
            <strong>
              {isLost ? "Nobody knows whether the form was added. Look in the list first." : "The form was not added."}
            </strong>{" "}
            {failed?.doubt === "no answer" ? NO_ANSWER : [trouble.title, trouble.text].filter(Boolean).join(". ")}
          </Bar>
        )
      }
    >
      {forms.is === "waiting" ? (
        <Loading />
      ) : forms.is === "failed" ? (
        <NoForms error={forms.error} onRetry={forms.again} />
      ) : forms.value.length === 0 ? (
        <Empty title="There are no forms yet">
          <p>{HOW}</p>
        </Empty>
      ) : (
        <ul className={styles.forms}>
          {forms.value.map(({ Name }) => (
            <li key={Name}>
              <Button
                busy={adding === Name}
                why={
                  category
                    ? adding !== null && adding !== Name
                      ? "One form at a time."
                      : undefined
                    : "The practice has no image category that isn't hidden."
                }
                onPress={() => void add(Name)}
              >
                {Name}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function NoForms({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (error instanceof ApiError && error.code === "store_not_folder")
    return (
      <Empty title="There are no forms here">
        <p>The practice keeps its files in the database, and blank forms only lie in a folder.</p>
      </Empty>
    );
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={onRetry}>
      <p>{text}</p>
    </Failed>
  );
}
