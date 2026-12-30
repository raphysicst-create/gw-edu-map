import { describe, expect, it } from "vitest";

import { filmRatio, filmSize, stillRatio } from "@/lib/picture/size";

/** The map of a desktop, of a phone, of a tablet and of a very large screen. */
const MAPS = [[864, 393], [354, 377], [700, 500], [2560, 1300], [5120, 1440]] as const;

describe("how large a picture is", () => {
  it("is sharp on every screen, but never larger than a 4K one", () => {
    expect(stillRatio(864, 393)).toBe(3);
    expect(stillRatio(354, 377)).toBe(3);
    for (const [width, height] of MAPS) {
      const ratio = stillRatio(width, height);
      expect(ratio).toBeGreaterThanOrEqual(1);
      if (ratio > 1) expect(width * height * ratio ** 2).toBeLessThanOrEqual(3840 * 2160 * 1.001);
    }
  });

  it("gives a film even sides, at most 1920 long, in the shape of the sheet", () => {
    expect(filmSize(1280, 720)).toEqual({ width: 1920, height: 1080 });
    for (const [width, height] of [...MAPS, [321, 569], [865, 621]]) {
      const film = filmSize(width, height);
      expect([film.width % 2, film.height % 2]).toEqual([0, 0]);
      expect(Math.max(film.width, film.height)).toBeLessThanOrEqual(1920);
      expect(Math.abs(film.width / film.height - width / height)).toBeLessThan(0.01);
    }
  });

  it("does not make the device draw more of the map than a film shows", () => {
    for (const [width, height] of MAPS) {
      const ratio = filmRatio(width, height);
      expect(ratio).toBeGreaterThanOrEqual(1);
      expect(ratio).toBeLessThanOrEqual(2);
      if (ratio > 1) expect(Math.max(width, height) * ratio).toBeLessThanOrEqual(1920.001);
    }
  });
});
