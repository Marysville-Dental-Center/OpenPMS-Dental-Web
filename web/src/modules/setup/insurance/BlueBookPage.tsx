// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance Blue Book (FormInsBlueBookRules.cs, FormInsBlueBookRuleEdit.cs): what insurance out of network will allow, by what it paid before.

import { useState } from "react";
import { useApi } from "../../../app/data";
import { isPrefOn, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, SwitchField, TextField } from "../../../ui/Field";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { useTyping } from "../draft";
import { EditList } from "../EditList";
import setup from "../Setup.module.css";
import styles from "./Insurance.module.css";
import { type BlueBook, blueBookFault, features, hasLimit, methods, type Rule, rulesTo, ruleWords } from "./rules";

const limits: readonly { value: Rule["LimitType"]; text: string }[] = (
  ["None", "Years", "Months", "Weeks", "Days"] as const
).map((value) => ({ value, text: value }));

export function BlueBookPage() {
  const { lists, error } = useLists("Prefs");
  const answer = useApi("listInsBlueBookRules", { Query: { Limit: 1000 } }, { old: { types: ["insbluebookrule.*"] } });
  const wrong = error ?? answer.error;
  if (!lists || !answer.data) return wrong ? <p role="alert">{faultText(wrong)}</p> : <Loading />;
  const number = (name: string) => Number(prefOf(lists.Prefs, name) || 0);
  const stored: BlueBook = {
    feature: features[number("AllowedFeeSchedsAutomate")]?.value ?? "None",
    percent: String(number("InsBlueBookUcrFeePercent")),
    usesPlan: isPrefOn(lists.Prefs, "InsBlueBookUsePlanNumOverride"),
    method: number("InsBlueBookAllowedFeeMethod"),
    rules: (answer.data.data.Items as readonly Rule[])
      .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
      .map((rule) => ({ rule, limit: String(rule.LimitValue) })),
  };
  return <Page stored={stored} onSaved={() => void answer.refetch()} />;
}

function Page({ stored, onSaved }: { stored: BlueBook; onSaved: () => void }) {
  const { mine: draft, isChanged, set: put, newest, reset } = useTyping(stored);
  const [fault, setFault] = useState<string | null>(null);
  const { missing, may } = useRights();
  const { save, isSaving } = useSave("saveInsBlueBookRules");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  useUnsaved(isChanged);
  const isLocked = !may("Setup");
  const why = isLocked ? "You may look at it only." : undefined;
  const isBlueBook = draft.feature === "BlueBook";
  const set = (change: Partial<BlueBook>) => {
    put(change);
    setFault(null);
  };
  const setRule = (rule: Rule, change: { LimitType?: Rule["LimitType"]; limit?: string }) =>
    set({
      rules: draft.rules.map((one) =>
        one.rule.InsBlueBookRuleNum === rule.InsBlueBookRuleNum
          ? {
              rule: { ...rule, LimitType: change.LimitType ?? rule.LimitType },
              limit: change.LimitType === "None" ? "0" : (change.limit ?? one.limit),
            }
          : one,
      ),
    });
  const store = async () => {
    const wrong = blueBookFault(draft);
    if (wrong) return setFault(wrong);
    // They are saved all together, so the others go along as they are now.
    const now = newest();
    if (now.fault) return setFault(now.fault);
    const { feature, percent, usesPlan, method, rules } = now.mine;
    const isLegacy = feature === "LegacyBlueBook";
    const text =
      "Allowed fee schedules will now be set up for all insurance plans that do not already have one. The name of each fee schedule will exactly match the name of the carrier. Once created, allowed fee schedules can be easily managed from the fee schedules window.";
    const GenerateAllowedFeeScheds =
      isLegacy && (await ask({ title: "Set up fee schedules?", text, yes: "Set them up", no: "Not now" }));
    const saved = await save({
      Body: {
        AllowedFeeSchedsAutomate: feature,
        InsBlueBookUcrFeePercent: Number(percent),
        InsBlueBookUsePlanNumOverride: usesPlan,
        InsBlueBookAllowedFeeMethod: method,
        Rules: rulesTo(rules),
        GenerateAllowedFeeScheds,
      },
    });
    if (!saved.ok) return setFault(faultText(saved.error));
    const made = `Allowed fee schedules added: ${saved.data.PlanCount ?? 0}.`;
    tell({
      kind: "done",
      text: GenerateAllowedFeeScheds ? `The blue book is saved. ${made}` : "The blue book is saved.",
    });
    again("Prefs", "FeeScheds");
    onSaved();
  };
  return (
    <>
      <div>
        <h2>Insurance Blue Book Setup</h2>
        <p className={setup.quiet}>Setup &gt; Family / Insurance &gt; Insurance Blue Book</p>
        {isLocked && <p className={setup.quiet}>{why}</p>}
      </div>
      <Bar kind="info">
        For plans out of network: what the insurance will allow is estimated from what it paid before. The first rule
        with payments counts.
      </Bar>
      <Card title="Blue Book Feature" level={3}>
        <ChoiceField
          label="Feature"
          labelHidden
          value={draft.feature}
          choices={features}
          readOnly={isLocked}
          onChange={(feature) => set({ feature })}
        />
      </Card>
      <Card title="Rules" level={3}>
        <p className={setup.quiet}>Drag them into order. The first one is looked at first.</p>
        <EditList
          label="Rules"
          rows={draft.rules}
          rowKey={({ rule }) => rule.InsBlueBookRuleNum}
          nameOf={({ rule }) => Object.values(ruleWords(rule, true)).join(", ")}
          isQuiet={({ rule }) => rule.RuleType === "InsurancePlan" && !draft.usesPlan}
          onOrder={
            isLocked
              ? undefined
              : (keys) =>
                  set({
                    rules: keys.flatMap((key) => draft.rules.filter(({ rule }) => rule.InsBlueBookRuleNum === key)),
                  })
          }
          columns={[
            { id: "type", head: "RuleType", kind: "show", show: ({ rule }) => ruleWords(rule, draft.usesPlan).type },
            { id: "match", head: "Matching", kind: "show", show: ({ rule }) => ruleWords(rule, true).matching },
            {
              id: "limit",
              head: "Limit",
              kind: "show",
              show: ({ rule, limit }) => {
                if (!hasLimit(rule)) return "None";
                const name = ruleWords(rule, true).matching;
                return (
                  <span className={styles.limit}>
                    <TextField
                      label={`Limit of ${name}`}
                      labelHidden
                      letters={4}
                      align="right"
                      inputMode="numeric"
                      value={limit}
                      readOnly={isLocked || rule.LimitType === "None"}
                      onChange={(next) => setRule(rule, { limit: next })}
                    />
                    <ChoiceField
                      label={`Kind of limit of ${name}`}
                      labelHidden
                      value={rule.LimitType}
                      choices={limits}
                      readOnly={isLocked}
                      onChange={(LimitType) => setRule(rule, { LimitType })}
                    />
                  </span>
                );
              },
            },
          ]}
        />
      </Card>
      <Card title="Blue Book Settings" level={3}>
        <SwitchField
          label="Use Insurance Plan in hierarchy"
          checked={draft.usesPlan}
          why={why ?? (isBlueBook ? undefined : "Only with Blue Book.")}
          onChange={(usesPlan) => set({ usesPlan })}
        />
        <div className={styles.line}>
          <span>Allowed Fee Method</span>
          {isBlueBook && !isLocked ? (
            <Segments
              label="Allowed Fee Method"
              value={String(draft.method)}
              segments={methods.map((text, at) => ({ value: String(at), text }))}
              onChange={(value) => set({ method: Number(value) })}
            />
          ) : (
            <span>{methods[draft.method]}</span>
          )}
        </div>
        <TextField
          label="Standard Provider Fee Percent"
          hint="0 to 100"
          letters={4}
          align="right"
          inputMode="numeric"
          value={draft.percent}
          readOnly={isLocked || !isBlueBook}
          onChange={(percent) => set({ percent })}
        />
      </Card>
      {fault && <Bar kind="danger">{fault}</Bar>}
      <div className={styles.line}>
        <Button
          kind="primary"
          busy={isSaving}
          {...missing("Setup")}
          {...(!isChanged && !isLocked && { why: "Nothing was changed." })}
          onPress={() => void store()}
        >
          Save
        </Button>
        {isChanged && <Button onPress={reset}>Discard</Button>}
      </div>
    </>
  );
}
