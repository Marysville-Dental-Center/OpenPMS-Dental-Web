// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's insurance plans (FormInsPlans); with a procedure code in the address, how each plan bills that code (FormInsPlansOverrides).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ask as readNow } from "../../api/client";
import type { Operations, Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useTell } from "../../app/notice";
import { useRights } from "../../app/rights";
import { screensNow, useSave } from "../../app/saving";
import { narrow, upright, useMedia } from "../../app/useMedia";
import { useSettled } from "../../app/usePatientSearch";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { CheckField, TextField } from "../../ui/Field";
import type { Arrangement, Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { phoneText } from "../../ui/phone";
import { Segments } from "../../ui/Segments";
import { Loading } from "../../ui/States";
import styles from "./Plans.module.css";
import { counted, troubleText } from "./words";

type Plan = Schemas["InsPlanShown"];
type Query = NonNullable<Operations["listInsPlansShown"]["Query"]>;

/** So many at first, as in the window. Then a thousand at once, which is the most of one answer. */
const first = 200;
const most = 1_000;

/** As many letters as a plan has in the field. */
const fields = [
  ["EmpName", "Employer", 255],
  ["CarrierName", "Carrier", 255],
  ["GroupName", "Group Name", 50],
  ["GroupNum", "Group Num", 50],
  ["PlanNumHas", "Ins Plan ID", 20],
  ["TrojanID", "Trojan ID", 100],
] as const;
type Name = (typeof fields)[number][0];
const nothing: Readonly<Record<Name, string>> = {
  EmpName: "",
  CarrierName: "",
  GroupName: "",
  GroupNum: "",
  PlanNumHas: "",
  TrojanID: "",
};

const overrides: Readonly<Record<string, string>> = { "0": "Bill to Ins", "1": "Do not usually bill to Ins" };

const numberIn = (text: string | undefined): number | undefined =>
  /^[1-9]\d{0,14}$/.test(text ?? "") ? Number(text) : undefined;

export function InsurancePlansPage() {
  const router = useRouter();
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const [address, setAddress] = useAddress();
  const CodeNum = numberIn(address.code);
  const { missing, missingAny } = useRights();
  const { lists } = useLists("Programs", "ProcedureCodes");
  const code = lists?.ProcedureCodes.find((one) => one.CodeNum === CodeNum);
  const hasTrojan = lists?.Programs.some((one) => one.ProgName === "Trojan" && one.Enabled) ?? false;

  // What is typed stays on the page: a group's name may be that of a person.
  const [typed, setTyped] = useState(nothing);
  const settled = useSettled(typed);
  const [OrderBy, setOrder] = useState<"Employer" | "Carrier">("Employer");
  const [WithHidden, setHidden] = useState(false);
  const [{ Offset, Limit }, setPart] = useState({ Offset: 0, Limit: first });
  const begin = () => setPart({ Offset: 0, Limit: first });
  const query: Query = {
    ...Object.fromEntries(
      Object.entries(settled)
        .map(([name, text]) => [name, text.trim()])
        .filter(([, text]) => text),
    ),
    ...(WithHidden && { WithHidden }),
    ...(CodeNum && { CodeNum }),
    OrderBy,
    ...(Offset > 0 && { Offset }),
    Limit,
  };
  const answer = useApi("listInsPlansShown", { Query: query }, { keepsLast: true });
  const rows = answer.data?.data.Items ?? [];
  const count = answer.data?.data.Count ?? 0;

  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const columns = useMemo((): readonly Column<Plan>[] => {
    const less = (isNarrow || CodeNum !== undefined) && { isExtra: true };
    const least = isUpright && { isExtra: true };
    return [
      { id: "employer", head: "Employer", width: 120, grow: 2, text: (one) => one.EmpName ?? "" },
      {
        id: "carrier",
        head: "Carrier",
        width: 130,
        grow: 2,
        text: (one) => one.CarrierName,
        look: () => ({ isBold: true }),
      },
      { id: "phone", head: "Phone", width: 104, ...less, text: (one) => phoneText(one.Phone) },
      { id: "address", head: "Address", width: 110, grow: 1, isExtra: true, text: (one) => one.Address },
      { id: "city", head: "City", width: 84, ...less, text: (one) => one.City },
      { id: "state", head: "ST", width: 40, ...less, text: (one) => one.State },
      { id: "zip", head: "Zip", width: 60, isExtra: true, text: (one) => one.Zip },
      { id: "groupnum", head: "Group#", width: 80, text: (one) => one.GroupNum },
      { id: "groupname", head: "Group Name", width: 110, grow: 1, ...least, text: (one) => one.GroupName },
      {
        id: "noe",
        head: "noE",
        width: 48,
        isExtra: true,
        text: (one) => (one.NoSendElect === "NoSendElect" ? "Yes" : ""),
        hint: () => "Claims aren't sent electronically to this carrier",
      },
      { id: "elect", head: "ElectID", width: 64, ...less, text: (one) => one.ElectID },
      {
        id: "subscribers",
        head: "Subs",
        width: 52,
        align: "right",
        text: (one) => String(one.SubscriberCount),
        sortBy: (one) => one.SubscriberCount,
      },
      {
        id: "network",
        head: "In Net",
        width: 56,
        ...less,
        // PPO, flat copay and capitation.
        text: (one) => (["p", "f", "c"].includes(one.PlanType.trim().toLowerCase()) ? "Yes" : ""),
      },
      ...(hasTrojan
        ? [{ id: "trojan", head: "TrojanID", width: 76, ...least, text: (one: Plan) => one.TrojanID }]
        : []),
      ...(WithHidden
        ? [{ id: "hidden", head: "Hidden", width: 60, text: (one: Plan) => (one.IsHidden ? "Yes" : "") }]
        : []),
      ...(CodeNum
        ? [
            {
              id: "override",
              head: "Override",
              width: 170,
              text: (one: Plan) => (one.NoBillIns ? (overrides[one.NoBillIns] ?? one.NoBillIns) : ""),
            },
          ]
        : []),
    ];
  }, [isNarrow, isUpright, hasTrojan, WithHidden, CodeNum]);

  const hiding = useSave("hideUnusedInsPlans");
  const setting = useSave("setInsPlanPreferences", { record: "the overrides" });
  const reread = () => void memory.invalidateQueries({ queryKey: ["listInsPlansShown"] });
  const openPlan = (one: Plan) => router.history.push(`/insurance/plans/${one.PlanNum}`);

  const hideUnused = async () => {
    let unused: number;
    try {
      unused = (await readNow("countUnusedInsPlans", {})).data.Count;
    } catch (error) {
      tell({ kind: "danger", text: troubleText(error) });
      return;
    }
    if (unused === 0) {
      tell({ kind: "info", text: "All plans are in use." });
      return;
    }
    const isSure = await ask({
      title: `Hide ${counted(unused, "plan")}?`,
      text: `${counted(unused, "plan that isn't", "plans that aren't")} in use by any subscribers ${unused === 1 ? "was" : "were"} found. Each can be shown again in its own page.`,
      yes: "Hide",
    });
    if (!isSure) return;
    const saved = await hiding.save({}, { screens: screensNow(memory, ["listInsPlansShown"]) });
    if (!saved.ok) reread();
    tell(
      saved.ok
        ? { kind: "done", text: `Hidden: ${counted(saved.data.Count, "plan")}` }
        : { kind: "danger", text: troubleText(saved.error) },
    );
  };

  const mayMerge = missing("InsPlanMerge");
  const mayCombine = (of: readonly Plan[]): Blocked =>
    mayMerge.needs || mayMerge.why
      ? mayMerge
      : of.length === 2
        ? {}
        : { why: "Two at a time: mark the one that goes and the one that stays." };
  /** The one with more subscribers is proposed to stay. The page that combines them shows both, and lets one change it. */
  const goCombine = (of: readonly Plan[]) => {
    const [into, from] = [...of].sort((one, other) => other.SubscriberCount - one.SubscriberCount);
    if (into && from) router.history.push(`/tools/merge/insurance-plans?from=${from.PlanNum}&into=${into.PlanNum}`);
  };

  const mayOverride = missingAny(["ProcCodeEdit", "InsPlanEdit"]);
  const override = async (of: readonly Plan[], ValueString: "0" | "1" | null) => {
    if (!CodeNum) return;
    const plans = counted(of.length, "insurance plan");
    const isSure = await ask(
      ValueString === null
        ? {
            title: `Delete the override for ${plans}?`,
            text: `They then bill ${code?.ProcCode ?? "the code"} as the code itself says.`,
            yes: "Delete",
            isDanger: true,
          }
        : {
            title: `Set the override to "${overrides[ValueString]}" for ${plans}?`,
            text: `It counts for ${code?.ProcCode ?? "this code"}, whatever the code itself says.`,
            yes: "Set",
          },
    );
    if (!isSure) return;
    const saved = await setting.save(
      { Body: { PlanNums: of.map((one) => one.PlanNum), FKeyType: "ProcCodeNoBillIns", FKey: CodeNum, ValueString } },
      { screens: screensNow(memory, ["listInsPlansShown"]) },
    );
    if (!saved.ok) reread();
    tell(saved.ok ? { kind: "done", text: `Done for ${plans}` } : { kind: "danger", text: troubleText(saved.error) });
  };
  const ways = [
    ["1", "Don't Bill"],
    ["0", "Bill To Ins"],
    [null, "Delete overrides"],
  ] as const;
  const overrideEntries = (of: readonly Plan[]): MenuEntries =>
    ways.map(([value, text]) => ({
      text,
      ...mayOverride,
      isDanger: value === null,
      onSelect: () => void override(of, value),
    }));

  const menu = (of: readonly Plan[]): MenuEntries => {
    const [one] = of;
    if (!one) return [];
    return [
      ...(of.length === 1 ? [{ text: "Open", keys: "Enter", onSelect: () => openPlan(one) }] : []),
      ...(CodeNum
        ? overrideEntries(of)
        : [
            { text: "Combine", ...mayCombine(of), onSelect: () => goCombine(of) },
            ...(of.length === 1
              ? [
                  {
                    text: "Move Subscribers",
                    ...missing("InsPlanChangeSubsc"),
                    onSelect: () => router.history.push(`/tools/move-subscribers?from=${one.PlanNum}`),
                  },
                ]
              : []),
          ]),
    ];
  };
  const last = Offset + rows.length;
  return (
    <div className={styles.page}>
      <PageHead
        title={CodeNum ? "Insurance Plans Overrides" : "Insurance Plans"}
        about={
          CodeNum
            ? `"Do not usually bill to Ins" for ${code ? `${code.ProcCode}, ${code.Descript}` : "this code"}, plan by plan`
            : undefined
        }
        actions={
          CodeNum ? (
            <Button onPress={() => setAddress({ code: undefined })}>All plans without the code</Button>
          ) : (
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: "Move Subscribers",
                  ...missing("InsPlanChangeSubsc"),
                  onSelect: () => router.history.push("/tools/move-subscribers"),
                },
                { text: "Hide Unused", ...missing("InsPlanEdit"), onSelect: () => void hideUnused() },
              ]}
            >
              More for the insurance plans
            </MenuButton>
          )
        }
      />
      <search className={styles.filters}>
        {fields
          .filter(([name]) => name !== "TrojanID" || hasTrojan)
          .map(([name, label, maxLength]) => (
            <TextField
              key={name}
              label={label}
              letters={name === "PlanNumHas" ? 8 : 14}
              maxLength={maxLength}
              value={typed[name]}
              onChange={(text) => {
                setTyped({ ...typed, [name]: text });
                begin();
              }}
            />
          ))}
        <Segments
          label="Order By"
          value={OrderBy}
          segments={[
            { value: "Employer", text: "By employer" },
            { value: "Carrier", text: "By carrier" },
          ]}
          onChange={(next) => {
            setOrder(next);
            begin();
          }}
        />
        <CheckField
          label="Show Hidden"
          checked={WithHidden}
          onChange={(next) => {
            setHidden(next);
            begin();
          }}
        />
      </search>
      {answer.data ? (
        <>
          {answer.error && (
            <Bar kind="warning" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
              The list couldn't be read again. What stands here may be old.
            </Bar>
          )}
          <div className={styles.list} aria-busy={answer.isPlaceholderData}>
            <Grid
              label="Insurance Plans"
              rows={rows}
              columns={columns}
              rowKey={(one) => one.PlanNum}
              selection="many"
              hasChecks
              selected={selected}
              onSelect={setSelected}
              arrangement={arrangement}
              onArrange={setArrangement}
              onOpen={openPlan}
              menu={menu}
              actions={(of) =>
                CodeNum ? (
                  ways.map(([value, text]) => (
                    <Button
                      key={text}
                      kind={value === null ? "danger" : "plain"}
                      busy={setting.isSaving}
                      {...mayOverride}
                      onPress={() => void override(of, value)}
                    >
                      {text}
                    </Button>
                  ))
                ) : (
                  <Button kind="primary" {...mayCombine(of)} onPress={() => goCombine(of)}>
                    Combine
                  </Button>
                )
              }
              empty="No plan fits."
            />
          </div>
          <p className={styles.foot} role="status">
            {count === 0
              ? "No plans"
              : Offset === 0 && last >= count
                ? counted(count, "plan")
                : `${(Offset + 1).toLocaleString("en-US")} to ${last.toLocaleString("en-US")} of ${counted(count, "plan")}`}
            {Offset > 0 && (
              <Button kind="link" onPress={() => setPart({ Offset: Math.max(0, Offset - most), Limit: most })}>
                {`Previous ${most.toLocaleString("en-US")}`}
              </Button>
            )}
            {last < count && (
              <Button
                kind="link"
                onPress={() =>
                  setPart(Limit < most ? { Offset: 0, Limit: most } : { Offset: Offset + most, Limit: most })
                }
              >
                {Limit < most
                  ? count > most
                    ? `Show ${most.toLocaleString("en-US")}`
                    : "Get All"
                  : `Next ${most.toLocaleString("en-US")}`}
              </Button>
            )}
          </p>
        </>
      ) : answer.error ? (
        <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
      ) : (
        <Loading />
      )}
    </div>
  );
}
