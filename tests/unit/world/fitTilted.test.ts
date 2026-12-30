import { WebMercatorViewport } from "@deck.gl/core";
import { describe, expect, it } from "vitest";
import { fitTilted } from "@/components/map/camera";
import { ringsOf, type RegionsFeatureCollection } from "@/lib/geo/geo";
import { readReleased } from "../releaseFixture";

const border = readReleased<RegionsFeatureCollection>("regions.geojson").features.flatMap((f) => ringsOf(f).flat());

describe("fitTilted", () => {
  it.each([
    ["desktop", { width: 994, height: 386 }, { top: 68, right: 12, bottom: 12, left: 12 }, 45],
    ["phone", { width: 354, height: 355 }, { top: 56, right: 12, bottom: 12, left: 36 }, 40],
  ] as const)("shows the whole province in the free area of a %s", (_, size, insets, pitch) => {
    const view = fitTilted({ longitude: 128.2, latitude: 37.8, zoom: 7, minZoom: 6 }, border, size, insets, pitch, 14);
    const seen = new WebMercatorViewport({ ...view, ...size, pitch, bearing: 0 });
    const at = border.map(([lng, lat]) => seen.project([lng, lat]));
    const xs = at.map(([x]) => x), ys = at.map(([, y]) => y);
    const [x0, x1] = [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b))];
    const [y0, y1] = [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))];
    expect(x0).toBeGreaterThan(insets.left - 2);
    expect(x1).toBeLessThan(size.width - insets.right + 2);
    expect(y0).toBeGreaterThan(insets.top - 2);
    expect(y1).toBeLessThan(size.height - insets.bottom + 2);
    // And no smaller than needed.
    expect(Math.max((x1 - x0) / (size.width - insets.left - insets.right), (y1 - y0) / (size.height - insets.top - insets.bottom))).toBeGreaterThan(0.97);
  });
});
