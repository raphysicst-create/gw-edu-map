/**
 * A saved picture is a sheet of paper: the title at the top, the map across the
 * whole width, the legend and the sources below. No word lies on the map.
 * Pure: the caller tells how wide a text is.
 */
import { APP_NAME, APP_NOTICE, type PictureCaption } from "./caption";

export type Weight = 400 | 600 | 700;
export type Tone = "ink" | "muted" | "accent";
export type Measure = (text: string, size: number, weight: Weight) => number;

export interface PictureText { text: string; x: number; /** Of the baseline. */ y: number; size: number; weight: Weight; tone: Tone }
export interface PictureMark { x: number; y: number; width: number; height: number; color: string }
export interface PictureLayout {
  width: number;
  height: number;
  /** Where the map begins. */
  mapTop: number;
  texts: PictureText[];
  marks: PictureMark[];
  /** The surveys of a film on a line. */
  dots: { x: number; y: number; radius: number; passed: boolean; current: boolean }[];
}

const LINE = 1.42;
const APART = " · ";

/** Breaks between words, and inside one only if it is longer than a line. */
function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(" ")) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= width) { line = joined; continue; }
    if (line) lines.push(line);
    while (measure(word) > width && word.length > 1) {
      let end = word.length - 1;
      while (end > 1 && measure(word.slice(0, end)) > width) end--;
      lines.push(word.slice(0, end));
      word = word.slice(end);
    }
    line = word;
  }
  return line ? [...lines, line] : lines;
}

/** Breaks between the parts of a list, and inside one only if it is longer than a line. */
function wrapList(text: string, width: number, measure: (text: string) => number): string[] {
  return text.split(APART).reduce<string[]>((lines, part) => {
    const last = lines.at(-1);
    if (last !== undefined && measure(last + APART + part) <= width) return [...lines.slice(0, -1), last + APART + part];
    return [...lines, ...wrap(part, width, measure)];
  }, []);
}

/**
 * `map` is the size of the map on the page, which the sheet takes over as its own unit.
 * `film` are the stops of a film, whose sheets all have the form of the first: `like`.
 */
export function layOutPicture(map: { width: number; height: number }, caption: PictureCaption, measure: Measure, film?: readonly number[], like?: PictureLayout): PictureLayout {
  const { width } = map, wide = width >= 600;
  const unit = Math.min(1.5, Math.max(0.85, width / (wide ? 860 : 375)));
  const margin = (wide ? 26 : 16) * unit, room = width - margin * 2;
  const texts: PictureText[] = [], marks: PictureMark[] = [];
  let dots: PictureLayout["dots"] = [];

  /** Writes lines from `y` down and returns where they end. */
  const write = (text: string, y: number, size: number, weight: Weight, tone: Tone, x = margin, space = room) => {
    for (const line of wrap(text, space, (part) => measure(part, size, weight))) {
      texts.push({ text: line, x, y: y + size, size, weight, tone });
      y += size * LINE;
    }
    return y;
  };

  // ---- the title, beside the year and its line of surveys where a film has room for both
  const small = 12.5 * unit, titleSize = 14 * unit;
  const top = margin * 0.8, timeRoom = wide ? Math.min(250 * unit, room * 0.4) : room;
  let y = top;
  let timeEnd = 0;
  if (film) {
    const x = wide ? width - margin - timeRoom : margin;
    const yearSize = (wide ? 40 : 36) * unit, stop = 11 * unit, radius = 4 * unit;
    const yearText = `${caption.year}년`;
    texts.push({ text: yearText, x: wide ? width - margin - measure(yearText, yearSize, 700) : x, y: y + yearSize, size: yearSize, weight: 700, tone: "accent" });
    const line = y + yearSize + 20 * unit, half = measure("2026", stop, 600) / 2, step = (timeRoom - half * 2) / Math.max(1, film.length - 1);
    dots = film.map((year, i) => ({ x: x + half + i * step, y: line, radius, passed: year <= (caption.year ?? 0), current: year === caption.year }));
    dots.forEach((dot, i) => texts.push({ text: String(film[i]), x: dot.x - half, y: line + 9 * unit + stop, size: stop, weight: dot.current ? 600 : 400, tone: dot.current ? "ink" : "muted" }));
    timeEnd = line + 9 * unit + stop * LINE;
    if (!wide) { y = timeEnd + 8 * unit; timeEnd = 0; }
  }
  const space = film && wide ? room - timeRoom - 30 * unit : room;
  y = write(caption.title, y, titleSize, 600, "muted", margin, space);
  y = write(caption.headline, y + 2 * unit, (wide ? 28 : 22) * unit, 700, "ink", margin, space);
  if (film) for (const line of caption.change) y = line ? write(line, y + unit, small, 600, "accent", margin, space) : y + unit + small * LINE;
  // A picture has no line of years, so the day it shows is all it says about time.
  y = write(caption.details.join(APART), y + 2 * unit, small, 400, "muted", margin, space);
  const mapTop = like?.mapTop ?? Math.ceil(Math.max(y, timeEnd) + margin * 0.6);

  // ---- the legend, in lines as long as the sheet is wide
  const size = 12 * unit, box = size * 0.8, gap = size * 0.5, row = size * 1.7;
  y = mapTop + map.height + margin * 0.6;
  const { key, items } = caption.legend, rgb = ([r, g, b]: readonly number[]) => `rgb(${r},${g},${b})`;
  let x = margin;
  if (key) { texts.push({ text: key, x, y: y + size, size, weight: 600, tone: "ink" }); x += measure(key, size, 600) + size * 1.4; }
  // Steps without a name of their own belong to a ramp and stand side by side.
  const ramp = items.some(({ label }) => !label);
  if (ramp) {
    const part = size * 2.4, last = items.length - 1, ends = [items[0].label, items[last].label];
    const long = measure(ends[0], size, 400) + measure(ends[1], size, 400) + gap * 2 + part * items.length;
    if (x > margin && x + long > width - margin) { x = margin; y += row; }
    texts.push({ text: ends[0], x, y: y + size, size, weight: 400, tone: "muted" });
    x += measure(ends[0], size, 400) + gap;
    items.forEach(({ color }, i) => marks.push({ x: x + i * part, y: y + size * 0.35, width: part + 0.5, height: size * 0.6, color: rgb(color) }));
    texts.push({ text: ends[1], x: x + part * items.length + gap, y: y + size, size, weight: 400, tone: "muted" });
  } else for (const { label, color } of items) {
    const long = box + gap + measure(label, size, 400);
    if (x > margin && x + long > width - margin) { x = margin; y += row; }
    marks.push({ x, y: y + size * 0.64 - box / 2, width: box, height: box, color: rgb(color) });
    texts.push({ text: label, x: x + box + gap, y: y + size, size, weight: 400, tone: "muted" });
    x += long + size * 1.3;
  }
  y += row + 4 * unit;

  // ---- what the numbers mean, where they come from, and who made this
  const fine = 10.5 * unit, fineWidth = (part: string) => measure(part, fine, 400);
  for (const line of [...wrap(caption.note, room, fineWidth), ...wrapList(caption.source, room, fineWidth)]) y = write(line, y, fine, 400, "muted");
  y += 5 * unit;
  const sign = 11.5 * unit, nameWidth = measure(APP_NAME, sign, 700) + sign * 0.8;
  texts.push({ text: APP_NAME, x: margin, y: y + sign, size: sign, weight: 700, tone: "ink" });
  if (nameWidth + measure(APP_NOTICE, fine, 400) <= room) texts.push({ text: APP_NOTICE, x: margin + nameWidth, y: y + sign, size: fine, weight: 400, tone: "muted" });
  else { y += sign * LINE; texts.push({ text: APP_NOTICE, x: margin, y: y + fine, size: fine, weight: 400, tone: "muted" }); }
  y += sign * LINE + margin * 0.6;
  return { width, height: like?.height ?? Math.ceil(y), mapTop, texts, marks, dots };
}
