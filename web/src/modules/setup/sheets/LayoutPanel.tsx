// SPDX-License-Identifier: AGPL-3.0-or-later
// One of the practice's layouts: its name, what it is, and what uses it, which one sees before it is deleted.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { words } from "../../../app/sheets/room";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { Section } from "../../../ui/Panel";
import { Loading, Unread } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { RecordPanel } from "../RecordPanel";
import { addressOf } from "./editor/NewLayout";
import { tooLongIn, unknownFontsIn, useMeasure } from "./fits";
import type { Copying } from "./Layouts";
import { usePreview } from "./preview";
import styles from "./Sheets.module.css";
import {
  type Def,
  holdingText,
  isPaper,
  kindName,
  kindsOf,
  languageName,
  languagesOf,
  listsOfUses,
  nameFault,
  nameOf,
  pageOf,
  renamed,
  type Use,
  usesOf,
  type Whole,
} from "./sheets";

const changedMeanwhile = "Someone else has changed this just now. Close it, look at it, and change it again.";

export function LayoutPanel({ def, copy, isCopying }: { def: Def } & Copying) {
  const { SheetDefNum, SheetType } = def;
  const Path = { SheetDefNum };
  const whole = useApi("getSheetDefWhole", { Path }, { old: { types: ["sheetdef.*"] } });
  const { uses, areUnread, retry } = useUses(SheetDefNum);
  const naming = useSave("saveSheetDef");
  const erasing = useSave("deleteSheetDef");
  const { missing, may } = useRights();
  const { close } = useSidePanel();
  const { history } = useRouter();
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const preview = usePreview();
  const [fault, setFault] = useState("");

  const rename = async (name: string): Promise<string | null> => {
    setFault("");
    if (name === def.Description) return null;
    try {
      const { data, etag } = await read("getSheetDefWhole", { Path });
      const now = data.SheetDef.Description;
      // The answer to the last try was lost, but the name is there.
      if (now !== name) {
        if (now !== def.Description) return changedMeanwhile;
        const saved = await naming.save({ Body: renamed(data, name) }, { etag });
        if (!saved.ok) return faultText(saved.error);
      }
    } catch (error) {
      return faultText(error);
    }
    again("SheetDefs");
    void whole.refetch();
    return null;
  };

  const holding = uses?.filter(({ isHolding }) => isHolding) ?? [];
  const remove = async () => {
    setFault("");
    const others = (uses ?? []).filter(({ isHolding }) => !isHolding).map(({ text }) => `${text}.`);
    const text = [
      `${nameOf(def)}, with all its fields in every language. It can't be brought back. Sheets that were filled from it stay as they are.`,
      ...others,
    ].join(" ");
    if (!(await ask({ title: "Delete this layout?", text, yes: "Delete", isDanger: true }))) return;
    // As it is now: a colleague's newer fields aren't deleted unseen, as the panel shows each change by itself.
    const saved = await erasing.save({ Path }, { etag: whole.data?.etag ?? null });
    if (saved.ok) {
      again("SheetDefs", "SheetFieldDefs");
      said(saved, `${nameOf(def)} is deleted.`);
      close();
    } else {
      const { error } = saved;
      const UsedBy = error instanceof ApiError && error.code === "in_use" ? error.problem.UsedBy : undefined;
      setFault(Array.isArray(UsedBy) ? holdingText(kindsOf(UsedBy)) : faultText(error));
      void whole.refetch();
    }
  };

  const mayEdit = may("Setup");
  const needs = missing("Setup");
  const found = whole.data?.data;
  const why = holding.length > 0 ? "It is in use. What uses it stands above." : found ? undefined : "It is still read.";
  return (
    <RecordPanel<{ Description: string }>
      title="Layout"
      about={kindName(SheetType)}
      first={{ Description: def.Description }}
      readOnly={!mayEdit}
      fields={() => [{ kind: "text", name: "Description", label: "Description", required: true, letters: 40 }]}
      faultOf={({ Description }) => nameFault(Description, SheetType)}
      onSave={({ Description }) => rename(Description)}
      isSaving={naming.isSaving}
      onClose={close}
      buttons={(isChanged) => {
        const first = isChanged ? { why: "Save or cancel the new description first." } : {};
        return (
          <>
            <Button
              {...first}
              onPress={() => {
                close();
                history.push(addressOf(SheetDefNum));
              }}
            >
              Edit
            </Button>
            <Button {...preview.blockedOf(def)} onPress={() => preview.show(def)}>
              Preview
            </Button>
            <Button {...first} {...needs} busy={isCopying} onPress={() => void copy(def).then((is) => is && close())}>
              Copy
            </Button>
            <Button
              kind="danger"
              {...first}
              {...(why && { why })}
              {...needs}
              busy={erasing.isSaving}
              onPress={() => void remove()}
            >
              Delete
            </Button>
          </>
        );
      }}
    >
      {fault && <p role="alert">{fault}</p>}
      {found ? (
        <Facts
          facts={[
            { name: "Page", value: pageOf(found.SheetDef) },
            { name: "Font", value: `${found.SheetDef.FontName} ${found.SheetDef.FontSize}` },
            { name: "Fields", value: String(found.Fields.length) },
            { name: "Languages", value: ["Default", ...languagesOf(found.Fields).map(languageName)].join(", ") },
            { name: "Use Mobile Layout", value: found.SheetDef.HasMobileLayout ? "Yes" : "No" },
          ]}
        />
      ) : whole.error ? (
        <Unread onRetry={() => void whole.refetch()} />
      ) : (
        <Loading />
      )}
      {found && isPaper(SheetType) && <Texts whole={found} />}
      <Section title="In use by">
        {areUnread && <Unread onRetry={retry}>What uses this layout couldn't be read whole.</Unread>}
        {uses ? <UsesList uses={uses} isWhole={!areUnread} /> : !areUnread && <Loading />}
      </Section>
    </RecordPanel>
  );
}

const beginning = (text: string) => {
  const words = text.trim().replace(/\s+/g, " ");
  return words.length > 60 ? `${words.slice(0, 60)}…` : words;
};

/** What of this layout would be missing on paper. Nothing stands there where all is well. */
export function Texts({ whole: { SheetDef, Fields } }: { whole: Whole }) {
  const tools = useMeasure();
  if (!tools) return null;
  const tooLong = tooLongIn(tools.measure, SheetDef, Fields);
  const fonts = unknownFontsIn(tools.letters, SheetDef, Fields);
  return (
    <>
      {tooLong.length > 0 && (
        <Section title={words.title}>
          <p className={styles.quiet}>{words.about}</p>
          <ul className={styles.uses}>
            {tooLong.map(({ text, language, lines }, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two can have the same words
              <li key={at}>
                {`“${beginning(text)}”${language ? ` (${languageName(language)})` : ""}: ${words.of(lines)}`}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {fonts.length > 0 && (
        <p>{`On paper this font is replaced by the nearest one, as the web app doesn't have it: ${fonts.join(", ")}. Lines can end elsewhere than in the Windows app.`}</p>
      )}
    </>
  );
}

function UsesList({ uses, isWhole }: { uses: readonly Use[]; isWhole: boolean }) {
  return (
    <>
      {uses.length > 0 ? (
        <ul className={styles.uses}>
          {uses.map(({ text }) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : (
        isWhole && <p>No setting names it.</p>
      )}
      <p className={styles.quiet}>
        Payment plans aren't counted here, nor the forms that patients fill on a shared device. If this is one of those
        forms, it isn't deleted, and you are told.
      </p>
    </>
  );
}

/** From the practice's lists, the laboratories and the templates of payment plans, which not everybody may read. */
function useUses(number: number): { uses: readonly Use[] | undefined; areUnread: boolean; retry: () => void } {
  const { lists, error, refetch } = useLists(...listsOfUses);
  const whole = { Query: { Limit: 1000 } };
  const laboratories = useApi("listLaboratories", whole, { old: { types: ["laboratory.*"] } });
  const templates = useApi("listPayPlanTemplates", whole, { old: { types: ["payplantemplate.*"] } });
  const reads = [laboratories, templates];
  const isReading = reads.some(({ data, error: trouble }) => !data && !trouble);
  return {
    uses:
      lists && !isReading
        ? usesOf(number, lists, laboratories.data?.data.Items ?? [], templates.data?.data.Items ?? [])
        : undefined,
    areUnread: Boolean((!lists && error) || reads.some(({ data, error: trouble }) => !data && trouble)),
    retry: () => {
      refetch();
      for (const one of reads) void one.refetch();
    },
  };
}
