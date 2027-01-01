// SPDX-License-Identifier: AGPL-3.0-or-later
// One layout (FormSheetDefEdit.cs): its paper, and beside it what one sets. So far its own properties; its fields show where they stand.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Link } from "../../../../app/Link";
import { useTell } from "../../../../app/notice";
import { useRights } from "../../../../app/rights";
import { Bar } from "../../../../ui/Bar";
import { Button } from "../../../../ui/Button";
import { Card, PageHead } from "../../../../ui/Card";
import { ChoiceField } from "../../../../ui/Field";
import { Icon } from "../../../../ui/Icon";
import { useKeys } from "../../../../ui/keys";
import { Loading, Unread } from "../../../../ui/States";
import { Texts } from "../LayoutPanel";
import { usePreview } from "../preview";
import { type Def, isPaper, languageName, languagesOf, nameOf } from "../sheets";
import { Clashes } from "./Clashes";
import type { Whole } from "./draft";
import styles from "./Editor.module.css";
import { addressOf } from "./NewLayout";
import { Paper } from "./Paper";
import { Properties } from "./Properties";
import { isFieldKnown } from "./rules";
import { type LayoutWork, useLayout } from "./useLayout";

const list = "/setup/forms";
const Back = () => (
  <Link to={list} className={styles.back}>
    <Icon name="left" />
    All layouts
  </Link>
);

export function SheetEditor({ number }: { number: number }) {
  const { work, error, retry } = useLayout(number);
  if (work) return <Opened work={work} />;
  return (
    <div className={styles.page}>
      <PageHead title="Layout">
        <Back />
      </PageHead>
      {error ? <Unread onRetry={retry}>This layout couldn't be read.</Unread> : <Loading />}
    </div>
  );
}

function Opened({ work }: { work: LayoutWork }) {
  const { base, draft, clashes, isUnsaved, isSaving, trouble } = work;
  const { def, items } = draft;
  const { may, missing } = useRights();
  const { history } = useRouter();
  const tell = useTell();
  const preview = usePreview();
  const [language, setLanguage] = useState("");
  const fields = useMemo(() => items.map(({ field }) => field), [items]);
  const languages = languagesOf(fields);
  const unknown = fields.filter(({ FieldType }) => !isFieldKnown(FieldType)).length;
  const isOfChart = !isPaper(base.SheetDef.SheetType ?? "None");
  const readOnly = !may("Setup") || isOfChart;
  const now: Whole = useMemo(() => ({ SheetDef: def, Fields: fields }), [def, fields]);

  const save = async () => {
    if (await work.save()) tell({ kind: "done", text: "The layout is saved." });
  };
  const [anew, setAnew] = useState<number | null>(null);
  // Once nothing waits here any more.
  useEffect(() => {
    if (anew) history.replace(addressOf(anew));
  }, [anew, history]);
  useKeys([
    { keys: "Ctrl+Z", does: "Undo", run: work.undo },
    { keys: "Ctrl+Y", does: "Redo", run: work.redo },
    { keys: "Ctrl+S", does: "Save the layout", run: () => isUnsaved && !readOnly && !isSaving && void save() },
  ]);

  return (
    <div className={styles.page}>
      <PageHead
        title={nameOf({ Description: def.Description ?? "" })}
        actions={
          <>
            <Button icon="undo" {...(!work.canUndo && { why: "Nothing to undo." })} onPress={work.undo}>
              Undo
            </Button>
            <Button {...(!work.canRedo && { why: "Nothing to redo." })} onPress={work.redo}>
              Redo
            </Button>
            <Button
              {...(isUnsaved
                ? { why: "The preview shows what is saved. Save first." }
                : preview.blockedOf(base.SheetDef as Def))}
              onPress={() => preview.show(base.SheetDef as Def)}
            >
              Preview
            </Button>
            <Button
              kind="primary"
              busy={isSaving}
              {...(!isUnsaved && { why: "Nothing has changed." })}
              {...missing("Setup")}
              onPress={() => void save()}
            >
              Save
            </Button>
          </>
        }
      >
        <Back />
      </PageHead>
      <div className={styles.bars}>
        {work.isGone && (
          <Bar
            kind="danger"
            actions={
              <Button busy={isSaving} {...missing("Setup")} onPress={() => void work.makeAnew().then(setAnew)}>
                Save as a new layout
              </Button>
            }
          >
            Someone else has deleted this layout. What stands here isn't lost: it can be saved as a new one.
          </Bar>
        )}
        {work.isOld && !work.isGone && (
          <Bar kind="warning" actions={<Button onPress={() => void work.takeIn()}>Put both together</Button>}>
            Someone else has just changed this layout.
          </Bar>
        )}
        {trouble && <Bar kind="warning">{trouble}</Bar>}
        {isOfChart && <Bar kind="info">This layout arranges the Chart of the Windows app, and is changed there.</Bar>}
      </div>
      {clashes.length > 0 && <Clashes clashes={clashes} onSettle={work.settle} />}
      <div className={styles.columns}>
        <div className={styles.main}>
          <Card title="Paper" icon="forms">
            <div className={styles.desk}>
              {languages.length > 0 && (
                <ChoiceField
                  label="Language"
                  value={language}
                  choices={[
                    { value: "", text: "Default" },
                    ...languages.map((value) => ({ value, text: languageName(value) })),
                  ]}
                  onChange={setLanguage}
                />
              )}
              <Paper draft={draft} language={language} />
            </div>
          </Card>
        </div>
        <div className={styles.side}>
          <Properties work={work} readOnly={readOnly} />
          <Card title="Fields" icon="columns">
            <p className={styles.quiet}>
              {`${fields.length} ${fields.length === 1 ? "field" : "fields"} in all languages. They are changed in the Windows app.`}
              {unknown > 0 &&
                ` ${unknown} of them ${unknown === 1 ? "is" : "are"} of a kind that this page doesn't know, and kept as ${unknown === 1 ? "it is" : "they are"}.`}
            </p>
            {!isOfChart && <Texts whole={now} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
