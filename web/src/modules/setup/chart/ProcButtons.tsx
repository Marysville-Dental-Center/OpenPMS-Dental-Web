// SPDX-License-Identifier: AGPL-3.0-or-later
// Procedure Buttons (FormProcButtons.cs): by category, as they stand in the Chart.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { defsOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { MenuButton } from "../../../ui/Menu";
import { useListsAgain, useSaid } from "../asking";
import { categories as definitions } from "../categories";
import { addressOf } from "../definitions";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { ButtonPanel, LoadedButton, type ProcButton } from "./ButtonPanel";
import styles from "./Chart.module.css";
import { Picture } from "./Picture";
import { QuickButtons } from "./QuickButtons";

export function ProcButtons() {
  const { lists, error, refetch } = useLists(
    "ProcButtons",
    "ProcButtonItems",
    "AutoCodes",
    "AutoCodeItems",
    "ProcedureCodes",
    "Defs",
  );
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { history } = useRouter();
  /** 0: the quick buttons. */
  const [chosen, setChosen] = useState(0);
  /** How often the quick buttons were replaced: then they are read again. */
  const [round, setRound] = useState(0);
  const reorder = useSave("reorderProcButtons");
  const reset = useSave("resetProcButtons");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const mayEdit = may("Setup");
  const categories = defsOf(lists?.Defs ?? [], "ProcButtonCats");
  const now = categories.find(({ DefNum }) => DefNum === chosen);
  const buttons = (lists?.ProcButtons ?? [])
    .filter(({ Category }) => Category === now?.DefNum)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const contentOf = ({ ProcButtonNum }: ProcButton) =>
    (lists?.ProcButtonItems ?? [])
      .filter((one) => one.ProcButtonNum === ProcButtonNum)
      .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
      .map(({ CodeNum, AutoCodeNum }) =>
        CodeNum
          ? lists?.ProcedureCodes.find((one) => one.CodeNum === CodeNum)?.ProcCode
          : lists?.AutoCodes.find((one) => one.AutoCodeNum === AutoCodeNum)?.Description,
      )
      .filter(Boolean)
      .join(", ");
  const edit = (row?: ProcButton) =>
    lists &&
    void open(
      row ? (
        <LoadedButton key={row.ProcButtonNum} row={row} lists={lists} readOnly={!mayEdit} onClose={close} />
      ) : (
        <ButtonPanel
          key={0}
          whole={{ Category: now?.DefNum ?? null }}
          etag={null}
          lists={lists}
          readOnly={false}
          onClose={close}
        />
      ),
      { name: row?.Description ?? "new button" },
    );
  const order = async (keys: readonly number[]) => {
    const Items = keys.map((ProcButtonNum, ItemOrder) => ({ ProcButtonNum, ItemOrder }));
    said(await reorder.save({ Body: { Items } }));
    again("ProcButtons");
  };
  const setDefaults = async () => {
    const text =
      "This tool will delete all current Procedure Buttons and Quick Buttons from the Chart Module and add in the defaults. Continue?";
    if (!(await ask({ title: "Back to the default buttons?", text, yes: "Replace all", isDanger: true }))) return;
    said(await reset.save({ Body: { CodeSystem: "CDT" } }), "The default buttons are there.");
    setChosen(0);
    setRound(round + 1);
    again("ProcButtons", "ProcButtonItems", "Defs");
  };
  return (
    <ListPage
      title="Procedure Buttons"
      where="Setup > Chart"
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      {...(now && { onAdd: () => edit() })}
      actions={
        <>
          <Button
            {...missing("DefEdit")}
            onPress={() => {
              const own = definitions.find(({ category }) => category === "ProcButtonCats");
              if (own) history.push(addressOf(own));
            }}
          >
            Edit Categories
          </Button>
          <MenuButton
            label="More for procedure buttons"
            entries={[
              {
                text: "Back to the defaults",
                isDanger: true,
                ...missing("SecurityAdmin"),
                onSelect: () => void setDefaults(),
              },
            ]}
          >
            More
          </MenuButton>
        </>
      }
    >
      <div className={styles.parts}>
        <nav aria-label="Button Categories">
          <ul className={styles.names}>
            {[{ DefNum: 0, ItemName: "Quick Buttons" }, ...categories].map(({ DefNum, ItemName }) => (
              <li key={DefNum}>
                <button
                  type="button"
                  aria-current={(now?.DefNum ?? 0) === DefNum || undefined}
                  onClick={() => setChosen(DefNum)}
                >
                  {ItemName}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        {!now ? (
          lists && <QuickButtons key={round} codes={lists.ProcedureCodes} readOnly={!mayEdit} />
        ) : buttons.length === 0 ? (
          <p className={styles.quiet}>This category has no buttons yet.</p>
        ) : (
          <EditList
            label={`Buttons of ${now.ItemName}`}
            rows={buttons}
            columns={[
              {
                id: "picture",
                head: "Image",
                width: "3.5rem",
                kind: "show",
                show: (row) => <Picture image={row.ButtonImage} />,
              },
              { id: "name", head: "Button", kind: "show", show: (row) => row.Description },
              { id: "codes", head: "Codes", kind: "show", show: contentOf },
            ]}
            rowKey={(row) => row.ProcButtonNum}
            nameOf={(row) => row.Description}
            nameAt={1}
            onOpen={edit}
            onOrder={mayEdit ? (keys) => void order(keys) : undefined}
          />
        )}
      </div>
    </ListPage>
  );
}
