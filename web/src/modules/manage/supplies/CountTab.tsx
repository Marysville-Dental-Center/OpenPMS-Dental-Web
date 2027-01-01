// SPDX-License-Identifier: AGPL-3.0-or-later
// Stock Count: what stands on the shelf is scanned or typed, each row is saved at once, and the differences are posted with a reason
// (FormSupplyCount). The count is the office's: whoever comes next goes on with it.
import { useMemo, useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { isInDoubt, type Saved, type Screen, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { CellField } from "./CellField";
import { countText } from "./CountCard";
import { differenceOf, type Found, type Row, rowLike, rowScanned, rowsOf } from "./count";
import { PickSupplies } from "./PickSupplies";
import { ScanField } from "./ScanField";
import styles from "./Supplies.module.css";
import { findScanned, unknownCode } from "./scan";
import type { Practice } from "./usePractice";
import { isLarge, largeQuestion, most, qtyText, readQty, signedText, supplyWords, tooLarge } from "./words";

/** Each scan is an act of its own, also when the same item comes twice. */
let acts = 0;

export function CountTab({ practice }: { practice: Practice }) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const { missing } = useRights();
  const { open: openPanel, close } = useSidePanel();
  const [order, setOrder] = useState<readonly number[]>([]);
  const [found, setFound] = useState<readonly Found[]>([]);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [marked, setMarked] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [reasonFault, setReasonFault] = useState<string | null>(null);
  const [troubles, setTroubles] = useState<readonly string[]>([]);
  const inputs = { Query: { Parts: ["Lines" as const], SupplyNums: [...order] } };
  const answer = useApi("getSupplyCountOpen", inputs, { keepsLast: true });
  const open = answer.data?.data;
  const rows = useMemo(() => (open ? rowsOf(open, { order, found, left }) : []), [open, order, found, left]);
  const last = useRef({ open, rows, marked, order, found, left });
  last.current = { open, rows, marked, order, found, left };
  const { save: saveLine } = useSave("saveSupplyCountLine", { hasOwnRule: true });
  const { save: deleteLine } = useSave("deleteSupplyCountLine");
  const { save: post, isSaving: isPosting } = useSave("postSupplyCount");
  const { save: resume, isSaving: isResuming } = useSave("resumeSupplyCount");
  const { save: discard, isSaving: isDiscarding } = useSave("discardSupplyCount");

  const say = (trouble: string) => setTroubles((before) => [...before.slice(-4), trouble]);
  const count = open?.Count ?? null;
  const isPostingNow = count?.CountStatus === "Posting";
  const SupplyCountNum = count?.SupplyCountNum ?? null;
  const screens = (numbers: readonly number[]): readonly Screen[] => [
    { name: "getSupplyCountOpen", inputs: { Query: { Parts: ["Lines"], SupplyNums: [...numbers] } } },
  ];

  /** The quantity of a row, or one more of it. Never into another count than the one that shows. */
  const keep = async (row: Row, QtyCounted: number, IsAdded: boolean): Promise<Saved<"saveSupplyCountLine">> => {
    const shown = last.current.open?.Count?.SupplyCountNum ?? null;
    acts += 1;
    const Body = {
      ...(shown !== null && { SupplyCountNum: shown }),
      SupplyNum: row.SupplyNum,
      ...(row.lotNum !== null
        ? { SupplyLotNum: row.lotNum }
        : row.lot && { LotNumber: row.lot, DateExpiry: row.expires }),
      QtyCounted,
      ...(IsAdded && { IsAdded }),
    };
    const saved = await saveLine({ Body }, { screens: screens(last.current.order), ...(IsAdded && { act: acts }) });
    if (!saved.ok) void answer.refetch();
    return saved;
  };

  const queue = useRef(Promise.resolve());
  const onScan = (code: string) => {
    // One after the other, in the order in which they were scanned.
    queue.current = queue.current.then(async () => {
      let row: Row | undefined;
      try {
        const [SupplyNum] = await findScanned(code);
        if (SupplyNum === undefined) {
          say(unknownCode(code));
          return;
        }
        const now = last.current;
        const numbers = now.order.includes(SupplyNum) ? now.order : [...now.order, SupplyNum];
        // Its lots are needed before it is known which row is meant.
        const { data } = await askApi("getSupplyCountOpen", {
          Query: { Parts: ["Lines"], SupplyNums: [...numbers] },
        });
        row = rowScanned(rowsOf(data, { order: numbers, found: now.found, left: new Set() }), SupplyNum, now.marked);
        last.current = { ...now, order: numbers };
        setOrder(numbers);
      } catch (error) {
        say(`${code}: ${supplyWords(error)}`);
        return;
      }
      if (!row) {
        say("The supply was deleted by another user.");
        return;
      }
      const saved = await keep(row, 1, true);
      if (saved.ok) setMarked(`line ${saved.data.SupplyCountLineNum}`);
      else if (isInDoubt(saved.error))
        say(
          `The answer to the scan of ${row.name} was lost. It may be counted or not: compare its quantity, and type it if it is wrong.`,
        );
      else say(`${row.name}: ${supplyWords(saved.error)}`);
    });
  };
  const onType = async (row: Row, typed: string): Promise<boolean> => {
    const quantity = readQty(typed);
    if (quantity === null || quantity === undefined) return row.lineNum === null ? true : take(row);
    if (isLarge(quantity, row.program * 10) && !(await ask(largeQuestion(quantity)))) return false;
    const saved = await keep(row, quantity, false);
    if (!saved.ok) say(`${row.name}: ${supplyWords(saved.error)}`);
    else setMarked(`line ${saved.data.SupplyCountLineNum}`);
    return saved.ok;
  };
  /** Takes the count of a row away; the row stays. */
  const take = async (row: Row): Promise<boolean> => {
    if (row.lineNum === null) return true;
    const Path = { SupplyCountLineNum: row.lineNum };
    try {
      const { data, etag } = await askApi("getSupplyCountLine", { Path });
      // Somebody has gone on counting it: that isn't taken away unseen.
      if (data.QtyCounted !== row.counted) {
        say(`${row.name}: somebody else has counted it meanwhile, ${qtyText(data.QtyCounted)} by now.`);
        void answer.refetch();
        return false;
      }
      const saved = await deleteLine({ Path }, { etag, screens: screens(order) });
      if (!saved.ok) say(`${row.name}: ${supplyWords(saved.error)}`);
      if (!order.includes(row.SupplyNum)) setOrder([...order, row.SupplyNum]);
      void answer.refetch();
      return saved.ok;
    } catch (error) {
      say(`${row.name}: ${supplyWords(error)}`);
      void answer.refetch();
      return false;
    }
  };
  const onRemove = async (row: Row) => {
    if (row.counted !== null && !(await take(row))) return;
    setFound((before) => before.filter((one) => one.SupplyNum !== row.SupplyNum || one.lot !== row.lot));
    const plain = `supply ${row.SupplyNum} lot ${row.lotNum ?? 0}`;
    setLeft((before) => new Set([...before, row.key, plain]));
  };
  const onAdd = () =>
    void openPanel(
      <PickSupplies
        practice={practice}
        supplier={null}
        onPick={async (supplies) => {
          const numbers = supplies.map((one) => one.SupplyNum ?? 0);
          setLeft(new Set());
          setOrder((before) => [...before, ...numbers.filter((one) => !before.includes(one))]);
          return true;
        }}
        onClose={close}
      />,
      { name: "add to count" },
    );
  const onLot = (row: Row) =>
    void openPanel(
      <FoundLot
        row={row}
        onFound={(lot, expires) => {
          const known = rows.find(
            (one) => one.SupplyNum === row.SupplyNum && one.lot.toLowerCase() === lot.toLowerCase(),
          );
          if (known) setMarked(known.key);
          else {
            setFound((before) => [...before, { SupplyNum: row.SupplyNum, lot, expires }]);
            setMarked(`found ${row.SupplyNum} ${lot}`);
          }
        }}
        onClose={close}
      />,
    );
  const onPost = async () => {
    if (SupplyCountNum === null) return;
    if (!reason.trim()) {
      setReasonFault('Please enter a reason, for example "Quarterly count".');
      return;
    }
    const saved = await post({ Path: { SupplyCountNum }, Body: { Reason: reason.trim() } }, { screens: screens([]) });
    setOrder([]);
    setFound([]);
    void answer.refetch();
    if (!saved.ok) {
      say(
        `${supplyWords(saved.error)} Part of the count may have been posted. The lines that were posted show no difference any more, and the others keep the program's quantity of when they were counted, so posting again writes only what was not posted.`,
      );
      return;
    }
    setReason("");
    tell({ kind: "done", text: `Count posted. Rows adjusted: ${saved.data.LinesAdjusted}` });
  };
  const counted = rows.filter((one) => one.counted !== null).length;
  const onDiscard = async () => {
    if (SupplyCountNum === null) return;
    const isSure = await ask({
      title: "Discard the open stock count",
      text: `It has ${counted} counted ${counted === 1 ? "row" : "rows"}. Stock is not changed, and the count cannot be resumed afterwards.`,
      yes: "Discard",
      isCareful: true,
    });
    if (!isSure) return;
    const saved = await discard({ Path: { SupplyCountNum }, Body: {} });
    void answer.refetch();
    if (!saved.ok) {
      say(supplyWords(saved.error));
      return;
    }
    setOrder([]);
    setFound([]);
    tell({ kind: "done", text: "The stock count is discarded. Stock is not changed." });
  };
  const onResume = async () => {
    if (SupplyCountNum === null) return;
    const saved = await resume({ Path: { SupplyCountNum } });
    void answer.refetch();
    if (!saved.ok) say(supplyWords(saved.error));
  };

  if (!open) {
    const trouble = answer.error ? troubleOf(answer.error) : null;
    return trouble ? (
      <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
        <p>{trouble.text}</p>
      </Failed>
    ) : (
      <Loading />
    );
  }
  const current = rowLike(
    rows,
    rows.find((one) => one.key === marked),
  );
  const noAdjust = missing("InventoryAdjust");
  const noCount = counted === 0 ? { why: "Nothing is counted yet." } : {};
  return (
    <div className={styles.main}>
      {troubles.length > 0 && (
        <Bar kind="danger" onClose={() => setTroubles([])}>
          <span className={styles.lines}>{troubles.join("\n")}</span>
        </Bar>
      )}
      {isPostingNow && (
        <Bar
          kind="warning"
          actions={
            open.IsPostStopped && (
              <Button busy={isResuming} onPress={() => void onResume()}>
                Resume Count
              </Button>
            )
          }
        >
          {`${countText(open, today)} ${
            open.IsPostStopped
              ? "Resumed, the lines its post adjusted show no difference any more, and posting again writes only what that post did not."
              : "Nothing can be counted meanwhile."
          }`}
        </Bar>
      )}
      <div className={styles.filters}>
        <ScanField
          onScan={onScan}
          readOnly={isPostingNow}
          hint="Each scan adds one to the item, or to the lot of the marked row"
        />
        <div className={styles.end}>
          <Button icon="add" {...(isPostingNow && { why: "The count is being posted." })} onPress={onAdd}>
            Add
          </Button>
        </div>
      </div>
      <p className={styles.quiet}>
        {`${counted} of ${rows.length} rows counted. ${
          count ? countText(open, today) : "Each counted row is saved as soon as it is entered."
        } Whoever comes next goes on with it.`}
      </p>
      {rows.length === 0 ? (
        <Nothing>Scan an item, or add supplies, to begin.</Nothing>
      ) : (
        <div className={styles.scrolled}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Supply</th>
                <th scope="col">Lot</th>
                <th scope="col">Expires</th>
                <th scope="col" className={styles.number}>
                  Program
                </th>
                <th scope="col" className={styles.number}>
                  Counted
                </th>
                <th scope="col" className={styles.number}>
                  Difference
                </th>
                <td />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const difference = differenceOf(row);
                const name = [row.name, row.lot && `lot ${row.lot}`].filter(Boolean).join(", ");
                return (
                  <tr
                    key={`${row.SupplyNum} ${row.lotNum ?? ""} ${row.lot}`}
                    aria-current={row === current || undefined}
                    className={row === current ? styles.marked : undefined}
                    onFocus={() => setMarked(row.key)}
                  >
                    <th scope="row">{row.name}</th>
                    <td>{row.lot || "(no lot)"}</td>
                    <td>{shortDate(row.expires)}</td>
                    <td className={styles.number}>{qtyText(row.program)}</td>
                    <td className={styles.number}>
                      <CellField
                        label={`Counted, ${name}`}
                        shown={row.counted === null ? "" : qtyText(row.counted)}
                        readOnly={isPostingNow}
                        read={(typed) => {
                          const quantity = readQty(typed);
                          if (quantity === undefined) return "Please enter a quantity of 0 or more.";
                          return (quantity ?? 0) > most ? tooLarge : null;
                        }}
                        onSave={(typed) => onType(row, typed)}
                      />
                    </td>
                    <td className={styles.number}>{difference === 0 ? "" : signedText(difference)}</td>
                    <td>
                      <MenuButton
                        kind="subtle"
                        icon="more"
                        iconOnly
                        iconAfter={undefined}
                        entries={[
                          {
                            text: "Lot...",
                            note: "A lot that was found on the shelf",
                            ...(isPostingNow && { why: "The count is being posted." }),
                            onSelect: () => onLot(row),
                          },
                          {
                            text: "Remove",
                            icon: "remove",
                            ...(isPostingNow && { why: "The count is being posted." }),
                            onSelect: () => void onRemove(row),
                          },
                        ]}
                      >
                        {`More for ${name}`}
                      </MenuButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className={styles.filters}>
        <TextField
          label="Reason"
          maxLength={255}
          value={reason}
          fault={reasonFault}
          onChange={(text) => {
            setReason(text);
            setReasonFault(null);
          }}
        />
        <Button
          kind="primary"
          busy={isPosting}
          {...noCount}
          {...noAdjust}
          {...(isPostingNow && { why: "The count is being posted." })}
          onPress={() => void onPost()}
        >
          Post
        </Button>
        <Button
          kind="danger"
          busy={isDiscarding}
          {...(count === null && { why: "No stock count is open." })}
          {...noAdjust}
          {...(isPostingNow && { why: "The count is being posted." })}
          onPress={() => void onDiscard()}
        >
          Discard
        </Button>
      </div>
    </div>
  );
}

function FoundLot({
  row,
  onFound,
  onClose,
}: {
  row: Row;
  onFound: (lot: string, expires: Day | null) => void;
  onClose: () => void;
}) {
  const [lot, setLot] = useState("");
  const [expires, setExpires] = useState<{ day: Day | null; fault: string | null }>({ day: null, fault: null });
  const [fault, setFault] = useState<string | null>(null);
  const go = () => {
    if (!lot.trim()) setFault("Please enter the lot number.");
    else if (!expires.fault) {
      onFound(lot.trim(), expires.day);
      onClose();
    }
  };
  return (
    <Panel
      title="Lot found in the count"
      about={row.name}
      onClose={onClose}
      buttons={
        <Button kind="primary" onPress={go}>
          Add lot
        </Button>
      }
    >
      <div className={styles.form}>
        <TextField label="Lot number found in the count" maxLength={255} value={lot} fault={fault} onChange={setLot} />
        <DateField
          label="Expiry date (blank for none)"
          value={expires.day}
          fault={expires.fault}
          onChange={(day, wrong) => setExpires({ day, fault: wrong })}
        />
        <p className={styles.quiet}>It is saved once it is counted, like every other row.</p>
      </div>
    </Panel>
  );
}
