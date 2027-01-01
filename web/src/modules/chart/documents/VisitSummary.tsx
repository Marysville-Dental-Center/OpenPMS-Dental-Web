// SPDX-License-Identifier: AGPL-3.0-or-later
// Visit Summary: the page that the patient takes home, printed, e-mailed or kept. After DocumentWindows.WriteVisitSummary of the Windows app.
import { useMemo, useState } from "react";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useOpenPanel } from "../../../app/panels";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { type Day, longDate, shortDate, useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { timeTo } from "../../../ui/times";
import { ownTexts } from "./aftercare";
import { Filing, type FromChart, OfChart, type Out, WrittenDocument } from "./Document";
import { Medicines } from "./medicines";
import { namesOf, sourcesOf, visitDays } from "./sources";
import { useLetter } from "./useLetter";

const title = "Visit Summary";
export interface VisitSummaryProps {
  PatNum: number;
  AptNum?: number | undefined;
  /** Of the visit; without it the last one on which something was completed. */
  day?: Day | undefined;
  onClose: () => void;
}

export const VisitSummary = (props: VisitSummaryProps) => (
  <OfChart PatNum={props.PatNum} title={title} onClose={props.onClose}>
    {(given) => <OfVisit {...props} {...given} />}
  </OfChart>
);

function OfVisit({ PatNum, AptNum, day: wanted, onClose, chart, rows, lists, isWhole }: VisitSummaryProps & FromChart) {
  const today = useToday();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const letter = useLetter(PatNum, "PatientLetter");
  const drugs = useLists("Medications").lists?.Medications;
  const prescribed = useApi("listRxDefs", { Query: { Limit: 1000 } }).data?.data.Items;
  const medicines = useMemo(
    () =>
      new Medicines([...(drugs ?? []).map((one) => one.MedName), ...(prescribed ?? []).map((one) => one.Drug ?? "")]),
    [drugs, prescribed],
  );
  const days = useMemo(() => visitDays(rows), [rows]);
  const [chosen, setChosen] = useState<Day | null>(wanted ?? null);
  const day = chosen ?? days[0] ?? null;
  const inPractice = useInPractice();
  /** As the API writes the practice's time. The next appointment is the one after this was opened. */
  const [now] = useState(() => {
    const { day: on, minutes } = inPractice(Date.now());
    return `${on}T${timeTo(minutes)}`.slice(0, 16);
  });
  const { sources, codes, ProvNum } = useMemo(
    () => (day ? sourcesOf(rows, chart, day, lists, now) : { sources: [], codes: [], ProvNum: 0 }),
    [rows, chart, day, lists, now],
  );
  const names = useMemo(() => namesOf(chart, ProvNum, lists), [chart, ProvNum, lists]);
  const care = useMemo(() => ({ own: ownTexts(codes, lists.setting), codes, medicines }), [codes, lists, medicines]);
  const [isFiling, setFiling] = useState(false);

  const person = chart.Family.Members.find((one) => one.PatNum === PatNum);
  const whole = (text: string) => (day ? `Your visit on ${longDate(day)}\n\n${text}` : text);
  const print = async ({ mayUse, during, text }: Out) => {
    if (await mayUse())
      await during(async () => {
        await letter.print(whole(text), today);
        return "Sent to the printer, unless you cancelled it there.";
      });
  };
  const email = async ({ mayUse, used, text }: Out) => {
    if (!day || !(await mayUse())) return;
    const Subject = `Your visit on ${shortDate(day)}`;
    await openPanel("email-compose", { PatNum, Subject, Text: whole(text), onSent: used }, { comesBack: true });
  };
  return (
    <>
      {letter.paper}
      <WrittenDocument
        {...{ PatNum, sources, names, lists, isWhole, care, onClose }}
        AptNum={AptNum && day === (wanted ?? days[0]) ? AptNum : null}
        type="PatientSummary"
        place={{ Window: "VisitSummary", Field: "Text", Keys: { PatNum } }}
        title={day ? `${title}, ${shortDate(day)}` : title}
        about={[
          [person?.FName, person?.LName].filter(Boolean).join(" "),
          "What was done, what comes next and how to look after it, for the patient to take home",
        ]
          .filter(Boolean)
          .join(" · ")}
        name="Summary"
        whyNot={
          codes.length === 0
            ? "Nothing is completed on this day. Set the visit's procedures complete first, or choose another visit."
            : undefined
        }
        first={(isFixed) => (
          <ChoiceField
            label="Visit of"
            value={day ?? ""}
            choices={[...new Set([...(wanted ? [wanted] : []), ...days])].map((value) => ({
              value,
              text: shortDate(value),
            }))}
            readOnly={isFixed}
            onChange={setChosen}
          />
        )}
        outs={(out) => (
          <>
            <Button
              kind="primary"
              busy={out.isBusy}
              why={out.why ?? (letter.isThere ? undefined : "One moment.")}
              onPress={() => void print(out)}
            >
              Print
            </Button>
            <Button
              busy={out.isBusy}
              {...missing("EmailSend")}
              {...(out.why && { why: out.why })}
              onPress={() => void email(out)}
            >
              E-mail
            </Button>
            <Button
              busy={out.isBusy}
              {...missing("ImageCreate")}
              {...(out.why && { why: out.why })}
              onPress={() => void out.mayUse().then((is) => is && setFiling(true))}
            >
              Save to Images
            </Button>
          </>
        )}
        more={(out) =>
          isFiling && (
            <Filing
              lists={lists}
              isBusy={out.isBusy}
              onCancel={() => setFiling(false)}
              onFile={(DocCategory, category) =>
                void out.during(async () => {
                  await letter.keep(whole(out.text), `Visit summary, ${shortDate(day)}`, DocCategory);
                  setFiling(false);
                  return `Kept as a letter of the patient, and filed in Images, ${category}.`;
                })
              }
            />
          )
        }
      />
    </>
  );
}
