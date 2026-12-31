import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { MapFrame, Shoot } from "@/components/map/useShoot";
import { shootFilm } from "@/components/picture/shooting";
import type { PictureCaption } from "@/lib/picture/caption";
import { filmType } from "@/lib/picture/film";

vi.mock("@/components/picture/paint", () => ({
  loadPictureFont: async () => "font",
  layOut: () => ({ width: 800, height: 600, mapTop: 0 }),
  writeSheet: () => document.createElement("canvas"),
  paintMap: () => {},
}));

/** What a film is recorded as, and why it is not, in a browser whose H.264 encoder answers as told. */
async function film(encoder: "works" | "fails" | "hangs", supported: (type: string) => boolean = () => true) {
  const recorded: string[] = [], closed = vi.fn();
  vi.stubGlobal("MediaRecorder", class {
    static isTypeSupported = supported;
    state = "inactive";
    constructor(_: unknown, { mimeType }: { mimeType: string }) { recorded.push(mimeType); }
    start() {}
  });
  vi.stubGlobal("VideoFrame", class { close() {} });
  vi.stubGlobal("VideoEncoder", class {
    static isConfigSupported = async () => ({ supported: true }); // the broken one says so too
    state = "configured";
    constructor(private readonly on: { output: () => void; error: (error: Error) => void }) {}
    configure() {}
    encode() {}
    close() { this.state = "closed"; closed(); }
    async flush() {
      if (encoder === "hangs") return new Promise(() => {});
      if (encoder === "works") return this.on.output();
      this.state = "closed";
      this.on.error(new Error("Flushing error."));
      throw new Error("Aborted");
    }
  });
  let shoot: Shoot | null = null;
  const session = shootFilm({
    pose: (next) => { shoot = typeof next === "function" ? next(shoot) : next; },
    latest: { current: { year: 2022, captionOf: () => ({}) as PictureCaption } },
    years: [2022, 2026], type: filmType()!, onYear: () => {},
  });
  let problem = "";
  session.done.catch((error: Error) => { problem = error.message; });
  for (let time = 0; time < 5000 && !session.over && !recorded.length; time += 100) {
    shoot!.onFrame({ width: 800, height: 600, still: true, time, drawn: {} } as unknown as MapFrame);
    await vi.advanceTimersByTimeAsync(100);
  }
  const before = closed.mock.calls.length;
  session.stop();
  await vi.advanceTimersByTimeAsync(0);
  return { recorded, problem, closed: { before, after: closed.mock.calls.length } };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage() {}, fillRect() {} } as never);
  HTMLCanvasElement.prototype.captureStream = () => ({ getTracks: () => [] }) as unknown as MediaStream;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLCanvasElement.prototype as Partial<HTMLCanvasElement>).captureStream;
});

it("keeps the best H.264 where the encoder works", async () => {
  expect((await film("works")).recorded).toEqual(["video/mp4;codecs=avc1.640033"]);
});

// Chrome and Edge do not report such an encoder to a MediaRecorder: the whole tab crashes.
it("does not record with an encoder that fails", async () => {
  expect((await film("fails")).recorded).toEqual(["video/mp4;codecs=avc1.580033"]);
  expect((await film("fails", (type) => !type.includes("avc1.58"))).recorded).toEqual(["video/webm;codecs=vp9"]);
  const nothingElse = await film("fails", (type) => /avc1\.(64|42)/.test(type));
  expect(nothingElse).toMatchObject({ recorded: [], problem: "이 기기에서는 영상을 만들지 못합니다." });
});

it("waits for the encoder's answer, and lets go of it when the film is cancelled", async () => {
  expect(await film("hangs")).toMatchObject({ recorded: [], problem: "", closed: { before: 0, after: 1 } });
});
