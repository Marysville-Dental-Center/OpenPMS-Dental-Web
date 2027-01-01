// SPDX-License-Identifier: AGPL-3.0-or-later
// Saved Cards: which cards a patient has here, and what each is charged by itself (docs/pages/cards.md). Of a number there are the last four digits.
import { type ReactNode, useState } from "react";
import { ApiError, ask as askApi } from "../../../api/client";
import type { PageProps } from "../../../app/built";
import { useClinicHere } from "../../../app/clinicHere";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { usePatients } from "../../../app/patient";
import { hasFeature } from "../../../app/picking/server";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { SelectPatient } from "../../../app/SelectPatient";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { type Day, useToday } from "../../../ui/dates";
import { Icon } from "../../../ui/Icon";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Empty, Failed, Loading, Locked } from "../../../ui/States";
import { CardEntry } from "../cards/CardEntry";
import {
  cardText,
  companiesOf,
  expiryText,
  features,
  frequencyText,
  isBank,
  isRecurring,
  nextCharge,
  type SavedCard,
  shownCards,
  staysAt,
  whoIsAsked,
} from "../cards/cards";
import styles from "../cards/cards.module.css";
import { EditCard, isExpired, NewCard } from "../cards/EditCard";
import { useCardSaves } from "../cards/saves";
import page from "../claims/Claim.module.css";
import { wordsOf } from "../claims/FinalizePayment";
import { type Lists, useAccountLists } from "../lists";
import { amount, date, nameLF } from "../words";

const asShown = (PatNum: number) => ({ Query: { PatNum, WithPayPlans: true } });

export default function Cards({ number: PatNum = 0 }: PageProps) {
  const { missing, isKnown } = useRights();
  const blocked = missing("AccountModule");
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const lists = useAccountLists();
  const cards = useApi("listCreditCards", asShown(PatNum), { isOn: isKnown && !isBlocked && PatNum > 0 });
  const head = (children: ReactNode, actions?: ReactNode) => (
    <div className={page.page}>
      <PageHead title="Saved Cards" actions={actions}>
        <Link to={`/patients/${PatNum}/account`} className={page.back}>
          <Icon name="left" />
          <span className="only-read">Back to the account</span>
        </Link>
      </PageHead>
      {children}
    </div>
  );
  if (isBlocked) return head(<Locked {...blocked} />);
  const all = cards.data?.data;
  const error = all ? lists.error : (cards.error ?? lists.error);
  if (error) {
    const { title, text, request } = troubleOf(error);
    const again = () => {
      lists.refetch();
      void cards.refetch();
    };
    return head(
      <Failed title={title} request={request} onRetry={again}>
        <p>{text}</p>
      </Failed>,
    );
  }
  if (!all || !lists.lists) return head(<Loading />);
  return <Shown PatNum={PatNum} all={all.Items} plans={all.PayPlans ?? []} lists={lists.lists} head={head} />;
}

function Shown({
  PatNum,
  all,
  plans,
  lists,
  head,
}: {
  PatNum: number;
  all: readonly SavedCard[];
  plans: readonly { PayPlanNum?: number; Date: string | null }[];
  lists: Lists;
  head: (children: ReactNode, actions?: ReactNode) => ReactNode;
}) {
  const ask = useAsk();
  const tell = useTell();
  const today = useToday();
  const saves = useCardSaves();
  const { open, close } = useSidePanel();
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const who = nameLF(usePatients([PatNum]).rows?.[0]);
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isBusy, setBusy] = useState(false);
  const cards = shownCards(all);

  const failed = (error: unknown) => {
    const text = isInDoubt(error)
      ? "No answer came, so it may be done already. Look at the list before you do it again."
      : error instanceof ApiError && error.status === 412
        ? "Someone else changed this card meanwhile. Nothing was changed; the list shows it as it is now."
        : wordsOf(error);
    setMessage({ text, isDoubt: isInDoubt(error) });
    return false;
  };
  /** A card's version comes with the card alone. */
  const etagOf = async ({ CreditCardNum }: SavedCard) =>
    (await askApi("getCreditCard", { Path: { CreditCardNum } })).etag ?? "";
  const doing = async (what: () => Promise<boolean>): Promise<boolean> => {
    if (isBusy) return false;
    setMessage(null);
    setBusy(true);
    try {
      return await what();
    } catch (error) {
      return failed(error);
    } finally {
      setBusy(false);
    }
  };

  const edit = (card: SavedCard) =>
    void open(
      <EditCard PatNum={PatNum} CreditCardNum={card.CreditCardNum} lists={lists} onDelete={remove} onClose={close} />,
      { name: `card ${card.CreditCardNum}` },
    );
  /** One without a recurring charge gets it; one that has one is there once more, for a second charge. */
  const reuse = (card: SavedCard) =>
    void open(
      <EditCard
        PatNum={PatNum}
        CreditCardNum={card.CreditCardNum}
        copies={isRecurring(card)}
        lists={lists}
        onClose={close}
      />,
      { name: `reuse card ${card.CreditCardNum}` },
    );
  const remove = (card: SavedCard, known?: string): Promise<boolean> =>
    doing(async () => {
      const who = whoIsAsked(card, lists, "delete");
      const stays = staysAt(card);
      if (who === "workstation") {
        setMessage({
          text: "X-Charge holds this card. Delete it in the Windows app, on a computer with X-Charge.",
          isDoubt: false,
        });
        return false;
      }
      // The card that the question is about, and not what it is once somebody has answered.
      const etag = known ?? (await etagOf(card));
      const isSure = await ask({
        title: "Delete this credit card?",
        text: [
          `${cardText(card)}${isRecurring(card) ? ", with its recurring charge" : ""}.`,
          stays && `${stays} keeps the card. Ask them if it is to be removed there too.`,
        ]
          .filter(Boolean)
          .join(" "),
        yes: "Delete",
        isDanger: true,
      });
      if (!isSure) return false;
      const done = () => {
        tell({ kind: "done", text: "The card was deleted." });
        return true;
      };
      if (who === "processor") {
        let why = "The server doesn't ask this card company.";
        if (hasFeature(parts, "/creditcards", features.delete)) {
          const gone = await saves.remove(card.CreditCardNum, etag, { asksCompany: true });
          if (gone.ok) return done();
          const code = gone.error instanceof ApiError ? gone.error.code : "";
          if (code !== "by_workstation" && code !== "processor_unclear") return failed(gone.error);
          why = wordsOf(gone.error);
        }
        const isStill = await ask({
          title: "Delete the card here all the same?",
          text: `The card company did not remove it. ${why}`,
          yes: "Delete it here",
          isDanger: true,
        });
        if (!isStill) return false;
      }
      const gone = await saves.remove(card.CreditCardNum, etag);
      return gone.ok ? done() : failed(gone.error);
    });
  const put = (card: SavedCard, by: -1 | 1) =>
    void doing(async () => {
      const numbers = cards.map(({ CreditCardNum }) => CreditCardNum);
      const at = numbers.indexOf(card.CreditCardNum);
      numbers.splice(at, 1);
      numbers.splice(at + by, 0, card.CreditCardNum);
      // Those of the patient portal aren't shown, and keep their places after these.
      const others = all.map(({ CreditCardNum }) => CreditCardNum).filter((one) => !numbers.includes(one));
      const ordered = await saves.order(PatNum, [...numbers, ...others]);
      return ordered.ok || failed(ordered.error);
    });
  const moveTo = (card: SavedCard) =>
    void open(
      <SelectPatient
        onSelect={(to) => {
          close();
          void doing(async () => {
            const etag = await etagOf(card);
            const isSure = await ask({
              title: "Move this credit card?",
              text: `${cardText(card)} goes to patient ${to}. It can't be charged for ${who || "this patient"} any more.`,
              yes: "Move",
            });
            if (!isSure) return false;
            const moved = await saves.move(card.CreditCardNum, to, etag);
            if (moved.ok) tell({ kind: "done", text: "Credit card moved successfully." });
            return moved.ok || failed(moved.error);
          });
        }}
      />,
    );
  /** A card that is saved now belongs to the clinic one works in. */
  const here = useClinicHere();
  const add = () =>
    void open(
      lists.isOn("StoreCCnumbers") ? (
        <NewCard PatNum={PatNum} lists={lists} onClose={close} />
      ) : (
        <CardEntry
          task={{ is: "keep" }}
          PatNum={PatNum}
          ClinicNum={here ?? 0}
          who={who}
          cards={all}
          lists={lists}
          onApproved={() => tell({ kind: "done", text: "The card is saved." })}
          onClose={close}
        />
      ),
      { name: "new card" },
    );
  return head(
    <>
      {message && (
        <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
          {message.text}
        </Bar>
      )}
      {cards.length === 0 && (
        <Card title="Saved Cards">
          <Empty title="No saved cards">
            <p>A card is saved with Add New Card, or while it is charged with "Save card for later charges".</p>
          </Empty>
        </Card>
      )}
      <ul className={styles.cards}>
        {cards.map((card, index) => (
          <li key={card.CreditCardNum}>
            <One
              card={card}
              place={cards.length > 1 ? index + 1 : undefined}
              today={today}
              lists={lists}
              plan={plans.find((one) => one.PayPlanNum === card.PayPlanNum)?.Date}
              onEdit={() => edit(card)}
              onReuse={() => reuse(card)}
              onUp={{ run: () => put(card, -1), ...(index === 0 && { why: "It is the first one." }) }}
              onDown={{ run: () => put(card, 1), ...(index === cards.length - 1 && { why: "It is the last one." }) }}
              onMove={() => moveTo(card)}
              onDelete={() => void remove(card)}
            />
          </li>
        ))}
      </ul>
      <p className={styles.quiet}>
        {"What was charged by itself: "}
        <Link to="/billing/recurring-cards">CC Recurring</Link>
      </p>
    </>,
    <Button
      kind="primary"
      icon="add"
      onPress={add}
      {...(here === undefined && { why: "The clinic that you work in isn't known yet. It is chosen in the header." })}
    >
      Add New Card
    </Button>,
  );
}

type Move = Blocked & { run: () => void };

function One({
  card,
  place,
  today,
  lists,
  plan,
  onEdit,
  onReuse,
  onUp,
  onDown,
  onMove,
  onDelete,
}: {
  card: SavedCard;
  /** Among several, which one is charged first; it also tells two with the same title apart. */
  place: number | undefined;
  today: Day;
  lists: Lists;
  plan: string | null | undefined;
  onEdit: () => void;
  onReuse: () => void;
  onUp: Move;
  onDown: Move;
  onMove: () => void;
  onDelete: () => void;
}) {
  const comesBack = isRecurring(card);
  const name = cardText(card);
  const type = lists.defName(card.PaymentType);
  const clinic = lists.hasClinics ? (lists.clinic(card.ClinicNum)?.Abbr ?? "") : "";
  const facts: readonly (readonly [string, string])[] = [
    ["Amount", amount(card.ChargeAmt)],
    ["Charge Frequency", frequencyText(card.ChargeFrequency)],
    ["Next Charge Date", date(nextCharge(card.ChargeFrequency, card.DateStart, card.DateStop, today)) || "None"],
    ["Pay Plan", card.PayPlanNum ? date(plan) || "Yes" : ""],
    ["Start Date", date(card.DateStart)],
    ["Stop Date", date(card.DateStop)],
    ["Payment Type", type],
  ];
  const { run: up, ...noUp } = onUp;
  const { run: down, ...noDown } = onDown;
  return (
    <Card
      title={`${place ? `${place}. ` : ""}${comesBack ? "Recurring charge" : "No recurring charge"}`}
      actions={
        <>
          <Button icon="edit" onPress={onEdit}>
            Edit
          </Button>
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              ...(comesBack ? [{ text: "Reuse Existing Card", onSelect: onReuse }] : []),
              { text: "Up", onSelect: up, ...noUp },
              { text: "Down", onSelect: down, ...noDown },
              {
                text: "Move To Patient",
                onSelect: onMove,
                ...(comesBack && { why: "Clear its recurring charge first." }),
              },
              { text: "Delete", onSelect: onDelete, isDanger: true },
            ]}
          >
            {`More for ${name}`}
          </MenuButton>
        </>
      }
    >
      <div className={styles.card}>
        <div className={styles.face} data-recurring={comesBack}>
          <span>{isBank(card) ? "Bank account" : "Credit card"}</span>
          <span className={styles.number}>{name}</span>
          <footer>
            <span>{card.CardHolderName || companiesOf(card)}</span>
            <span>{expiryText(card.CCExpiration)}</span>
          </footer>
        </div>
        <div className={styles.stack}>
          <div className={styles.head}>
            {comesBack &&
              (card.IsRecurringActive === false ? (
                <Mark kind="attention">Not active</Mark>
              ) : (
                <Mark kind="good">Is Recurring Active</Mark>
              ))}
            {isExpired(card, today) && <Mark kind="danger">Expired</Mark>}
            {!card.HasToken && <Mark>No card company has it</Mark>}
            {clinic && <span className={styles.quiet}>{`Clinic: ${clinic}`}</span>}
          </div>
          {comesBack ? (
            <dl className={page.facts}>
              {facts
                .filter(([, value]) => value)
                .map(([title, value]) => (
                  <div key={title}>
                    <dt>{title}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
            </dl>
          ) : (
            <p className={styles.quiet}>For single payments only. A charge can be set up with Reuse Existing Card.</p>
          )}
          {!comesBack && (
            <div>
              <Button onPress={onReuse}>Reuse Existing Card</Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
