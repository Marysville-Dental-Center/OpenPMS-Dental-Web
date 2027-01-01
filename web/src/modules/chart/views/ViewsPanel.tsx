// SPDX-License-Identifier: AGPL-3.0-or-later
// Chart View Edit: the practice's views in their order, and one of them with its boxes, dates and columns.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { columnsOffered } from "../columns";
import { type Boxes, dateChoices, ticked } from "../filters";
import type { ChartView, Lists } from "../lists";
import { type Live, useNow } from "../live";
import { boxGroups, limitsOf, viewKeys } from "../showing";
import { useViewSaves } from "./useViewSaves";
import styles from "./Views.module.css";
import { faultOfView, moved, newView, type ViewDraft, viewDraft } from "./view";

export function ViewsPanel({ live, boxes, onSaved }: { live: Live; boxes: Boxes; onSaved: (view: number) => void }) {
  const { close } = useSidePanel();
  const { lists } = useNow(live);
  const { missing } = useRights();
  const may = missing("ChartViewsEdit");
  const saves = useViewSaves();
  const [edited, setEdited] = useState<ChartView | "new" | null>(null);
  const back = () => setEdited(null);
  if (edited === "new")
    return <ViewEdit lists={lists} start={newView(boxes)} etag={null} onSaved={onSaved} onBack={back} />;
  if (edited) return <ViewToEdit lists={lists} view={edited} onSaved={onSaved} onBack={back} />;
  return (
    <Panel
      title="Chart Views"
      about="The first twelve have the keys F1 to F12."
      onClose={close}
      buttons={
        <Button icon="add" onPress={() => setEdited("new")} {...may}>
          Add
        </Button>
      }
    >
      <ul className={styles.views}>
        {viewKeys(lists.views).map(({ view, keys }, at) => (
          <li key={view.ChartViewNum}>
            <kbd>{keys}</kbd>
            <span className={styles.name}>{view.Description}</span>
            <Button
              kind="subtle"
              icon="up"
              iconOnly
              busy={saves.isSaving}
              onPress={() => void saves.move(lists.views, view, -1)}
              {...(at === 0 ? { why: "It is the first." } : may)}
            >
              {`Move ${view.Description} up`}
            </Button>
            <Button
              kind="subtle"
              icon="down"
              iconOnly
              busy={saves.isSaving}
              onPress={() => void saves.move(lists.views, view, 1)}
              {...(at === lists.views.length - 1 ? { why: "It is the last." } : may)}
            >
              {`Move ${view.Description} down`}
            </Button>
            <Button kind="subtle" icon="edit" iconOnly onPress={() => setEdited(view)} {...may}>
              {`Edit ${view.Description}`}
            </Button>
          </li>
        ))}
      </ul>
      {lists.views.length === 0 && <p>No chart views. Everything shows.</p>}
    </Panel>
  );
}

interface Editing {
  lists: Lists;
  onSaved: (view: number) => void;
  onBack: () => void;
}

function ViewToEdit({ view, ...rest }: Editing & { view: ChartView }) {
  const { data, error, refetch } = useApi("getChartViewWhole", { Path: { ChartViewNum: view.ChartViewNum } });
  if (data) return <ViewEdit {...rest} start={viewDraft(data.data)} etag={data.etag} view={view} />;
  return (
    <Panel title={view.Description} onClose={rest.onBack}>
      {error ? (
        <Failed title={troubleOf(error).title} onRetry={() => void refetch()}>
          <p>{troubleOf(error).text}</p>
        </Failed>
      ) : (
        <Loading>Reading the chart view</Loading>
      )}
    </Panel>
  );
}

function ViewEdit({
  lists,
  start: given,
  etag,
  view,
  onSaved,
  onBack,
}: Editing & { start: ViewDraft; etag: string | null; view?: ChartView }) {
  const saves = useViewSaves();
  // As it was when one began: a colleague's save doesn't change it under one's hands, and is noticed by the ETag.
  const [start] = useState({ draft: given, etag });
  const [draft, setDraft] = useState(given);
  const fault = faultOfView(draft);
  const change = (next: Partial<ViewDraft>) => setDraft({ ...draft, ...next });
  const save = async () => {
    if (fault) return false;
    const saved = await saves.save(draft, start.etag);
    if (!saved) return false;
    if (saved.ChartViewNum) onSaved(saved.ChartViewNum);
    onBack();
    return true;
  };
  const limits = { ...limitsOf(lists, false), isPlain: false, isMedical: false };
  const unused = columnsOffered(lists).filter((name) => !draft.columns.some((one) => one.InternalName === name));
  const setColumn = (at: number, next: Partial<ViewDraft["columns"][number]>) =>
    change({ columns: draft.columns.map((one, place) => (place === at ? { ...one, ...next } : one)) });
  return (
    <Panel
      title="Chart View Edit"
      about={given.name || "New"}
      isWide
      onClose={onBack}
      onSave={save}
      isSaving={saves.isSaving}
      isUnsaved={draft !== given && JSON.stringify(draft) !== JSON.stringify(start.draft)}
      buttons={
        view && (
          <Button
            kind="danger"
            busy={saves.isSaving}
            onPress={() => void saves.remove(view, start.etag).then((isGone) => isGone && onBack())}
          >
            Delete
          </Button>
        )
      }
    >
      <Fields>
        <TextField
          label="Description"
          value={draft.name}
          onChange={(name) => change({ name })}
          fault={draft.name.trim() ? null : fault}
        />
        <ChoiceField
          label="Dates showing"
          value={draft.dates}
          choices={dateChoices.map(([value, text]) => ({ value, text }))}
          onChange={(dates) => change({ dates })}
        />
      </Fields>
      {boxGroups(draft.boxes, limits).map((group) => (
        <fieldset key={group.title} className={styles.boxes}>
          <legend>{group.title}</legend>
          {group.boxes.map(({ box, name, isOn }) => (
            <CheckField
              key={box}
              label={name}
              checked={isOn}
              onChange={(is) => change({ boxes: ticked(draft.boxes, box, is) })}
            />
          ))}
          {group.title === "More" && (
            <CheckField
              label="Is TP View"
              checked={draft.isTpCharting}
              onChange={(isTpCharting) => change({ isTpCharting })}
            />
          )}
        </fieldset>
      ))}
      <Section
        title="Columns"
        actions={
          <Button kind="subtle" onPress={() => change({ columns: [] })}>
            Set to Default
          </Button>
        }
      >
        {draft.columns.length === 0 && <p>The usual columns.</p>}
        <ol className={styles.columns}>
          {draft.columns.map((column, at) => (
            <li key={column.InternalName}>
              <span className={styles.name}>{column.InternalName}</span>
              <TextField
                label={`Name of ${column.InternalName}`}
                labelHidden
                placeholder="New name"
                value={column.Description}
                onChange={(Description) => setColumn(at, { Description })}
              />
              <TextField
                label={`Width of ${column.InternalName}`}
                labelHidden
                value={String(column.ColumnWidth)}
                onChange={(text) => setColumn(at, { ColumnWidth: /^\d+$/.test(text) ? Number(text) : 0 })}
              />
              <Button
                kind="subtle"
                icon="up"
                iconOnly
                onPress={() => change({ columns: moved(draft.columns, at, -1) })}
              >
                {`Move ${column.InternalName} up`}
              </Button>
              <Button
                kind="subtle"
                icon="down"
                iconOnly
                onPress={() => change({ columns: moved(draft.columns, at, 1) })}
              >
                {`Move ${column.InternalName} down`}
              </Button>
              <Button
                kind="subtle"
                icon="close"
                iconOnly
                onPress={() => change({ columns: draft.columns.filter((one) => one !== column) })}
              >
                {`Leave out ${column.InternalName}`}
              </Button>
            </li>
          ))}
        </ol>
        {unused.length > 0 && (
          <ChoiceField
            label="Add a column"
            value={null as string | null}
            none="Choose"
            choices={unused.map((name) => ({ value: name, text: name }))}
            onChange={(InternalName) =>
              change({
                columns: [...draft.columns, { DisplayFieldNum: null, InternalName, Description: "", ColumnWidth: 0 }],
              })
            }
          />
        )}
      </Section>
    </Panel>
  );
}
