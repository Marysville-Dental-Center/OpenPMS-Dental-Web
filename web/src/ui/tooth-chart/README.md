# The tooth chart

Drawn in the browser as the Windows program draws it: the same models, light, colors, places and numbers. It knows no patients, procedure codes or
statuses. The page that uses it says what is on which tooth and in which color.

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
| `placing.ts`, `scene.ts`, `flat.ts`, `light.ts`                | What is drawn where, in which color, and what lies over what               |
| `tools.ts`                                                     | Pen, eraser, another color, moving a text                                  |
| `hit.ts`, `selecting.ts`                                       | Which surface and which tooth a click means; the arrow keys                |
| `words.ts`                                                     | The same in words                                                          |
| `webgl.ts`, `overlay.ts`, `drawing.ts`, `ToothChart.tsx`       | The drawing. All above it runs without a browser                           |
| `picture.ts`                                                   | The chart as a picture of one size, to be kept                             |
| `teeth.bin`                                                    | The models, made by `tools/tooth_models.py`                                |
| `try/`                                                         | Five made-up mouths, and a page to look at them. Not part of what is built |

**To look at it and measure:** `npm run dev` in `web`, then <http://localhost:5173/src/ui/tooth-chart/try/index.html>.

**To make the models again,** with a checkout of OpenPMS-Dental beside this repository: `python3 tools/tooth_models.py ../OpenPMS-Dental`.

**Drawing on it:** `tool` says what a press does in place of selecting: pen, eraser, another color, moving a text. The chart shows the stroke while it is
drawn and hands it over when it is let go; the page stores it and gives it back with the content. Drawings and texts are known by their `id`.

**Not drawn:** the graphical perio chart.

Where each part comes from: [NOTICE](../../../../NOTICE).
