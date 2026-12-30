/** Puts the map and its words on one canvas. */
import { primaryFamily } from "@/components/map/useFontGate";
import type { MapFrame } from "@/components/map/useShoot";
import type { PictureCaption } from "@/lib/picture/caption";
import { layOutPicture, type Measure, type PictureLayout, type Weight } from "@/lib/picture/layout";
import { HUD_THEME, THEME } from "@/lib/theme";

const FONT_PATIENCE_MS = 4000;
const TONES = { ink: THEME.ink, muted: THEME.inkMuted, accent: THEME.accent };

/** Loads the letters that will be written and returns the font. A canvas does not wait for them by itself. */
export async function loadPictureFont(letters: string): Promise<string> {
  const family = primaryFamily(getComputedStyle(document.body).getPropertyValue("--font-sans"));
  const loaded = Promise.all([400, 600, 700].map((weight) => (document.fonts as FontFaceSet | undefined)?.load(`${weight} 20px ${family || "sans-serif"}`, letters)));
  await Promise.race([loaded, new Promise((resolve) => setTimeout(resolve, FONT_PATIENCE_MS))]).catch(() => {});
  return family ? `${family}, sans-serif` : "sans-serif";
}

const setFont = (context: CanvasRenderingContext2D, font: string, size: number, weight: Weight) => { context.font = `${weight} ${size}px ${font}`; };

/** Where everything stands on the sheet around a map of this size. */
export function layOut(map: { width: number; height: number }, caption: PictureCaption, font: string, years?: readonly number[], like?: PictureLayout): PictureLayout {
  const context = document.createElement("canvas").getContext("2d")!;
  const measure: Measure = (text, size, weight) => { setFont(context, font, size, weight); return context.measureText(text).width; };
  return layOutPicture(map, caption, measure, years, like);
}

/** The map as it is on the screen, into its place on the sheet. */
export function paintMap(context: CanvasRenderingContext2D, frame: MapFrame, mapTop: number, scale: number) {
  const place = [0, Math.round(mapTop * scale), context.canvas.width, Math.round(frame.height * scale)] as const;
  context.fillStyle = frame.world ? "#000" : THEME.surface;
  context.fillRect(...place);
  if (frame.world) context.drawImage(frame.world, ...place);
  context.drawImage(frame.map, ...place);
}

/** The paper with all its words, and the place of the map left empty. */
export function writeSheet({ layout, canvas, font, mapHeight }: { layout: PictureLayout; canvas: { width: number; height: number }; font: string; mapHeight: number }): HTMLCanvasElement {
  const sheet = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height });
  const context = sheet.getContext("2d")!;
  const { width, height, mapTop, texts, marks, dots } = layout;
  context.fillStyle = HUD_THEME.panelFill;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(canvas.width / width, canvas.height / height);
  context.fillStyle = THEME.line;
  context.fillRect(0, mapTop - 1, width, mapHeight + 2);
  for (const { x, y, width, height, color } of marks) {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  }
  if (dots.length) {
    const line = dots[0].radius / 3, bar = (to: number) => context.fillRect(dots[0].x, dots[0].y - line, to - dots[0].x, line * 2);
    context.fillStyle = THEME.line;
    bar(dots[dots.length - 1].x);
    context.fillStyle = THEME.accent;
    bar((dots.findLast((dot) => dot.passed) ?? dots[0]).x);
    for (const { x, y, radius, passed, current } of dots) {
      context.fillStyle = passed ? THEME.accent : THEME.line;
      context.beginPath();
      context.arc(x, y, current ? radius * 1.5 : radius, 0, Math.PI * 2);
      context.fill();
    }
  }
  for (const { text, x, y, size, weight, tone } of texts) {
    setFont(context, font, size, weight);
    context.fillStyle = TONES[tone];
    context.fillText(text, x, y);
  }
  return sheet;
}
