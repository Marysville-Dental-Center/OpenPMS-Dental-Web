// SPDX-License-Identifier: AGPL-3.0-or-later
// Without a browser there is no WebGL, so what is drawn is replaced here. What is really drawn: trial/proof.mjs.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { filtered, NO_FILTERS } from "./filters";
import { ImageViewer, type ImageViewerProps, type ViewSettings } from "./ImageViewer";
import type { ViewerImage } from "./image";
import { createRenderer, DrawingFailed, type Renderer } from "./renderer";

vi.mock("./renderer", async (original) => ({
  ...(await original<typeof import("./renderer")>()),
  createRenderer: vi.fn(),
}));

const renderer = { setImage: vi.fn(), draw: vi.fn(), readPicture: vi.fn(), dispose: vi.fn() } satisfies Renderer;
const image: ViewerImage = {
  width: 4,
  height: 2,
  pixels: new Uint16Array(8),
  bitsStored: 12,
  photometric: "MONOCHROME2",
  kind: "dicom",
};
const saved = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(createRenderer).mockReturnValue(renderer);
});
afterEach(cleanup);

function Page({ start, ...props }: Partial<ImageViewerProps> & { start?: Partial<ViewSettings> }) {
  const [settings, setSettings] = useState<ViewSettings>({
    window: { min: 0, max: 255 },
    turn: 0,
    flipped: false,
    ...start,
  });
  return (
    <ImageViewer
      image={image}
      label="Bitewing, right"
      settings={settings}
      onSettings={(next, isSettled) => {
        setSettings(next);
        saved(next, isSettled);
      }}
      {...props}
    />
  );
}

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const settings = () => saved.mock.lastCall?.[0] as ViewSettings;

test("names the picture and says what is shown", async () => {
  const { container } = render(<Page start={{ turn: 90, window: { min: 1600, max: 2400 } }} />);
  expect(screen.getByRole("application", { name: "Bitewing, right" })).toBeTruthy();
  expect(screen.getByText(/4 × 2, 12 bit/).textContent).toContain(
    "grays 100 to 150 · turned 90° clockwise · scale not known",
  );
  expect((await axe.run(container)).violations).toEqual([]);
});

test("filters are drawn as they are calculated, never the image without them", async () => {
  const filters = { ...NO_FILTERS, isAutoContrast: true, isInverted: true };
  const window = { min: 0, max: 255 };
  const { rerender } = render(<Page start={{ window, filters }} />);
  await waitFor(() => expect(renderer.setImage).toHaveBeenCalled());
  const [drawn] = renderer.setImage.mock.calls[0] ?? [];
  expect(drawn).toEqual(filtered(image, window, filters).image);
  expect(screen.getByText(/4 × 2, 12 bit/).textContent).toContain("auto contrast · inverted · scale not known");
  rerender(<Page key="other" start={{ window }} />);
  await waitFor(() => expect(renderer.setImage).toHaveBeenLastCalledWith(image));
});

test("turns and flips as the Windows app stores it", () => {
  render(<Page />);
  press("+90, Rotate Right");
  expect(settings()).toMatchObject({ turn: 90, flipped: false });
  press("Flip");
  expect(settings()).toMatchObject({ turn: 270, flipped: true });
  press("-90, Rotate Left");
  expect(settings()).toMatchObject({ turn: 180, flipped: true });
  expect(screen.getAllByRole("status").at(-1)?.textContent).toBe("turned 180° clockwise, flipped");
});

test("dragging with the right button tells each step, and when it is let go", () => {
  render(<Page />);
  const picture = screen.getByRole("application");
  picture.setPointerCapture = () => {};
  const mouse = { pointerId: 1, button: 2 };
  fireEvent.pointerDown(picture, { ...mouse, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(picture, { ...mouse, clientX: 400, clientY: 100 });
  expect(saved).toHaveBeenLastCalledWith({ window: { min: 96, max: 159 }, turn: 0, flipped: false }, false);
  fireEvent.pointerUp(picture, { ...mouse, clientX: 400, clientY: 100 });
  expect(saved.mock.lastCall?.[1]).toBe(true);
});

test("without the right, a button can be reached and says what is needed", () => {
  render(<Page readOnlyReason="Needs the permission Image Edit" />);
  const button = screen.getByRole("button", { name: "Flip", description: "Needs the permission Image Edit" });
  expect(button.hasAttribute("disabled")).toBe(false);
  press("Flip");
  expect(saved).not.toHaveBeenCalled();
  expect(screen.getAllByRole("status").at(-1)?.textContent).toBe("Needs the permission Image Edit");
});

test("measures with the keys", () => {
  render(
    <Page
      image={{
        ...image,
        width: 400,
        height: 200,
        pixels: new Uint16Array(80000),
        spacing: { x: 0.1, y: 0.1, unit: "mm", decimals: 1 },
      }}
    />,
  );
  press("Measure");
  const picture = screen.getByRole("application");
  expect(document.activeElement).toBe(picture);
  fireEvent.keyDown(picture, { key: "Enter" });
  for (let i = 0; i < 5; i++) fireEvent.keyDown(picture, { key: "ArrowRight", shiftKey: true });
  fireEvent.keyDown(picture, { key: "Enter" });
  expect(screen.getAllByRole("status").at(-1)?.textContent).toBe("Length 5.0 mm");
  fireEvent.keyDown(picture, { key: "Escape" });
  expect(screen.getByRole("button", { name: "Measure" }).getAttribute("aria-pressed")).toBe("false");
});

test("leaves Left and Right to the page", () => {
  render(<Page />);
  expect(fireEvent.keyDown(screen.getByRole("application"), { key: "ArrowRight" })).toBe(true);
  expect(fireEvent.keyDown(screen.getByRole("application"), { key: "+" })).toBe(false);
});

test("says plainly when WebGL 2 is missing, and changes nothing unseen", () => {
  vi.mocked(createRenderer).mockReturnValue(null);
  render(<Page />);
  expect(screen.getByRole("alert").textContent).toContain("WebGL 2 is missing");
  press("Flip");
  expect(saved).not.toHaveBeenCalled();
});

test("when the graphics card is reset, the picture is given to it again", () => {
  render(<Page />);
  const canvas = screen.getByRole("application");
  expect(fireEvent(canvas, new Event("webglcontextlost", { cancelable: true }))).toBe(false); // asks for it back
  expect(screen.getByRole("alert").textContent).toContain("was reset");
  renderer.setImage.mockClear();
  fireEvent(canvas, new Event("webglcontextrestored"));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(renderer.setImage).toHaveBeenCalledWith(image);
});

test("says why an image can't be shown", () => {
  const { rerender } = render(<Page image={{ ...image, pixels: new Uint16Array(7) }} />);
  expect(screen.getByRole("alert").textContent).toBe("This image can't be shown. It isn't complete.");
  renderer.setImage.mockImplementation(() => {
    throw new DrawingFailed("Too large.");
  });
  rerender(<Page image={{ ...image }} />);
  expect(screen.getByRole("alert").textContent).toBe("This image can't be shown. Too large.");
});

test("says it when the graphics driver refuses", () => {
  vi.mocked(createRenderer).mockImplementation(() => {
    throw new DrawingFailed("The driver refused.");
  });
  render(<Page />);
  expect(screen.getByRole("alert").textContent).toBe("This image can't be shown. The driver refused.");
});
