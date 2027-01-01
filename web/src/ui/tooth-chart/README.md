# The tooth chart

Teeth and what is done on them, drawn in the browser. What is on which tooth, the places, the numbers and what a click means are those of the Windows program; the
look is its own ([decisions](../../../../docs/decisions.md#14-tooth-chart)). It knows no patients, procedure codes or statuses. The page that uses it says what is on which tooth and in which color.

```tsx
<ToothChart
  content={{
    teeth: [{ kind: "missing", tooth: "4" }],
    treatments: [
      { kind: "crown", tooth: "3", color: "#c60000", note: "planned" },
      { kind: "filling", tooth: "14", surfaces: "MOD", color: "#0000b5" },
    ],
  }}
  selected={selected}
  onSelect={setSelected}
  onToothClick={({ tooth, surface }) => {}}
/>;
```

`ToothChartWords` is the list that says the same in words. It belongs beside the chart; where nothing can be drawn it takes its place.

| File                                                           | What                                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `content.ts`                                                   | What the page can say                                                      |
| `teeth.ts`, `rootCanals.ts`, `font.ts`, `matrix.ts`, `view.ts` | Facts and sums: names, widths, places, numbers, letters, mm to pixels      |
| `arrange.ts`                                                   | What is on each tooth, when everything said is put together                |
| `placing.ts`, `scene.ts`, `flat.ts`, `light.ts`                | What is drawn where, made of what, in which color, and what lies over what |
| `canal.ts`                                                     | Root canals, as bands that face the eye                                    |
| `region.ts`                                                    | What of the picture a change is about, so that only this is drawn anew     |
| `look.ts`, `turning.ts`                                        | From where the chart is seen, and how a hand changes it                    |
| `tools.ts`                                                     | Pen, eraser, another color, moving a text                                  |
| `hit.ts`, `selecting.ts`                                       | Which surface and which tooth a click means; the arrow keys                |
| `words.ts`                                                     | The same in words                                                          |
| `shaders.ts`                                                   | Light and materials: what the graphics card does for each point            |
| `webgl.ts`, `overlay.ts`, `drawing.ts`, `ToothChart.tsx`       | The drawing. All above but the shaders runs without a browser              |
| `picture.ts`                                                   | The chart as a picture of one size, to be kept                             |
| `teeth.bin`                                                    | The models, made by `tools/tooth_models.py`, packed with gzip              |
| `try/`                                                         | Made-up mouths, and a page to look at them. Not part of what is built      |

**Three canvases** lie over each other: the ground in the practice's color with the columns of the chosen teeth; the teeth, with nothing where no tooth is; lines, letters and numbers. So
choosing a tooth or moving the mouse draws no tooth anew.

**What keeps its meaning:** a color always comes from the content, and a material only says what kind of work it is (`materials` in `light.ts`): ceramic for crowns, pontics and veneers,
satin for fillings, metal for implants and brackets. Natural teeth have no color of the content.

**To look at it and measure:** `npm run dev` in `web`, then <http://localhost:5173/src/ui/tooth-chart/try/index.html>. One mouth alone, on
another ground: `?mouth=3&width=700&ground=969198&letters=ffffff&selected=3,19`.

**To make the models again,** with a checkout of OpenPMS-Dental beside this repository: `python3 tools/tooth_models.py ../OpenPMS-Dental`. It says
what it does to them, step by step, and checks that every surface is still where it was.

**From where it is seen** is a `look`: from the tongue, tilted, turned, larger. With `onLook` the chart can be turned by mouse, with two fingers and by keyboard; the page
keeps the look and gives it back. It is no part of the content, so a picture of the chart always shows the normal view.

**Drawing on it:** `tool` says what a press does in place of selecting: pen, eraser, another color, moving a text. The chart shows the stroke while it is
drawn and hands it over when it is let go; the page stores it and gives it back with the content. Drawings and texts are known by their `id`.

**Without a graphics card** the same is drawn with fewer triangles and points (`isSlow` in `webgl.ts`). Without WebGL2 the words stand in its place.

**Not drawn:** the graphical perio chart.

Where each part comes from: [NOTICE](../../../../NOTICE).
