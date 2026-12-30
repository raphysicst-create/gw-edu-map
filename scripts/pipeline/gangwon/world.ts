/**
 * Builds public/world, the ground of the light map (입체 지도):
 *   relief.webp       how steep and how high the land is (red/green: slope, blue: land and height)
 *   relief-fine.avif  the same with four times the pixels, fetched only by who looks closer
 *   edges.jpg         soft light around the borders (red: near, green: wide, blue: the whole province)
 *   world.json        시군 areas as triangles, their borders, and places for the names
 *
 * Borders and schools come from the published release, so the light map can
 * never show other borders than the flat one. Heights come from the Terrain
 * Tiles open data set and are used for shading only: everything that shows a
 * number stands on flat ground, so no mountain lifts a school.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { LineString, MultiLineString, MultiPolygon, Polygon } from "geojson";
import mapshaper from "mapshaper";
import sharp from "sharp";
import type { WorldAssets } from "../../../src/components/world/assets";
import { HIGHEST_M, pillarPixels } from "../../../src/components/world/scale";
import { splitRegionIslands, unionBbox, type RegionsFeatureCollection } from "../../../src/lib/geo/geo";
import { toCommon } from "../../../src/lib/geo/mercator";
import type { SchoolsFile } from "../../../src/lib/schools/types";
import { downloadIfMissing } from "../lib/download";
import { boxOf, checkWorld, decodeTerrarium, finer, placeLabels, slopes, tilesAround, triangulate, type Point, type Standing, type TileRange } from "../lib/world";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const TILES = path.join(ROOT, "data/raw/terrain");
const DATA = path.join(ROOT, "public/data");
const OUT = path.join(ROOT, "public/world");
const terrainUrl = (z: number, x: number, y: number) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

const TILE_ZOOM = 9;
const TILE_SIZE = 256;
/** Hills are drawn steeper than they are, or they would not show at this scale. */
const EXAGGERATION = 2.6;
/** The flat map's own borders, a little lighter to load. */
const SIMPLIFY_PERCENT = 40;
const SCALE = 1e-5;
/** Usual openings of the map on a desktop and on a phone, with the tilt of each. */
const VIEWS = [{ zoom: 7.8, height: 460 }, { zoom: 7, height: 360 }];

const readJson = async <T>(file: string) => JSON.parse(await readFile(file, "utf8")) as T;
const polygonsOf = (geometry: Polygon | MultiPolygon) => (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) as Point[][][];

async function shape(commands: string, input: string): Promise<string> {
  const output = await mapshaper.applyCommands(`-i input.geojson ${commands} -o output.geojson format=geojson`, { "input.geojson": input });
  return output["output.geojson"];
}

/** Mapshaper answers with bare geometries or with features, depending on the command. */
function geometries<T>(text: string): T[] {
  const parsed = JSON.parse(text) as { geometries?: T[]; features?: { geometry: T }[] };
  return parsed.geometries ?? parsed.features!.map((feature) => feature.geometry);
}

const sizeOf = (tiles: TileRange) => ({ width: (tiles.x1 - tiles.x0) * TILE_SIZE, height: (tiles.y1 - tiles.y0) * TILE_SIZE });

/** Metres above the sea for every pixel of the tiles, and which way the ground leans there. */
async function readLand(tiles: TileRange, latitude: number) {
  const { width, height } = sizeOf(tiles), heights = new Float32Array(width * height);
  for (let y = tiles.y0; y < tiles.y1; y++) for (let x = tiles.x0; x < tiles.x1; x++) {
    const file = path.join(TILES, `${tiles.z}-${x}-${y}.png`);
    await downloadIfMissing(terrainUrl(tiles.z, x, y), file);
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== TILE_SIZE || info.height !== TILE_SIZE || info.channels !== 3) throw new Error(`unexpected tile ${file}: ${info.width}×${info.height}×${info.channels}`);
    const tile = decodeTerrarium(data);
    for (let row = 0; row < TILE_SIZE; row++)
      heights.set(tile.subarray(row * TILE_SIZE, (row + 1) * TILE_SIZE), ((y - tiles.y0) * TILE_SIZE + row) * width + (x - tiles.x0) * TILE_SIZE);
  }
  const metresPerPixel = (40_075_016.7 * Math.cos((latitude * Math.PI) / 180)) / (2 ** tiles.z * TILE_SIZE);
  return { heights, slope: slopes(heights, width, height, metresPerPixel, EXAGGERATION) };
}

async function main() {
  const { dataVersion } = await readJson<{ dataVersion: string }>(path.join(DATA, "manifest.json"));
  const release = path.join(DATA, "releases", dataVersion);
  const published = await readJson<RegionsFeatureCollection>(path.join(release, "regions.geojson"));
  const { schools } = await readJson<SchoolsFile>(path.join(release, "schools.json"));
  const tiles = tilesAround(unionBbox(published.features), TILE_ZOOM), box = boxOf(tiles);
  const { width, height } = sizeOf(tiles);
  const origin: Point = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];

  // ---- heights
  const middle = published.features.reduce((sum, f) => sum + f.properties.labelPoint[1], 0) / published.features.length;
  const nearTiles = finer(tiles), nearSize = sizeOf(nearTiles);
  const far = await readLand(tiles, middle), near = await readLand(nearTiles, middle);

  // ---- borders
  const regionsText = await shape(`-simplify ${SIMPLIFY_PERCENT}% keep-shapes`, JSON.stringify(published));
  const regions = JSON.parse(regionsText) as RegionsFeatureCollection;
  const [outlineText, innerText] = await Promise.all([shape("-dissolve", regionsText), shape("-innerlines", regionsText)]);
  const outline = geometries<Polygon | MultiPolygon>(outlineText).flatMap(polygonsOf).flat();
  const inner = geometries<LineString | MultiLineString>(innerText).flatMap((g) => (g.type === "LineString" ? [g.coordinates] : g.coordinates) as Point[][]);
  const local = ([lng, lat]: Point): Point => {
    const [x, y] = toCommon(lng, lat);
    return [Math.round((x - origin[0]) / SCALE), Math.round((y - origin[1]) / SCALE)];
  };
  const flat = (ring: Point[]) => ring.flatMap(local);

  // ---- a quiet place for each name
  const placed = schools.filter((s): s is typeof s & { lat: number; lng: number } => s.lat !== null && s.lng !== null);
  const peak = Math.max(...placed.map((s) => s.students ?? 0));
  const views = VIEWS.map(({ zoom }) => ({ scale: 2 ** zoom, tilt: Math.SQRT1_2 }));
  const standing = placed.map(({ lng, lat, students }): Standing => {
    const [x, y] = toCommon(lng, lat);
    return { x, y, px: (pillarPixels(VIEWS[0].zoom, VIEWS[0].height) * Math.SQRT1_2 * (students ?? 0)) / peak };
  });
  const places = placeLabels(splitRegionIslands(published).main.features.map(({ properties, geometry }) => ({
    code: properties.code,
    rings: polygonsOf(geometry)[0].map((ring) => ring.map(([lng, lat]) => toCommon(lng, lat))),
    preferred: toCommon(...properties.labelPoint),
  })), standing, views);
  const lngLat = ([x, y]: Point): Point => [
    Math.round(((x / 512) * 360 - 180) * 1e5) / 1e5,
    Math.round(((Math.atan(Math.exp((y / 512) * 2 * Math.PI - Math.PI)) * 360) / Math.PI - 90) * 1e5) / 1e5,
  ];

  const world: WorldAssets = {
    origin, scale: SCALE, relief: box,
    outline: outline.map(flat),
    lines: inner.map(flat),
    tops: regions.features.map(({ properties, geometry }) => ({ code: properties.code, ...triangulate(polygonsOf(geometry).map((rings) => rings.map((ring) => ring.map(local)))) })),
    labels: Object.fromEntries(Object.entries(places).sort().map(([code, point]) => [code, lngLat(point)])),
  };
  const problems = checkWorld(world, published);
  if (problems.length) throw new Error(`[world] ${problems.join("\n")}`);

  // ---- pictures of the same area
  const pixel = ([lng, lat]: Point) => {
    const [x, y] = toCommon(lng, lat);
    return `${(((x - box.x0) / (box.x1 - box.x0)) * width).toFixed(1)},${(((box.y1 - y) / (box.y1 - box.y0)) * height).toFixed(1)}`;
  };
  const d = (rings: Point[][]) => rings.map((ring) => `M${ring.map(pixel).join("L")}`).join("");
  const fill = (rings: Point[][]) => `<path d="${d(rings)}" fill="#fff" fill-rule="evenodd"/>`;
  const stroke = (rings: Point[][], size: number, colour: string) => `<path d="${d(rings)}" fill="none" stroke="${colour}" stroke-width="${size}" stroke-linejoin="round"/>`;
  const grey = async (body: string, blur = 0, size = { width, height }) => {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#000"/>${body}</svg>`);
    const image = sharp(svg).greyscale();
    const { data, info } = await (blur ? image.blur(blur) : image).raw().toBuffer({ resolveWithObject: true });
    return (i: number) => data[i * info.channels];
  };
  const [line, wide, province, inside, nearInside] = await Promise.all([
    grey(stroke(outline, 4, "#fff") + stroke(inner, 2.4, "#999"), 2.4),
    grey(stroke(outline, 15, "#fff"), 15),
    grey(fill(outline), 20),
    grey(fill(outline)),
    grey(fill(outline), 0, nearSize),
  ]);
  /** Land is whatever stands above the sea, so the north beyond the province is not drawn as water. */
  const reliefOf = ({ slope, heights }: Awaited<ReturnType<typeof readLand>>, own: (i: number) => number) => {
    const out = Buffer.alloc(heights.length * 3);
    for (let i = 0; i < heights.length; i++) {
      const land = Math.max(own(i) / 255, Math.min(1, heights[i]));
      out[i * 3] = slope[i * 2];
      out[i * 3 + 1] = slope[i * 2 + 1];
      out[i * 3 + 2] = Math.round(land * (32 + 223 * Math.min(1, heights[i] / HIGHEST_M)));
    }
    return out;
  };
  const edges = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    edges[i * 3] = Math.min(255, line(i) * 1.5);
    edges[i * 3 + 1] = Math.min(255, wide(i) * 1.6);
    edges[i * 3 + 2] = province(i);
  }
  const picture = (data: Buffer, size = { width, height }) => sharp(data, { raw: { ...size, channels: 3 } });
  await mkdir(OUT, { recursive: true });
  await Promise.all([
    picture(reliefOf(far, inside)).webp({ quality: 88, smartSubsample: true }).toFile(path.join(OUT, "relief.webp")),
    // Half the size of a WebP that is as close to the original. A browser that cannot read it stays with the picture above.
    picture(reliefOf(near, nearInside), nearSize).avif({ quality: 60, chromaSubsampling: "4:4:4", effort: 6 }).toFile(path.join(OUT, "relief-fine.avif")),
    picture(edges).jpeg({ quality: 86, chromaSubsampling: "4:4:4" }).toFile(path.join(OUT, "edges.jpg")),
    writeFile(path.join(OUT, "world.json"), JSON.stringify(world)),
  ]);
  const count = (rings: number[][]) => rings.reduce((sum, ring) => sum + ring.length / 2, 0);
  console.log(`[world] ${dataVersion}: ${width}×${height} and ${nearSize.width}×${nearSize.height} px, highest ${Math.round(near.heights.reduce((a, b) => Math.max(a, b), 0))} m, ` +
    `border ${count(world.outline)} + ${count(world.lines)} points, tallest pillar ${peak}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
