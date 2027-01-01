// SPDX-License-Identifier: AGPL-3.0-or-later
// Collections: accounts that are late, those at the agency, and those that never go there (docs/pages/collections.md).

import { useCallback, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { asCsv, asText, keep, type Sheet } from "../../../app/exports";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { usePrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import { ChoiceField, TextField } from "../../../ui/Field";
import type { GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { PickManyField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import { useAsDefault } from "../asDefault";
import styles from "../Billing.module.css";
import { AccountList } from "../collections/AccountList";
import * as rules from "../collections/accounts";
import { History } from "../collections/History";
import { countText, type Served, servedOf } from "../collections/sending";
import { UpdateAgency } from "../collections/UpdateAgency";
import { type Done, type Told, useSendToAgency } from "../collections/useSendToAgency";
import { clinicAtFirst, useWords, type Words } from "../lists";
import { Needs, Trouble, useGoToAccount, wordsFor } from "../parts";
import { useAging } from "../useAging";
import { useAll } from "../useAll";

export default function Collections() {
  const { missing } = useRights();
  const { needs } = missing("Billing");
  const { words, error, refetch } = useWords();
  const { lists } = useLists("Programs", "ProgramProperties", "Prefs", "Defs");
  if (needs) return <Needs title="Collections" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words || !lists) return <Loading />;
  return <Accounts words={words} lists={lists} />;
}

type Lists = NonNullable<ReturnType<typeof useLists<"Programs" | "ProgramProperties" | "Prefs" | "Defs">>["lists"]>;
const tabs: Readonly<Record<rules.Tab, string>> = { unsent: "Unsent", sent: "Sent", excluded: "Excluded" };
const labels: Readonly<Record<rules.Tab, string>> = {
  unsent: "Accounts not sent to the agency",
  sent: "Accounts at the agency",
  excluded: "Accounts that are not to be sent",
};
const printed = { unsent: "CollectionsUnsent", sent: "CollectionsSent", excluded: "CollectionsExcluded" } as const;
const nobody: ReadonlySet<Key> = new Set();

function Accounts({ words, lists }: { words: Words; lists: Lists }) {
  const today = useToday();
  const tell = useTell();
  const goToAccount = useGoToAccount();
  const { open } = useSidePanel();
  const { missing } = useRights();
  const [{ view }, setAddress] = useAddress();
  const isHistory = view === "history";
  const tab: rules.Tab = view === "sent" || view === "excluded" ? view : "unsent";

  const billingTypes = useMemo(() => rules.billingTypesOf(words.defs("BillingTypes")), [words]);
  /** Also those that were hidden since somebody saved them as default. */
  const typesToChoose = useMemo(() => {
    const saved = words.pref("ArManagerBillingTypes").split(",").map(Number);
    const hidden = lists.Defs.filter(
      (one) => one.Category === "BillingTypes" && one.IsHidden && saved.includes(one.DefNum),
    );
    return [
      ...billingTypes.others.map(({ num, name }) => ({ value: num, text: name })),
      ...hidden.map(({ DefNum }) => ({ value: DefNum, text: words.def(DefNum) })),
    ];
  }, [words, lists, billingTypes]);
  const [filters, setFilters] = useState(() =>
    rules.filtersFrom(words.pref, new Set(typesToChoose.map(({ value }) => value))),
  );
  const filter = filters[tab];
  const set = (more: Partial<rules.Filter>) => setFilters({ ...filters, [tab]: { ...filter, ...more } });
  // FormArManager:75: at the headquarters the accounts without a clinic.
  const [clinic, setClinic] = useState(() => clinicAtFirst(words, "Unassigned"));
  const [hasNumbers, setNumbers] = useState(() => words.isOn("ReportsShowPatNum"));
  const [marked, setMarked] = useState<ReadonlySet<Key>>(nobody);
  const [told, setTold] = useState<Told | null>(null);
  const grid = useRef<GridHandle>(null);
  const { print, paper } = usePrintList();
  const sheet = useRef<() => Sheet<rules.Account>>(null);

  const query = useMemo(() => (clinic === null ? {} : { ClinicNums: [clinic] }), [clinic]);
  const { items: accounts, error, refetch } = useAll("listReceivableAccounts", query);
  const aging = useAging(() => void refetch());

  const byTab = useMemo(() => {
    const shown: Record<rules.Tab, rules.Account[]> = { unsent: [], sent: [], excluded: [] };
    for (const one of accounts ?? []) {
      const at = rules.tabOf(one, billingTypes);
      if (rules.isShown(one, filters[at], at, today)) shown[at].push(one);
    }
    return shown;
  }, [accounts, billingTypes, filters, today]);

  // ---- The agency ----
  const program = lists.Programs.find(({ ProgName }) => ProgName === "Transworld");
  const served: Served = useMemo(
    () => servedOf(lists.ProgramProperties, program?.ProgramNum, words.hasClinics),
    [lists, program, words],
  );
  const services = rules.services.filter(({ value }) =>
    clinic !== null || !words.hasClinics
      ? served(clinic).has(value)
      : words.clinicChoices.some(({ value: num }) => served(num).has(value)),
  );
  const clientIds = useMemo(
    () => [
      ...new Set(
        lists.ProgramProperties.filter(
          (one) =>
            one.ProgramNum === program?.ProgramNum &&
            ["ClientIdAccelerator", "ClientIdCollection"].includes(one.PropertyDesc) &&
            one.PropertyValue,
        ).map(({ PropertyValue }) => PropertyValue),
      ),
    ],
    [lists, program],
  );
  const [wanted, setService] = useState<rules.Service | null>(null);
  const service = services.find(({ value }) => value === wanted) ?? services[0];
  const agencyOff = !program?.Enabled
    ? "The program link Transworld is not enabled."
    : aging.progress
      ? "Aging runs now. Wait until the balances are new."
      : null;
  const sendOff =
    agencyOff ??
    (billingTypes.collection === null
      ? "No billing type is for collections. Mark one with C in Setup, Definitions, Billing Types."
      : !service
        ? "No service of the agency is set up."
        : null);

  const { send, isSending } = useSendToAgency(served);
  const show = (tab: rules.Tab | "history") => {
    setMarked(nobody);
    setTold(null);
    setAddress({ view: tab === "unsent" ? undefined : tab });
  };
  const finish = useCallback(
    ({ told, stays }: Done) => {
      setTold(told);
      setMarked(new Set(stays));
      void refetch();
    },
    [refetch],
  );
  const sendThem = async (some: readonly rules.Account[]) => {
    if (!service) return;
    setTold(null);
    const done = await send(some, service.value);
    if (done) finish(done);
  };
  const update = (some: readonly rules.Account[]) =>
    open(<UpdateAgency accounts={some} billingTypes={billingTypes} onDone={finish} />, {
      name: `update agency ${some.map(({ PatNum }) => PatNum).join()}`,
    });

  // ---- Excluded and back ----
  const setType = useSave("setFamilyBillingType").save;
  const unsentType = Number(words.pref("TransworldPaidInFullBillingType")) || null;
  const markOff =
    tab === "unsent"
      ? billingTypes.excluded === null &&
        'There is no "Excluded" billing type. Mark one with CE in Setup, Definitions, Billing Types.'
      : unsentType === null &&
        "No billing type for accounts that are paid in full is set in the program link Transworld.";
  const mark = async (some: readonly rules.Account[]) => {
    const isToExclude = tab === "unsent";
    const BillingType = isToExclude ? billingTypes.excluded : unsentType;
    if (BillingType === null) return;
    const failed: { PatNum: number; text: string }[] = [];
    for (const { PatNum } of some) {
      const saved = await setType({
        Path: { PatNum },
        Body: { BillingType, Reason: isToExclude ? "MarkedExcluded" : "MarkedNotExcluded" },
      });
      if (!saved.ok) failed.push({ PatNum, text: wordsFor(saved.error) });
    }
    const done = some.length - failed.length;
    if (done > 0) tell({ kind: "done", text: `${countText(done)} marked ${isToExclude ? "excluded" : "unsent"}.` });
    const lines = [...new Set(failed.map(({ text }) => text))];
    finish({
      told:
        failed.length > 0 ? { kind: "danger", lines: [`${countText(failed.length)} not changed.`, ...lines] } : null,
      stays: failed.map(({ PatNum }) => PatNum),
    });
  };

  const savePrefs = useSave("savePreferences").save;
  const defaults = useAsDefault(lists.Prefs);
  const saveDefaults = async () => {
    const changed = rules.defaultsToSave(filters, defaults.begun);
    const saved = await defaults.send(changed, (Items) => savePrefs({ Body: { Items } }));
    if (saved && !saved.ok) return setTold({ kind: "danger", lines: [wordsFor(saved.error)] });
    tell({ kind: "done", text: "Settings saved." });
  };

  const why = (reason: string | false | null) => (reason ? { why: reason } : {});
  const markText = tab === "unsent" ? "Mark Excluded" : "Mark Unsent";
  const menu = (some: readonly rules.Account[]): MenuEntries => {
    const [one] = some;
    return [
      ...(one && some.length === 1
        ? [
            {
              text: "Go to Account",
              icon: "account" as const,
              onSelect: () => goToAccount(one.PatNum),
              ...missing("AccountModule"),
            },
          ]
        : []),
      ...(tab === "sent"
        ? [{ text: "Update Agency", onSelect: () => update(some), ...why(agencyOff) }]
        : [
            {
              text: service ? `Send to Agency (${service.text})` : "Send to Agency",
              icon: "mail" as const,
              onSelect: () => void sendThem(some),
              ...why(sendOff),
            },
            { text: markText, onSelect: () => void mark(some), ...why(markOff) },
          ]),
    ];
  };
  const exportAs = (kind: "csv" | "txt") => {
    const list = sheet.current?.();
    if (!list) return;
    if (kind === "csv") keep(`${list.title}.csv`, asCsv([list]), "text/csv");
    else keep(`${list.title}.txt`, asText([list]), "text/plain");
  };
  const head = (
    <PageHead
      title="Collections"
      actions={
        <>
          {!isHistory && (
            <Button busy={aging.progress !== null} onPress={() => void aging.runAgain()} {...missing("AccountModule")}>
              Run Aging
            </Button>
          )}
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              ...(isHistory
                ? []
                : [
                    { text: "Export .csv", onSelect: () => exportAs("csv") },
                    { text: "Export .txt", onSelect: () => exportAs("txt") },
                    {
                      text: "Print",
                      icon: "print" as const,
                      onSelect: () =>
                        void print({
                          grid,
                          log: { Kind: printed[tab] },
                          title: "Accounts Receivable",
                          about: [labels[tab], `Run on ${shortDate(today)}`],
                          isAcross: true,
                        }),
                    },
                    { text: "Save As Default", onSelect: () => void saveDefaults() },
                    "line" as const,
                  ]),
              { text: "Show PatNums", isChecked: hasNumbers, onSelect: () => setNumbers(!hasNumbers) },
            ]}
          >
            More in Collections
          </MenuButton>
        </>
      }
    >
      <Segments
        label="View"
        value={isHistory ? "history" : tab}
        segments={[
          ...(["unsent", "sent", "excluded"] as const).map((value) => ({
            value,
            text: accounts ? `${tabs[value]} ${byTab[value].length}` : tabs[value],
          })),
          { value: "history" as const, text: "History" },
        ]}
        onChange={show}
      />
    </PageHead>
  );
  if (isHistory)
    return (
      <div className={styles.page}>
        {head}
        <History words={words} hasNumbers={hasNumbers} clientIds={clientIds} />
      </div>
    );
  return (
    <div className={styles.page}>
      {paper}
      {head}
      <div className={styles.filters}>
        {words.hasClinics && (
          <ChoiceField
            label="Clinic"
            value={clinic ?? -1}
            choices={[{ value: -1, text: "All clinics" }, ...words.clinicChoices]}
            onChange={(num) => {
              setClinic(num < 0 ? null : num);
              setMarked(nobody);
            }}
          />
        )}
        <ChoiceField label="Account Age" value={filter.age} choices={rules.ages} onChange={(age) => set({ age })} />
        {tab === "unsent" && (
          <PickManyField
            label="Billing Types"
            things="types"
            none="All"
            choices={typesToChoose}
            values={filter.billingTypes}
            onChange={(types) => set({ billingTypes: types })}
          />
        )}
        {tab === "sent" && (
          <PickManyField
            label="Last Trans Type"
            things="types"
            none="All"
            choices={rules.sentTypes.map((value) => ({ value, text: rules.transText(value) }))}
            values={filter.transTypes}
            onChange={(transTypes) => set({ transTypes })}
          />
        )}
        <PickManyField
          label="Providers"
          things="providers"
          none="All"
          choices={words.providers.map(({ num, abbr, name }) => ({ value: num, text: name, short: abbr }))}
          values={filter.provs}
          onChange={(provs) => set({ provs })}
        />
        <MoneyField
          key={`${tab} balance`}
          label="Minimum Balance"
          min={-99_999_900}
          max={99_999_900}
          value={filter.minBal}
          onChange={ifRead((minBal) => minBal !== null && set({ minBal }))}
        />
        <TextField
          key={`${tab} days`}
          label="Days Since Last Payment"
          letters={6}
          align="right"
          inputMode="numeric"
          value={filter.days === 0 ? "" : String(filter.days)}
          onChange={(text) => /^\d{0,5}$/.test(text) && set({ days: Number(text) })}
        />
        {tab !== "sent" && (
          <PickManyField
            label="Exclude"
            things="kinds"
            none="Nothing"
            choices={rules.excludes}
            values={filter.excludes}
            onChange={(some) => set({ excludes: some })}
          />
        )}
        {tab !== "sent" && services.length > 0 && (
          <ChoiceField label="Send to" value={service?.value ?? null} choices={services} onChange={setService} />
        )}
      </div>
      {aging.progress && <Bar kind="info">{aging.progress}</Bar>}
      {aging.wrong && <Bar kind="warning">{`${aging.wrong} The balances shown are those from before.`}</Bar>}
      {told && (
        <Bar kind={told.kind} onClose={() => setTold(null)}>
          <span className={styles.words}>{told.lines.join("\n")}</span>
        </Bar>
      )}
      {error && !accounts ? (
        <Trouble error={error} onRetry={() => void refetch()} />
      ) : !accounts ? (
        <Loading>Loading the accounts</Loading>
      ) : (
        <AccountList
          key={tab}
          label={labels[tab]}
          tab={tab}
          accounts={byTab[tab]}
          words={words}
          today={today}
          hasNumbers={hasNumbers}
          marked={marked}
          onMark={setMarked}
          sheet={sheet}
          handle={grid}
          onOpen={({ PatNum }) => goToAccount(PatNum)}
          menu={menu}
          actions={(some) =>
            tab === "sent" ? (
              <Button kind="primary" onPress={() => update(some)} {...why(agencyOff)}>
                Update Agency
              </Button>
            ) : (
              <>
                <Button kind="primary" busy={isSending} onPress={() => void sendThem(some)} {...why(sendOff)}>
                  Send to Agency
                </Button>
                <Button onPress={() => void mark(some)} {...why(markOff)}>
                  {markText}
                </Button>
              </>
            )
          }
        />
      )}
    </div>
  );
}
