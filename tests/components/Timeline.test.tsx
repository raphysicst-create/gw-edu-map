import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, expect, it, vi } from "vitest";

import Timeline from "@/components/panels/Timeline";
import { useTurnover } from "@/components/panels/useTurnover";
import { DataProvider, useData } from "@/lib/data/DataProvider";
import { YearProvider } from "@/lib/history/YearProvider";
import { useMapQuery } from "@/lib/state/urlState";
import { HISTORY_URL, serveData } from "./serveData";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function Screen({ lights = false }: { lights?: boolean }) {
  const data = useData();
  const [held, setHeld] = useState(false);
  const { indicatorId, regionCode, setIndicator, setRegion } = useMapQuery();
  const counts = useTurnover(indicatorId, regionCode, lights);
  if (data.status !== "ready") return null;
  return <>
    <output data-testid="students">{data.bundle.indicators.students_total!.rows.find((row) => row.regionCode === "51000")!.value}</output>
    <button onClick={() => setIndicator("closed_schools")}>폐교</button>
    <button onClick={() => setRegion("51830")}>양양군</button>
    <button onClick={() => setHeld((now) => !now)}>저장 창</button>
    <Timeline bundle={data.bundle} counts={counts} held={held} />
  </>;
}
async function open(searchParams = "", replace: Parameters<typeof serveData>[0] = {}, lights = false) {
  const requests = serveData(replace);
  render(<DataProvider><YearProvider><Screen lights={lights} /></YearProvider></DataProvider>, { wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true }) });
  await screen.findByRole("group", { name: "조사 연도" });
  return requests;
}
const bar = () => screen.getByRole("group", { name: "조사 연도" });
const radio = (year: number) => within(bar()).getByRole("radio", { name: new RegExp(`^${year}`) });
const onScreen = (students: number) => waitFor(() => expect(screen.getByTestId("students")).toHaveTextContent(String(students)));

it("lists every survey and compares the one on screen with the first", async () => {
  await open();
  expect(within(bar()).getAllByRole("radio").map((input) => (input as HTMLInputElement).value)).toEqual(["2022", "2023", "2024", "2025", "2026"]);
  expect(radio(2026)).toBeChecked();
  expect(bar()).toHaveTextContent("강원 학생수");
  expect(bar()).toHaveTextContent("2022년보다 15,908명 적음");
});

it("changes the whole screen to the chosen survey", async () => {
  const user = userEvent.setup();
  await open();
  await user.click(radio(2023));
  expect(radio(2023)).toBeChecked();
  await onScreen(143844);
  expect(bar()).toHaveTextContent("2022년보다 3,257명 적음");
});

it("can be moved with the arrow keys, Home and End", async () => {
  const user = userEvent.setup();
  await open();
  act(() => radio(2026).focus());
  await user.keyboard("{ArrowLeft}");
  expect(radio(2025)).toHaveFocus();
  await onScreen(136246);
  await user.keyboard("{Home}");
  expect(radio(2022)).toHaveFocus();
  await onScreen(147101);
  expect(bar()).not.toHaveTextContent("보다");
  await user.keyboard("{End}");
  expect(radio(2026)).toHaveFocus();
  await onScreen(131193);
});

it("shows the selected 시군, and speaks of points when the value is a share", async () => {
  const user = userEvent.setup();
  await open("?indicator=small_school_share");
  expect(bar()).toHaveTextContent(/강원 소규모학교 비율.*2022년보다 [\d.]+%p 높음/);
  await user.click(screen.getByText("양양군"));
  expect(bar()).toHaveTextContent("양양군 소규모학교 비율");
});

async function openWithClock(searchParams?: string, replace?: Parameters<typeof serveData>[0]) {
  await open(searchParams, replace);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("plays from the first survey to the last and stops there", async () => {
  await openWithClock();
  fireEvent.click(within(bar()).getByRole("button", { name: "2022년부터 재생" }));
  await pass(100);
  const seen = [screen.getByTestId("students").textContent];
  for (let step = 0; step < 4; step++) { await pass(1500); seen.push(screen.getByTestId("students").textContent); }
  expect(seen).toEqual(["147101", "143844", "140093", "136246", "131193"]);
  expect(within(bar()).getByRole("button", { name: "2022년부터 재생" })).toBeEnabled();
  await pass(5000);
  expect(screen.getByTestId("students")).toHaveTextContent("131193");
});

it("goes on from a survey in the middle, and stops when asked", async () => {
  await openWithClock("?year=2023");
  await pass(50);
  fireEvent.click(within(bar()).getByRole("button", { name: "2023년부터 재생" }));
  await pass(1500);
  expect(screen.getByTestId("students")).toHaveTextContent("140093");
  fireEvent.click(within(bar()).getByRole("button", { name: "멈춤" }));
  await pass(5000);
  expect(screen.getByTestId("students")).toHaveTextContent("140093");
});

it("stops playing when a survey is picked by hand", async () => {
  await openWithClock();
  fireEvent.click(within(bar()).getByRole("button", { name: "2022년부터 재생" }));
  await pass(200);
  fireEvent.click(radio(2024));
  await pass(5000);
  expect(screen.getByTestId("students")).toHaveTextContent("140093");
});

it("stands still while the map is being saved, and does not start again by itself", async () => {
  await openWithClock();
  fireEvent.click(within(bar()).getByRole("button", { name: "2022년부터 재생" }));
  await pass(100);
  await pass(1500);
  fireEvent.click(screen.getByText("저장 창"));
  await pass(5000);
  expect(screen.getByTestId("students")).toHaveTextContent("143844");
  fireEvent.click(screen.getByText("저장 창"));
  await pass(5000);
  expect(screen.getByTestId("students")).toHaveTextContent("143844");
});

it("does not run ahead of data that is still loading", async () => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const { readFileSync } = await import("node:fs");
  await openWithClock("", { [HISTORY_URL]: async () => { await gate; return new Response(readFileSync(`public${HISTORY_URL}`)); } });
  fireEvent.click(within(bar()).getByRole("button", { name: "2022년부터 재생" }));
  await pass(10000);
  expect(radio(2022)).toBeChecked();
  expect(screen.getByTestId("students")).toHaveTextContent("131193");
  release();
  await pass(100);
  expect(screen.getByTestId("students")).toHaveTextContent("147101");
});

it("explains why some indicators have no other year, and stops playing there", async () => {
  await openWithClock("?year=2023");
  await pass(50);
  fireEvent.click(within(bar()).getByRole("button", { name: "2023년부터 재생" }));
  fireEvent.click(screen.getByText("폐교"));
  await pass(5000);
  expect(screen.getByText("해마다 조사한 값이 없는 지표입니다")).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "조사 연도" })).toBeNull();
  expect(screen.getByTestId("students")).toHaveTextContent("131193");
});

it("reports a failed download and tries again", async () => {
  const user = userEvent.setup();
  let broken = true;
  const { readFileSync } = await import("node:fs");
  await open("", { [HISTORY_URL]: async () => broken ? new Response("", { status: 503 }) : new Response(readFileSync(`public${HISTORY_URL}`)) });
  await user.click(radio(2024));
  await waitFor(() => expect(bar()).toHaveTextContent("연도별 자료를 불러오지 못했습니다."));
  expect(screen.getByTestId("students")).toHaveTextContent("131193");
  broken = false;
  await user.click(within(bar()).getByRole("button", { name: "다시 시도" }));
  await onScreen(140093);
});

it("asks for the yearly file as soon as the pointer comes near, not before", async () => {
  const requests = await open();
  expect(requests).not.toContain(HISTORY_URL);
  fireEvent.pointerEnter(bar());
  await waitFor(() => expect(requests).toContain(HISTORY_URL));
});

it("counts the lights that went out and came on, school by school", async () => {
  await open("?region=51830", {}, true);
  // 양양군 lost more students than the difference of the totals says, for some of its schools grew.
  await waitFor(() => expect(screen.getByTestId("light-turnover")).toHaveTextContent(/^꺼진 빛 \d[\d,]* · 켜진 빛 \d[\d,]*$/));
  const [gone, come] = screen.getByTestId("light-turnover").textContent!.match(/[\d,]+/g)!.map((text) => Number(text.replace(",", "")));
  const net = Number(/2022년보다 ([\d,]+)명 적음/.exec(bar().textContent!)![1].replace(",", ""));
  expect(gone - come).toBe(net);
  expect(come).toBeGreaterThan(0);
  fireEvent.click(radio(2022));
  await waitFor(() => expect(screen.queryByTestId("light-turnover")).toBeNull());
});
