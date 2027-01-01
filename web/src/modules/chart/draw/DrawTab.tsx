// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab Draw: what a press on the teeth does, in which color, and the free texts.
import { type KeyboardEvent, useState } from "react";
import { Button } from "../../../ui/Button";
import { ColorField } from "../../../ui/ColorField";
import { TextField } from "../../../ui/Field";
import type { ChartTool } from "../../../ui/tooth-chart";
import type { Lists } from "../lists";
import styles from "./Draw.module.css";
import { black, type Color, type Mark, movedByKey, pairsOf, type Text, type Tool, textsOf, tools } from "./drawings";
import type { Drawings } from "./useDrawings";

export interface Pen {
  tool: Tool;
  color: Color;
}
export const firstPen: Pen = { tool: "pointer", color: black };

/** For the tooth chart. None: a press selects teeth. */
export function toolFor({ tool, color }: Pen, marks: readonly Mark[], drawings: Drawings): ChartTool | undefined {
  switch (tool) {
    case "pen":
      return { kind: "pen", color, onStroke: (points) => void drawings.draw(color, points) };
    case "eraser":
      return { kind: "eraser", onErase: (id) => void drawings.erase(id) };
    case "color": {
      const recolor = (id: number) => void drawings.recolor(id, color);
      return { kind: "color", onDrawing: recolor, onLabel: recolor };
    }
    case "moveText":
      return {
        kind: "moveText",
        onMoved: (id, at) => {
          const text = textsOf(marks).find((one) => one.id === id);
          if (text) void drawings.move(text, at);
        },
      };
    default:
      return undefined;
  }
}

const says: Readonly<Record<Tool, string>> = {
  pointer: "A click on the teeth selects them.",
  pen: "Draw on the teeth with the button pressed, or with a finger.",
  eraser: "Go over a drawing: the whole of it is erased.",
  color: "Click a drawing or a text: it gets the chosen color.",
  moveText: "Drag a text on the teeth to its place. In the list, Ctrl and an arrow key move the marked one.",
};

export function DrawTab({
  lists,
  marks,
  pen,
  onPen,
  drawings,
}: {
  lists: Lists;
  marks: readonly Mark[];
  pen: Pen;
  onPen: (pen: Pen) => void;
  drawings: Drawings;
}) {
  const pairs = pairsOf(lists);
  const texts = textsOf(marks);
  const [chosen, setChosen] = useState<number | null>(null);
  /** What is typed: a new text, or another one for a text that is there. */
  const [writing, setWriting] = useState<{ of: Text | null; words: string } | null>(null);
  const marked = texts.find(({ id }) => id === chosen);

  const color = (value: Color, name: string) => (
    <button
      type="button"
      key={name}
      className={styles.color}
      style={{ backgroundColor: value }}
      aria-label={name}
      aria-pressed={pen.color === value}
      onClick={() => onPen({ ...pen, color: value })}
    />
  );
  const store = async () => {
    if (!writing?.words.trim()) return;
    const { of, words } = writing;
    const isStored = of ? await drawings.rewrite(of, words) : await drawings.write(pen.color, words);
    if (!isStored) return;
    setWriting(null);
    // It stands at the upper left: next one drags it to its place.
    if (!of) onPen({ ...pen, tool: "moveText" });
  };
  const onKeyDown = (event: KeyboardEvent, text: Text) => {
    const at = event.ctrlKey ? movedByKey(text.at, event.key) : null;
    if (at) void drawings.move(text, at);
    else if (event.key === "Delete") void drawings.erase(text.id);
    else return;
    event.preventDefault();
  };
  return (
    <div className={styles.tab}>
      {/* biome-ignore lint/a11y/useSemanticElements: buttons that belong together, and are no form */}
      <div role="group" aria-label="Tools" className={styles.row}>
        {tools.map(([tool, name]) => (
          <Button key={tool} pressed={pen.tool === tool} onPress={() => onPen({ ...pen, tool })}>
            {name}
          </Button>
        ))}
      </div>
      <p className={styles.quiet}>{says[pen.tool]}</p>
      <div className={styles.halves}>
        <section aria-label="Color" className={styles.part}>
          <h3>Color</h3>
          <div className={styles.colors}>
            {pairs.map(({ name, dark, light }) => (
              <span key={name} className={styles.pair}>
                {color(dark, `${name}, dark`)}
                {color(light, `${name}, light`)}
                {name}
              </span>
            ))}
            <span className={styles.pair}>
              {color(black, "Black")}
              Black
            </span>
          </div>
          <div className={styles.other}>
            <ColorField label="Other" value={pen.color} onChange={(next) => onPen({ ...pen, color: next as Color })} />
          </div>
        </section>
        <section aria-label="Text" className={styles.part}>
          <div className={styles.row}>
            <h3>Text</h3>
            <span className={styles.space} />
            <Button onPress={() => setWriting({ of: null, words: "" })}>Add</Button>
            <Button
              onPress={() => marked && void drawings.erase(marked.id)}
              {...(!marked && { why: "Please select a text first." })}
            >
              Delete
            </Button>
          </div>
          {writing && (
            <form
              className={styles.writing}
              onSubmit={(event) => {
                event.preventDefault();
                void store();
              }}
            >
              <TextField
                label={writing.of ? "Change the text" : "New text"}
                value={writing.words}
                onChange={(words) => setWriting({ ...writing, words })}
              />
              <Button kind="primary" type="submit" busy={drawings.isSaving}>
                {writing.of ? "Change" : "Put on the teeth"}
              </Button>
              <Button onPress={() => setWriting(null)}>Cancel</Button>
            </form>
          )}
          {texts.length > 0 && (
            <ul className={styles.texts}>
              {texts.map((text) => (
                <li key={text.id}>
                  <button
                    type="button"
                    aria-pressed={text.id === chosen}
                    onClick={() => setChosen(text.id)}
                    onDoubleClick={() => setWriting({ of: text, words: text.text })}
                    onKeyDown={(event) => onKeyDown(event, text)}
                  >
                    {text.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {marked && !writing ? (
            <span>
              <Button kind="subtle" onPress={() => setWriting({ of: marked, words: marked.text })}>
                Change the text
              </Button>
            </span>
          ) : (
            <p className={styles.quiet}>{texts.length > 0 ? "A double click changes the text." : "No texts yet."}</p>
          )}
        </section>
      </div>
    </div>
  );
}
