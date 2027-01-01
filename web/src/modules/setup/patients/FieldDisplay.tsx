// SPDX-License-Identifier: AGPL-3.0-or-later
// Field Display (FormFieldDefLink.cs): where the practice's own fields of patients and of appointments show.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { ChoiceField } from "../../../ui/Field";
import { Nothing } from "../../../ui/States";
import { useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { type Link, type Location, linksWith, locations, typeAt } from "./rules";

interface Row {
  key: number;
  name: string;
}

export function FieldDisplay() {
  const { lists, error, refetch } = useLists("PatFieldDefs", "ApptFieldDefs", "ApptViewItems", "ApptViews");
  const answer = useApi("getAllFieldDefLinks", {}, { old: { types: ["fielddeflink.*"] } });
  const { may } = useRights();
  const { save } = useSave("replaceFieldDefLinks");
  const again = useListsAgain();
  const said = useSaid();
  const tell = useTell();
  const [location, setLocation] = useState<Location>("Family");
  const type = typeAt(location);
  const links = (answer.data?.data.Items ?? []) as readonly Link[];
  const isHidden = ({ key }: Row) =>
    links.some((one) => one.FieldDefNum === key && one.FieldLocation === location && one.FieldDefType === type);
  const rows: readonly Row[] =
    type === "Appointment"
      ? (lists?.ApptFieldDefs ?? [])
          .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
          .map(({ ApptFieldDefNum, FieldName }) => ({ key: ApptFieldDefNum, name: FieldName }))
      : (lists?.PatFieldDefs ?? [])
          .filter((one) => !one.IsHidden)
          .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
          .map(({ PatFieldDefNum, FieldName }) => ({ key: PatFieldDefNum, name: FieldName }));
  const viewsWith = (key: number): readonly string[] => {
    const views = new Set(
      (lists?.ApptViewItems ?? []).filter((one) => one.ApptFieldDefNum === key).map(({ ApptViewNum }) => ApptViewNum),
    );
    return (lists?.ApptViews ?? [])
      .filter(({ ApptViewNum }) => views.has(ApptViewNum))
      .map(({ Description }) => Description);
  };
  const show = async (row: Row, isOn: boolean) => {
    const views = type === "Appointment" && !isOn ? viewsWith(row.key) : [];
    if (views.length > 0)
      return tell({
        kind: "danger",
        text: `Unable to hide field "${row.name}". It is currently in use in the following Appointment Views: ${views.join(", ")}.`,
      });
    const Items = linksWith(links, row.key, location, isOn);
    said(
      await save(
        { Body: { Items } },
        // newest: nothing is typed for it, the row is what one sees
        { etag: answer.data?.etag, screens: [{ name: "getAllFieldDefLinks", inputs: {} }] },
      ),
    );
    again("FieldDefLinks");
  };
  return (
    <ListPage
      title="Field Display"
      where="Setup > Family / Insurance"
      about="Your own fields of patients and appointments, and where each of them shows."
      isReady={lists !== undefined && answer.data !== undefined}
      error={error ?? answer.error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
    >
      <ChoiceField label="Field Location" value={location} choices={locations} onChange={setLocation} />
      {rows.length === 0 ? (
        <Nothing>There are no fields of this kind yet.</Nothing>
      ) : (
        <EditList
          label={`Fields in ${location}`}
          rows={rows}
          rowKey={({ key }) => key}
          nameOf={({ name }) => name}
          isQuiet={isHidden}
          columns={[
            { id: "name", head: "Field", kind: "show", show: ({ name }) => <strong>{name}</strong> },
            {
              id: "shows",
              head: "Shows",
              width: "5rem",
              kind: "switch",
              isOn: (row) => !isHidden(row),
              why: () => (may("Setup") ? undefined : "You may look at it only."),
              onChange: (row, isOn) => void show(row, isOn),
            },
          ]}
        />
      )}
    </ListPage>
  );
}
