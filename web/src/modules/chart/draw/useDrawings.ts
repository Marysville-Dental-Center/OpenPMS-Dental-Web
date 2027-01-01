// SPDX-License-Identifier: AGPL-3.0-or-later
// Stores what is drawn, one after the other: a quick hand is faster than the server. What is on its way shows already, and is taken back when it
// is refused.
import { useCallback, useMemo, useRef, useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import { useSave } from "../../../app/saving";
import type { ChartContent } from "../../../ui/tooth-chart";
import { useChartSaves } from "../saves";
import { type Color, drawTextOf, type Mark, type Place, segmentOf, type Text, textsOf, toArgb } from "./drawings";

/** What is asked for and not yet in the answer of the Chart. */
interface Waiting {
  strokes: readonly { key: number; color: Color; points: readonly Place[] }[];
  erased: readonly number[];
  colored: Readonly<Record<number, Color>>;
  moved: Readonly<Record<number, Place>>;
}
/** As the API says it where a version is too old. */
const changedMeanwhile = { type: "", title: "Changed", status: 412, code: "changed" };
const nothing: Waiting = { strokes: [], erased: [], colored: {}, moved: {} };

const without = <T>(all: Readonly<Record<number, T>>, id: number): Readonly<Record<number, T>> =>
  Object.fromEntries(Object.entries(all).filter(([one]) => Number(one) !== id));

export function useDrawings(PatNum: number) {
  const creating = useSave("createToothInitial").save;
  const changing = useSave("updateToothInitial").save;
  const deleting = useSave("deleteToothInitial").save;
  const { screens, refused } = useChartSaves();
  const [waiting, setWaiting] = useState(nothing);
  const [count, setCount] = useState(0);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const keys = useRef(0);

  /** In its turn. `send` gives the answer of a save; what it throws, a read before it, is a refusal too. */
  const inTurn = useCallback(
    (send: () => Promise<{ ok: boolean; error?: unknown }>, settled: () => void): Promise<boolean> => {
      setCount((now) => now + 1);
      const run = last.current.then(async () => {
        try {
          const saved = await send();
          if (!saved.ok) throw saved.error;
          return true;
        } catch (error) {
          refused("Tooth chart", error);
          return false;
        } finally {
          settled();
          setCount((now) => now - 1);
        }
      });
      last.current = run;
      return run;
    },
    [refused],
  );

  /** The version is read right before, as the Chart's answer has none for these. */
  const withVersion = useCallback(async (ToothInitialNum: number) => {
    const Path = { ToothInitialNum };
    const { data: now, etag } = await read("getToothInitial", { Path });
    return { Path, etag, now };
  }, []);

  const create = useCallback(
    (fields: Pick<Mark, "DrawingSegment" | "DrawText" | "ColorDraw"> & { InitialType: "Drawing" | "Text" }) =>
      creating({ Body: { PatNum, ToothNum: "", ...fields } }, { screens: screens() }),
    [creating, PatNum, screens],
  );
  const change = useCallback(
    async (id: number, Body: Pick<Mark, "ColorDraw">) => {
      const { Path, etag } = await withVersion(id);
      return changing({ Path, Body }, { etag, screens: screens() });
    },
    [withVersion, changing, screens],
  );
  /** Place and words are stored as one. So what one doesn't change is taken as it is stored now, and not as it was on the screen. */
  const changeText = useCallback(
    async ({ id, text }: Text, next: { text: string } | { at: Place }) => {
      const { Path, etag, now } = await withVersion(id);
      const [stored] = textsOf([now]);
      if (!stored || ("text" in next && stored.text !== text)) throw new ApiError(changedMeanwhile, null);
      const Body = {
        DrawText: drawTextOf("at" in next ? next.at : stored.at, "text" in next ? next.text : stored.text),
      };
      return changing({ Path, Body }, { etag, screens: screens() });
    },
    [withVersion, changing, screens],
  );

  const draw = useCallback(
    (color: Color, points: readonly Place[]) => {
      keys.current += 1;
      const key = keys.current;
      setWaiting((now) => ({ ...now, strokes: [...now.strokes, { key, color, points }] }));
      return inTurn(
        () => create({ InitialType: "Drawing", DrawingSegment: segmentOf(points), ColorDraw: toArgb(color) }),
        () => setWaiting((now) => ({ ...now, strokes: now.strokes.filter((one) => one.key !== key) })),
      );
    },
    [inTurn, create],
  );
  const erase = useCallback(
    (id: number) => {
      setWaiting((now) => ({ ...now, erased: [...now.erased, id] }));
      return inTurn(
        async () => {
          const { Path, etag } = await withVersion(id);
          return deleting({ Path }, { etag, screens: screens() });
        },
        () => setWaiting((now) => ({ ...now, erased: now.erased.filter((one) => one !== id) })),
      );
    },
    [inTurn, withVersion, deleting, screens],
  );
  const recolor = useCallback(
    (id: number, color: Color) => {
      setWaiting((now) => ({ ...now, colored: { ...now.colored, [id]: color } }));
      return inTurn(
        () => change(id, { ColorDraw: toArgb(color) }),
        () => setWaiting((now) => ({ ...now, colored: without(now.colored, id) })),
      );
    },
    [inTurn, change],
  );
  const write = useCallback(
    (color: Color, text: string) =>
      inTurn(
        // At the upper left, and from there it is moved.
        () => create({ InitialType: "Text", DrawText: drawTextOf({ x: 0, y: 0 }, text), ColorDraw: toArgb(color) }),
        () => {},
      ),
    [inTurn, create],
  );
  const rewrite = useCallback(
    (one: Text, text: string) =>
      inTurn(
        () => changeText(one, { text }),
        () => {},
      ),
    [inTurn, changeText],
  );
  const move = useCallback(
    (one: Text, at: Place) => {
      const { id } = one;
      setWaiting((now) => ({ ...now, moved: { ...now.moved, [id]: at } }));
      return inTurn(
        () => changeText(one, { at }),
        () => setWaiting((now) => ({ ...now, moved: without(now.moved, id) })),
      );
    },
    [inTurn, changeText],
  );

  /** The teeth with what is on its way. */
  const shown = useCallback((content: ChartContent): ChartContent => withWaiting(content, waiting), [waiting]);
  return useMemo(
    () => ({ draw, erase, recolor, write, rewrite, move, shown, isSaving: count > 0 }),
    [draw, erase, recolor, write, rewrite, move, shown, count],
  );
}

export type Drawings = ReturnType<typeof useDrawings>;

export function withWaiting(content: ChartContent, { strokes, erased, colored, moved }: Waiting): ChartContent {
  if (strokes.length + erased.length + Object.keys(colored).length + Object.keys(moved).length === 0) return content;
  const isThere = ({ id }: { readonly id?: number }) => id === undefined || !erased.includes(id);
  const colorOf = <T extends { readonly id?: number }>(one: T): T =>
    one.id !== undefined && colored[one.id] ? { ...one, color: colored[one.id] } : one;
  return {
    ...content,
    drawings: [...(content.drawings ?? []).filter(isThere).map(colorOf), ...strokes],
    labels: (content.labels ?? [])
      .filter(isThere)
      .map(colorOf)
      .map((one) => ({ ...one, at: (one.id !== undefined && moved[one.id]) || one.at })),
  };
}
