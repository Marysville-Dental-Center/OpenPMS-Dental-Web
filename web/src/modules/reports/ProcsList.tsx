// SPDX-License-Identifier: AGPL-3.0-or-later
// Procedures Not Billed to Insurance: marked procedures become claims. The rules are in not-billed.ts.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { isPrefOn, prefOf } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { usePatient } from "../../app/patient";
import { addressFor } from "../../app/places";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import { MarkedBar } from "../../ui/MarkedBar";
import styles from "./ClaimsList.module.css";
import { NewClaimsPanel } from "./NewClaimsPanel";
import type { Names } from "./names";
import { groupsOf, procOf } from "./not-billed";
import type { Line } from "./table";
import type { ListProps, Work } from "./work";

const keyOf = (line: Line) => line.key;

/** What keeps every claim from being sent. */
function missingSetup({ lists: { Prefs } }: Names): string | undefined {
  if (!Number(prefOf(Prefs, "ClearinghouseDefaultDent"))) return "No default dental clearinghouse defined.";
  if (isPrefOn(Prefs, "ShowFeatureMedicalInsurance") && !Number(prefOf(Prefs, "ClearinghouseDefaultMed")))
    return "No default medical clearinghouse defined.";
  return undefined;
}

function List({ title, sheet, running, names }: ListProps) {
  const { Prefs } = names.lists;
  const [table] = running.run?.Tables ?? [];
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const [isAuto, setAuto] = useState(isPrefOn(Prefs, "ClaimProcsNotBilledToInsAutoGroup"));
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { select } = usePatient();
  const router = useRouter();
  const tell = useTell();
  if (!table) return null;
  const procs = sheet.lines.map((line) => procOf(table, line));
  const chosen = procs.filter(({ ProcNum }) => marked.has(ProcNum));
  const selected = new Set(sheet.lines.filter((_, at) => marked.has(procs[at]?.ProcNum ?? 0)).map(keyOf));

  const newClaims = () => {
    const known = chosen.filter(({ patient }) => patient !== null);
    if (known.length < chosen.length)
      tell({ kind: "warning", text: "No claim is made for a procedure whose patient no longer exists." });
    const within = known.filter(({ day }) => may("NewClaimsProcNotBilled", { day }));
    const locked = known.length - within.length;
    if (within.length === 0) {
      if (locked > 0)
        tell({
          kind: "danger",
          text: "No claims can be created because all procedure dates extend past the lock date for this report.",
        });
      return;
    }
    const groups = groupsOf(within, {
      isAuto,
      byClinic: !isPrefOn(Prefs, "EasyNoClinics"),
      byPlace: !isPrefOn(Prefs, "EasyHidePublicHealth"),
      // A Canadian claim has room for seven.
      most: prefOf(Prefs, "LanguageAndRegion").endsWith("CA") ? 7 : 0,
    });
    void open(
      <NewClaimsPanel
        groups={groups}
        locked={locked}
        onMade={(made) => {
          if (made > 0) running.again();
        }}
        onClose={close}
      />,
    );
  };
  const goToAccount = async (PatNum: number) => {
    await select(PatNum);
    router.history.push(addressFor("account", "", PatNum) ?? "/");
  };
  const why = missingSetup(names);
  return (
    <div className={styles.both}>
      <div className={styles.list}>
        <Grid
          label={title}
          rows={sheet.lines}
          columns={sheet.columns}
          rowKey={keyOf}
          selection="many"
          hasChecks
          selected={selected}
          onSelect={(keys) =>
            setMarked(
              new Set(sheet.lines.filter(({ key }) => keys.has(key)).map((line) => procOf(table, line).ProcNum)),
            )
          }
          menu={(lines) => {
            const [one] = lines;
            const proc = one && lines.length === 1 ? procOf(table, one) : undefined;
            return [
              ...(proc
                ? [
                    {
                      text: "Go to Account",
                      ...(proc.patient === null && { why: "The patient no longer exists." }),
                      onSelect: () => void goToAccount(proc.PatNum),
                    },
                  ]
                : []),
            ];
          }}
          startsCompact
          empty="No procedures in this period that aren't billed."
        />
        {chosen.length > 0 && (
          <MarkedBar count={chosen.length} onClear={() => setMarked(new Set())}>
            <Button kind="primary" why={why} {...missing("NewClaimsProcNotBilled")} onPress={newClaims}>
              New Claims
            </Button>
            <CheckField label="Automatically Group Procedures" checked={isAuto} onChange={setAuto} />
          </MarkedBar>
        )}
      </div>
    </div>
  );
}

export const notBilled: Work = { List };
