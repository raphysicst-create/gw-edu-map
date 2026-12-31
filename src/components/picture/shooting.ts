/** Takes pictures and films of the map. The map itself is only asked to pose. */
import type { Dispatch, SetStateAction } from "react";

import type { MapFrame, Shoot } from "@/components/map/useShoot";
import { APP_NAME, APP_NOTICE, type Drawn, type PictureCaption } from "@/lib/picture/caption";
import { filmPlan, recordCanvas, safeFilmType, type FilmType } from "@/lib/picture/film";
import type { PictureLayout } from "@/lib/picture/layout";
import { filmRatio, filmSize, stillRatio } from "@/lib/picture/size";
import { layOut, loadPictureFont, paintMap, writeSheet } from "./paint";

export type CaptionOf = (drawn: Drawn, film: boolean) => PictureCaption;
/** Says what the map has to pose for, as a React state does. */
export type Pose = Dispatch<SetStateAction<Shoot | null>>;
/** The map is only a part of the page. */
function mapOnPage(): { width: number; height: number } {
  const map = document.getElementById("school-map");
  return { width: map?.clientWidth || window.innerWidth, height: map?.clientHeight || window.innerHeight };
}

export interface Shot { blob: Blob; caption: PictureCaption; width: number; height: number; format: { name: string; extension: string } }

/** The names on the map find their places a moment after everything else. */
const SETTLE_MS = 350;
/** Long enough for a slow device to load a survey and to draw the lights in full size. */
const PATIENCE_MS = 15_000;
/** 30 pictures a second. A frame that comes a little early counts as well. */
const FILM_FRAME_MS = 1000 / 30 - 4;
const NOTHING_DRAWN = "지도를 그리지 못해 저장할 그림을 만들지 못했습니다. 페이지를 새로 고친 뒤 다시 해 주세요.";
const NO_ENCODER = "이 기기에서는 영상을 만들지 못합니다.";
const OUT_OF_SIGHT = "화면이 가려져 영상 만들기를 멈췄습니다. 이 화면을 켜 둔 채 다시 만들어 주세요.";
const RESIZED = "화면 크기가 바뀌어 영상 만들기를 멈췄습니다. 다시 만들어 주세요.";
const TOO_SLOW = "기기가 느려 영상에 모든 연도를 담지 못했습니다. 다른 탭과 앱을 닫고 다시 만들어 주세요.";

/** One session with the map, from its making on. It ends once: with a shot, with a reason why there is none, or with null. */
export class Shooting {
  readonly done: Promise<Shot | null>;
  over = false;
  private resolve!: (shot: Shot | null | Promise<Shot>) => void;
  private reject!: (error: Error) => void;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly pose: Pose, private readonly shoot: Shoot, private readonly onEnd = () => {}) {
    this.done = new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
    this.expectFrame();
    pose(shoot);
  }

  /** Gives up if this is not called again in time. */
  expectFrame() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.stop(NOTHING_DRAWN), PATIENCE_MS);
  }

  finish(shot: Promise<Shot>) {
    if (this.end()) this.resolve(shot);
  }

  /** Without a reason nobody has to be told. */
  stop(because?: string) {
    if (!this.end()) return;
    if (because) this.reject(new Error(because));
    else this.resolve(null);
  }

  private end(): boolean {
    if (this.over) return false;
    this.over = true;
    clearTimeout(this.timer);
    this.onEnd();
    // Later, because the map may be in the middle of a frame. By then another session may have begun.
    queueMicrotask(() => this.pose((now) => (now === this.shoot ? null : now)));
    return true;
  }
}

/** Tells whether the map has stood still long enough. */
function settling() {
  let since: number | null = null;
  return (still: boolean, time: number) => {
    since = still ? since ?? time : null;
    return since !== null && time - since >= SETTLE_MS;
  };
}

/** Every letter that a picture can need, also those of the years to come. */
const lettersOf = (caption: PictureCaption) => `${JSON.stringify(caption)}${APP_NAME}${APP_NOTICE}자료 없음많음적음높음낮음거의 같음년보다부터비교합니다0123456789,.%p`;

export function shootStill(pose: Pose, captionOf: CaptionOf): Shooting {
  const settled = settling(), page = mapOnPage(), ratio = stillRatio(page.width, page.height);
  const session = new Shooting(pose, {
    ratio,
    onFrame(frame) {
      if (session.over || !settled(frame.still, frame.time)) return;
      const { width, height } = frame, caption = captionOf(frame.drawn, false);
      // The map does not keep its picture, and the letters still have to be loaded.
      const copy = Object.assign(document.createElement("canvas"), { width: Math.round(width * ratio), height: Math.round(height * ratio) });
      paintMap(copy.getContext("2d")!, frame, 0, ratio);
      session.finish((async () => {
        const font = await loadPictureFont(lettersOf(caption));
        const layout = layOut({ width, height }, caption, font);
        const canvas = writeSheet({ layout, canvas: { width: copy.width, height: Math.round(layout.height * ratio) }, font, mapHeight: height });
        canvas.getContext("2d")!.resetTransform();
        canvas.getContext("2d")!.drawImage(copy, 0, Math.round(layout.mapTop * ratio));
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error(NOTHING_DRAWN);
        return { blob, caption, width: canvas.width, height: canvas.height, format: { name: "PNG", extension: "png" } };
      })());
    },
  });
  return session;
}

/** Plays through the years on the screen and records them. The years are left at the last one. */
export function shootFilm({ pose, latest, years, type, onYear }: {
  pose: Pose;
  /** What the screen shows at the moment. */
  latest: { readonly current: { year: number; captionOf: CaptionOf } };
  years: readonly number[];
  /** What to record as, if the device proves able to. */
  type: FilmType;
  onYear: (year: number) => void;
}): Shooting {
  const { stays } = filmPlan(years), settled = settling();
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d", { alpha: false })!;
  let font: string | null = null, safeType: FilmType | null = null, page = { width: 0, height: 0 }, scale = 1, first: PictureLayout | undefined;
  let recording: ReturnType<typeof recordCanvas> | null = null, paintedAt = 0, asked = years[0];
  let written: { captionOf: CaptionOf; caption: PictureCaption; sheet: HTMLCanvasElement } | null = null;
  /** The survey in the film right now, and since when. */
  let shown = { year: 0, since: 0 }, turned = years[0];

  const paint = (frame: MapFrame) => {
    const { year, captionOf } = latest.current;
    if (year !== shown.year) shown = { year, since: frame.time };
    // Another survey brings other words.
    if (written?.captionOf !== captionOf) {
      const caption = captionOf(frame.drawn, true), layout = layOut(page, caption, font!, years, first);
      if (!first) {
        first = layout;
        Object.assign(canvas, filmSize(layout.width, layout.height));
        scale = canvas.width / layout.width;
      }
      written = { captionOf, caption, sheet: writeSheet({ layout, canvas, font: font!, mapHeight: page.height }) };
    }
    context.drawImage(written!.sheet, 0, 0);
    paintMap(context, frame, first!.mapTop, scale);
    paintedAt = frame.time;
  };
  const ask = (year: number) => { asked = year; onYear(year); };
  const onHide = () => { if (document.hidden) session.stop(OUT_OF_SIGHT); };
  document.addEventListener("visibilitychange", onHide);
  const trial = new AbortController();
  const onEnd = () => {
    document.removeEventListener("visibilitychange", onHide);
    trial.abort();
    recording?.cancel();
  };

  const size = mapOnPage();
  ask(years[0]);
  const session = new Shooting(pose, {
    ratio: filmRatio(size.width, size.height),
    onFrame(frame) {
      if (session.over) return;
      if (recording) return film(frame, recording);
      if (font === null) {
        font = "";
        void loadPictureFont(lettersOf(latest.current.captionOf(frame.drawn, true))).then((loaded) => { font = loaded; });
      }
      if (!settled(frame.still && !!font && !!safeType && latest.current.year === years[0], frame.time)) return;
      page = { width: frame.width, height: frame.height };
      paint(frame);
      recording = recordCanvas(canvas, safeType!);
    },
  }, onEnd);
  void safeFilmType(type, filmSize(size.width, size.height), trial.signal).then((safe) => {
    if (safe) safeType = safe;
    else session.stop(NO_ENCODER);
  });
  function film(frame: MapFrame, { finish }: ReturnType<typeof recordCanvas>) {
    session.expectFrame();
    if (frame.width !== page.width || frame.height !== page.height) return session.stop(RESIZED);
    // The words of a survey are there one frame before its map.
    if (latest.current.year !== turned) turned = latest.current.year;
    else if (frame.time - paintedAt >= FILM_FRAME_MS) paint(frame);
    // Counted from when a survey is in the film, not from when it was asked for: a slow device would leave one out.
    const turn = years.indexOf(shown.year), over = frame.time - shown.since - stays[turn];
    if (over < 0) return;
    if (turn < years.length - 1) {
      if (over > PATIENCE_MS) return session.stop(TOO_SLOW);
      const next = years[turn + 1];
      return queueMicrotask(() => { if (!session.over && asked !== next) ask(next); });
    }
    const { caption } = written!, { width, height } = canvas;
    session.finish(finish().then((blob) => ({ blob, caption, width, height, format: safeType! })));
  }
  return session;
}
