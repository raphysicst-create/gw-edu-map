/** Fast preflight before parsing the five large school workbooks. */
import { readFile } from "node:fs/promises";
import { attachLibraryLocations, parseLibraries, parseWeeCenters, parseTogetherCareCenters } from "./supplement";
import { pointInPolygon } from "../lib/point-in-polygon";
const read = (name: string) => readFile(`data/raw/gangwon/national/${name}`, "utf8");
const libraries = attachLibraryLocations(parseLibraries(await read("libraries.html")), JSON.parse(await read("library-standard-data.json")), { name: "표준데이터", url: "https://www.data.go.kr/data/15013109/standard.do", referenceDate: "2026-05-18" });
const wee = parseWeeCenters(await read("wee-centers.html"));
const care = parseTogetherCareCenters(await Promise.all(Array.from({ length: 6 }, (_, i) => read(`care-gangwon${i === 0 ? "" : `-${i + 1}`}.html`))));
const manifest = JSON.parse(await readFile("public/data/manifest.json", "utf8"));
const regions = JSON.parse(await readFile(`public/data/${manifest.files["regions.geojson"].path}`, "utf8"));
for (const resource of [...libraries, ...wee]) {
  if (resource.lat == null && resource.lng == null) continue;
  const region = regions.features.find((f: { properties: { code: string } }) => f.properties.code === resource.regionCode);
  if (!region || !pointInPolygon([resource.lng!, resource.lat!], region.geometry)) throw new Error(`시설 경계 오류: ${resource.name}`);
}
console.log(JSON.stringify({ libraries: libraries.length, libraryCoordinates: libraries.filter(r => r.lat != null).length, wee: wee.length, weeCoordinates: wee.filter(r => r.lat != null).length, care: care.length }));
