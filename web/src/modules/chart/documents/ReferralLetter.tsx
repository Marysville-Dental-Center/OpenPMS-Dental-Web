// SPDX-License-Identifier: AGPL-3.0-or-later
// Write Letter at a referral: to the practice that the patient was referred to, from the referral's note, the last visit's notes, the findings and what is
// planned on its teeth. It goes on the practice's own letter, which has the address, the greeting and the signature. After DocumentWindows.WriteLetter of
// the Windows app.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { useApi } from "../../../app/data";
import { NotRead } from "../../../app/NotRead";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { shortDate, useToday } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { Filing, type FromChart, OfChart, type Out, WrittenDocument } from "./Document";
import { namesOf, referralSources } from "./sources";
import { useLetter } from "./useLetter";

const title = "Referral Letter";
interface Props {
  PatNum: number;
  RefAttachNum: number;
  onClose: () => void;
}

export const ReferralLetter = (props: Props) => (
  <OfChart PatNum={props.PatNum} title={title} onClose={props.onClose}>
    {(given) => <Found {...props} {...given} />}
  </OfChart>
);

type Referrals = NonNullable<ReturnType<typeof useReferrals>["data"]>["data"];
type Attached = Referrals["RefAttaches"][number];
const useReferrals = (PatNum: number) => useApi("getPatientReferrals", { Path: { PatNum } });

function Found(props: Props & FromChart) {
  const { PatNum, RefAttachNum, onClose } = props;
  const { data, error, refetch } = useReferrals(PatNum);
  const referral = data?.data.RefAttaches.find((one) => one.RefAttachNum === RefAttachNum);
  if (data && referral?.RefType === "RefTo")
    return <OfReferral {...props} referral={referral} referred={data.data.Procedures} />;
  return (
    <Panel title={title} isWide onClose={onClose}>
      {data ? (
        <Bar kind="info">
          {referral
            ? "A letter is written to someone the patient was referred to."
            : "This referral isn't there any more."}
        </Bar>
      ) : error ? (
        <NotRead error={error} onRetry={() => void refetch()} />
      ) : (
        <Loading>Reading the referrals</Loading>
      )}
    </Panel>
  );
}

function OfReferral({
  PatNum,
  RefAttachNum,
  onClose,
  referral,
  referred,
  chart,
  rows,
  lists,
  isWhole,
}: Props & FromChart & { referral: Attached; referred: Referrals["Procedures"] }) {
  const today = useToday();
  const { history } = useRouter();
  const { missing } = useRights();
  const letter = useLetter(PatNum, "ReferralLetter", {
    ReferralNum: referral.ReferralNum ?? 0,
    ...(referral.ProvNum && { ProvNum: referral.ProvNum }),
  });
  const sources = useMemo(
    () =>
      referralSources(
        rows,
        referral,
        referred.find((one) => one.ProcNum === referral.ProcNum),
        lists,
        today,
      ),
    [rows, referral, referred, lists, today],
  );
  const names = useMemo(() => namesOf(chart, referral.ProvNum ?? 0, lists, false), [chart, referral, lists]);
  const [isFiling, setFiling] = useState(false);

  const to = lists.referral(referral.ReferralNum);
  const name = [[to?.FName, to?.LName].filter(Boolean).join(" "), to?.Title].filter(Boolean).join(", ");
  const day = referral.RefDate && referral.RefDate > "1880" ? `, referred ${shortDate(referral.RefDate)}` : "";
  const person = chart.Family.Members.find((one) => one.PatNum === PatNum);
  /** The page that fills the letter has the text then, so nobody is asked about it here. Whoever stays keeps it on the screen. */
  const openIt = async ({ mayUse, used, text }: Out) => {
    if (!(await mayUse())) return;
    flushSync(used);
    history.push(letter.address(text));
  };
  return (
    <WrittenDocument
      {...{ PatNum, sources, names, lists, isWhole, onClose }}
      type="ReferralLetter"
      place={{ Window: "FrmReferralsPatient", Field: "Letter", Keys: { RefAttachNum } }}
      title={title}
      about={[[person?.FName, person?.LName].filter(Boolean).join(" "), `Letter to ${name}${day}`]
        .filter(Boolean)
        .join(" · ")}
      name="Letter"
      outs={(out) => (
        <>
          <Button
            kind="primary"
            busy={out.isBusy}
            why={out.why ?? (letter.isThere ? undefined : "One moment.")}
            onPress={() => void openIt(out)}
          >
            Open Letter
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
                await letter.keep(out.text, `Referral letter, ${name}`, DocCategory);
                setFiling(false);
                return `Kept as a letter of the patient, and filed in Images, ${category}.`;
              })
            }
          />
        )
      }
    />
  );
}
