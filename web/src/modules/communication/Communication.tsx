// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything between the practice and one patient in one list (docs/pages/communication.md), with a text to send and how to reach them.
import { useId, useState } from "react";
import type { Schemas } from "../../api/types";
import type { PageProps } from "../../app/built";
import { useApi } from "../../app/data";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { Button, blockedText } from "../../ui/Button";
import { Card, Facts, PageHead } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import { CheckField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import { Empty, Failed, Loading, Locked, Nothing } from "../../ui/States";
import styles from "./Communication.module.css";
import { Lines } from "./Lines";
import { type Filter, filters, shownOf } from "./line";
import { type Gap, useCommunication } from "./reading";
import { SendText } from "./SendText";

/** How many lines at first, and how many more each time. */
const first = 12;
const step = 30;
const title = "Communication";
/** Any one of them lets somebody read the chart's phones and notes. */
const chartReaders = ["FamilyModule", "ChartModule", "AccountModule", "AppointmentsModule", "TPModule"] as const;

export function Communication({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <div className={styles.page}>
      <PageHead title={title} />
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient, above.</p>
      </Empty>
    </div>
  );
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const openPanel = useOpenPanel();
  const rights = useRights();
  const [filter, setFilter] = useState<Filter>("All");
  const [withAutomated, setAutomated] = useState(true);
  const [count, setCount] = useState(first);
  const [years, setYears] = useState(1);
  const [chosen, setChosen] = useState<number | null>(null);
  const [sentTo, setSentTo] = useState<number | null>(null);
  const {
    refusal,
    trouble,
    isOpen,
    isOn,
    lines,
    gaps,
    retry,
    isReading,
    isCut,
    from,
    contacts,
    hasContacts,
    rereadTexts,
  } = useCommunication(PatNum, {
    years,
    ContactNum: chosen,
    sentTo,
  });
  const patient = useApi(
    "getPatient",
    { Path: { PatNum } },
    { isOn: isOn && !rights.missingAny(chartReaders).needs, old: { types: ["patient.*"], PatNum } },
  );
  if (refusal)
    return (
      <div className={styles.page}>
        <PageHead title={title} />
        <Empty title={refusal.title}>
          <p>{refusal.text}</p>
        </Empty>
      </div>
    );

  if (trouble)
    return (
      <div className={styles.page}>
        <PageHead title={title} />
        <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
          <p>{trouble.text}</p>
        </Failed>
      </div>
    );

  if (!isOpen)
    return (
      <div className={styles.page}>
        <PageHead title={title} />
        <Loading />
      </div>
    );

  const contact = contacts.find(({ ContactNum }) => ContactNum === chosen) ?? contacts[0];
  const shown = lines && shownOf(lines, filter, withAutomated);
  const more = (shown?.length ?? 0) - count;
  const chart = patient.data?.data;
  const isTextOk = chart?.TxtMsgOk === "Unknown" ? "not said" : chart?.TxtMsgOk;
  return (
    <div className={styles.page}>
      <PageHead
        title={title}
        actions={
          <>
            <CheckField label="Automated" checked={withAutomated} onChange={setAutomated} />
            <Button
              icon="add"
              {...rights.missing("CommlogCreate")}
              onPress={() => void openPanel("commlog", { PatNum })}
            >
              Commlog
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                { text: "E-mail", icon: "mail", onSelect: () => void openPanel("email-compose", { PatNum }) },
                { text: "Letter", icon: "letter", onSelect: () => void openPanel("letters", { PatNum }) },
              ]}
            >
              More ways to write
            </MenuButton>
          </>
        }
      >
        <Filters
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setCount(first);
          }}
        />
      </PageHead>
      <div className={styles.columns}>
        <section className={styles.list} aria-label="What was said and written">
          {shown && shown.length > 0 && <Lines lines={shown.slice(0, count)} />}
          {shown?.length === 0 && !isReading && (
            <Nothing>{`Nothing ${filter === "All" ? "" : "of this kind "}since ${shortDate(from)}.`}</Nothing>
          )}
          {isReading && <Loading />}
          <Gaps gaps={gaps} retry={retry} />
          {isCut && (
            <p className={styles.quiet}>
              There is more in this time than can be shown here. Use the Windows app for it.
            </p>
          )}
          {shown && (
            <div className={styles.further}>
              {more > 0 ? (
                <Button kind="subtle" onPress={() => setCount(count + step)}>{`Show more (${more})`}</Button>
              ) : (
                <Button
                  kind="subtle"
                  busy={isReading}
                  onPress={() => {
                    setYears(years + 1);
                    setCount(count + step);
                  }}
                >{`Show what was before ${shortDate(from)}`}</Button>
              )}
            </div>
          )}
        </section>
        <div className={styles.side}>
          <SendText
            PatNum={PatNum}
            patient={{
              name: [chart?.FName, chart?.LName].filter(Boolean).join(" "),
              phone: chart?.WirelessPhone ?? "",
              isTextOk,
            }}
            isReady={hasContacts}
            contacts={contacts}
            contact={contact}
            onContact={setChosen}
            onSent={(text) => {
              if (text.PatNum !== PatNum && text.ContactNum) setSentTo(text.ContactNum);
              rereadTexts();
            }}
          />
          <Contact chart={chart} error={patient.error} />
        </div>
      </div>
    </div>
  );
}

/** As Segments, which make a menu of more than five. */
function Filters({ value, onChange }: { value: Filter; onChange: (filter: Filter) => void }) {
  const name = useId();
  return (
    <fieldset className={styles.filters}>
      <legend className="only-read">Show</legend>
      {filters.map((one) => (
        <label key={one} className={styles.filter}>
          <input
            type="radio"
            name={name}
            className="only-read"
            checked={one === value}
            onChange={() => onChange(one)}
          />
          {one}
        </label>
      ))}
    </fieldset>
  );
}

function Gaps({ gaps, retry }: { gaps: readonly Gap[]; retry: () => void }) {
  if (gaps.length === 0) return null;
  return (
    <div className={styles.gaps} role="status">
      {gaps.map(({ what, needs, trouble }) => (
        <p key={what} className={styles.quiet}>
          {needs ? `${what}: not shown to you. ${blockedText({ needs })}` : `${what}: ${trouble}`}
        </p>
      ))}
      {gaps.some(({ trouble }) => trouble) && <Button onPress={retry}>Retry</Button>}
    </div>
  );
}

const methods: Record<Schemas["ContactMethod"], string> = {
  None: "",
  DoNotCall: "Do not call",
  HmPhone: "Hm Phone",
  WkPhone: "Wk Phone",
  WirelessPh: "Wireless Ph",
  Email: "E-mail",
  SeeNotes: "See notes",
  Mail: "Mail",
  TextMessage: "Text message",
};
const languages = new Intl.DisplayNames("en-US", { type: "language", fallback: "code" });
/** eng as English. A practice may also write a language of its own. */
function languageName(code: string | undefined): string {
  if (!code) return "";
  try {
    return languages.of(code) ?? code;
  } catch {
    return code;
  }
}

function Contact({ chart, error }: { chart: Schemas["Patient"] | undefined; error: unknown }) {
  const { missingAny, isKnown } = useRights();
  const blocked = missingAny(chartReaders);
  if (isKnown && blocked.needs)
    return (
      <Card title="Contact" icon="call">
        <Locked {...blocked} />
      </Card>
    );
  const note = chart?.AddrNote?.trim();
  return (
    <Card title="Contact" icon="call">
      {chart ? (
        <Facts
          facts={[
            { name: "Wireless Ph", value: chart.WirelessPhone },
            { name: "Hm Phone", value: chart.HmPhone },
            { name: "Wk Phone", value: chart.WkPhone },
            { name: "E-mail", value: chart.Email },
            { name: "Contact Method", value: methods[chart.PreferContactMethod ?? "None"] },
            { name: "Language", value: languageName(chart.Language) },
            { name: "Addr/Ph Note", value: note && <strong className={styles.warns}>{note}</strong> },
          ]}
        />
      ) : error ? (
        <p role="alert">{troubleOf(error).title}</p>
      ) : (
        <Loading />
      )}
    </Card>
  );
}
