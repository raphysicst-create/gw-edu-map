import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";

import { useMapQuery } from "@/lib/state/urlState";

const A = "51110"; // 춘천시
const B = "51130"; // 원주시

/**
 * useMapQuery() itself has no DOM to render. A tiny harness component
 * exercises setRegion's history-mode branching (fix round 1, review finding
 * #2) the same way every other hook-consuming test in this suite does
 * (RegionList.test.tsx, RegionPanel.test.tsx): via user.click + the nuqs
 * testing adapter's onUrlUpdate — not a bare renderHook() (not otherwise
 * used anywhere in this codebase, and driving setQuery from outside a real
 * event handler needs careful manual act()/timing that user.click already
 * handles for free).
 */
function Harness() {
  const { regionCode, setRegion } = useMapQuery();
  return (
    <div>
      <span data-testid="region-code">{regionCode ?? "none"}</span>
      <button type="button" onClick={() => setRegion(A)}>
        select-a
      </button>
      <button type="button" onClick={() => setRegion(B)}>
        select-b
      </button>
      <button type="button" onClick={() => setRegion(null)}>
        deselect
      </button>
    </div>
  );
}

function lastHistory(onUrlUpdate: ReturnType<typeof vi.fn>): unknown {
  return onUrlUpdate.mock.calls.at(-1)?.[0]?.options?.history;
}

describe("useMapQuery().setRegion history mode (fix round 1, review finding #2)", () => {
  it("null -> code pushes a new history entry", async () => {
    const user = userEvent.setup();
    const onUrlUpdate = vi.fn();
    render(<Harness />, { wrapper: withNuqsTestingAdapter({ onUrlUpdate, hasMemory: true }) });

    await user.click(screen.getByText("select-a"));

    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("region")).toBe(A);
    expect(lastHistory(onUrlUpdate)).toBe("push");
  });

  it("code -> a different code REPLACES the history entry (covers arrow-key cycling, a canvas click on another region, etc. — all funnel through this same setRegion call)", async () => {
    const user = userEvent.setup();
    const onUrlUpdate = vi.fn();
    render(<Harness />, {
      wrapper: withNuqsTestingAdapter({ searchParams: `?region=${A}`, onUrlUpdate, hasMemory: true }),
    });

    await user.click(screen.getByText("select-b"));

    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("region")).toBe(B);
    expect(lastHistory(onUrlUpdate)).toBe("replace");
  });

  it("code -> null pushes a new history entry (so Back restores the last selection)", async () => {
    const user = userEvent.setup();
    const onUrlUpdate = vi.fn();
    render(<Harness />, {
      wrapper: withNuqsTestingAdapter({ searchParams: `?region=${A}`, onUrlUpdate, hasMemory: true }),
    });

    await user.click(screen.getByText("deselect"));

    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("region")).toBeNull();
    expect(lastHistory(onUrlUpdate)).toBe("push");
  });

  it("a full cycle (null -> A -> B -> null) uses push, replace, push in order", async () => {
    const user = userEvent.setup();
    const onUrlUpdate = vi.fn();
    render(<Harness />, { wrapper: withNuqsTestingAdapter({ onUrlUpdate, hasMemory: true }) });

    await user.click(screen.getByText("select-a"));
    await user.click(screen.getByText("select-b"));
    await user.click(screen.getByText("deselect"));

    const histories = onUrlUpdate.mock.calls.map((call) => call[0].options.history);
    expect(histories).toEqual(["push", "replace", "push"]);
  });
});

function MetricHarness() {
  const query = useMapQuery();
  return <>
    <span data-testid="active-issue">{query.issueId}:{query.issueMetric}</span>
    <span data-testid="active-view">{query.view}</span>
    <span data-testid="issue-filters">{query.issueLevel}:{String(query.zeroEntrants)}:{query.compareRegion ?? "none"}</span>
    <button onClick={() => query.setView("schools")}>schools</button>
    <button onClick={() => query.setView("statistics")}>statistics</button>
    <button onClick={() => query.setView("issues")}>issues</button>
    <button onClick={() => query.setView("statistics", { preserveIssue: true })}>issue-statistics</button>
    <button onClick={() => query.setView("schools", { preserveIssue: true })}>issue-schools</button>
    <button onClick={() => query.setIndicator("teachers_total")}>teachers</button>
    <button onClick={() => query.setIssue("special-education", "special-students")}>special-students</button>
  </>;
}

describe("leaving education-issue analysis", () => {
  const issueParams = `?issue=special-education&issueMetric=special-classes&view=issues&indicator=schools_total&region=${A}&compareRegion=${B}&issueLevel=high&zeroEntrants=on`;

  it.each(["schools", "statistics"])("main navigation to %s clears the stale issue and its filters in one update", async (view) => {
    const user = userEvent.setup();
    const onUrlUpdate = vi.fn();
    render(<MetricHarness />, { wrapper: withNuqsTestingAdapter({ searchParams: issueParams, onUrlUpdate, hasMemory: true }) });

    await user.click(screen.getByText(view));

    expect(screen.getByTestId("active-view")).toHaveTextContent(view);
    expect(screen.getByTestId("active-issue")).toHaveTextContent(/^:$/);
    expect(screen.getByTestId("issue-filters")).toHaveTextContent("elem:false:none");
    expect(onUrlUpdate).toHaveBeenCalledTimes(1);
    const params = onUrlUpdate.mock.calls[0][0].searchParams;
    for (const key of ["issue", "issueMetric", "compareRegion", "issueLevel", "zeroEntrants"]) {
      expect(params.get(key)).toBeNull();
    }
    expect(params.get("indicator")).toBe("schools_total");
    expect(params.get("region")).toBe(A);

    // Opening the issue catalogue again must not resurrect the dismissed
    // selection or the unavailable-data notice that depended on it.
    await user.click(screen.getByText("issues"));
    expect(screen.getByTestId("active-issue")).toHaveTextContent(/^:$/);
  });

  it("selecting a normal indicator exits the issue screen and clears the issue atomically", async () => {
    const user = userEvent.setup();
    const onUrlUpdate = vi.fn();
    render(<MetricHarness />, { wrapper: withNuqsTestingAdapter({ searchParams: issueParams, onUrlUpdate, hasMemory: true }) });

    await user.click(screen.getByText("teachers"));

    expect(screen.getByTestId("active-view")).toHaveTextContent("statistics");
    expect(screen.getByTestId("active-issue")).toHaveTextContent(/^:$/);
    expect(screen.getByTestId("issue-filters")).toHaveTextContent("elem:false:none");
    expect(onUrlUpdate).toHaveBeenCalledTimes(1);
    const params = onUrlUpdate.mock.calls[0][0].searchParams;
    expect(params.get("indicator")).toBe("teachers_total");
    expect(params.get("view")).toBeNull(); // statistics is the default URL view
    expect(params.get("region")).toBe(A);
    for (const key of ["issue", "issueMetric", "compareRegion", "issueLevel", "zeroEntrants"]) {
      expect(params.get(key)).toBeNull();
    }
  });

  it("a metric selected during ordinary school search keeps that screen", async () => {
    const user = userEvent.setup();
    render(<MetricHarness />, { wrapper: withNuqsTestingAdapter({ searchParams: "?view=schools", hasMemory: true }) });
    await user.click(screen.getByText("teachers"));
    expect(screen.getByTestId("active-view")).toHaveTextContent("schools");
  });
});

describe("education-issue detail navigation", () => {
  it.each(["schools", "issues", "statistics"])("preserves a valid issue deep link in the %s view on initial load", (view) => {
    const onUrlUpdate = vi.fn();
    render(<MetricHarness />, { wrapper: withNuqsTestingAdapter({ searchParams: `?issue=special-education&issueMetric=special-classes&view=${view}`, onUrlUpdate, hasMemory: true }) });
    expect(screen.getByTestId("active-view")).toHaveTextContent(view);
    expect(screen.getByTestId("active-issue")).toHaveTextContent("special-education:special-classes");
    expect(onUrlUpdate).not.toHaveBeenCalled();
  });

  it.each(["statistics", "schools"])("keeps the analysis for an issue's own %s detail link", async (view) => {
    const user = userEvent.setup();
    render(<MetricHarness />, { wrapper: withNuqsTestingAdapter({ searchParams: "?issue=special-education&issueMetric=special-classes&view=issues", hasMemory: true }) });
    await user.click(screen.getByText(`issue-${view}`));
    expect(screen.getByTestId("active-view")).toHaveTextContent(view);
    expect(screen.getByTestId("active-issue")).toHaveTextContent("special-education:special-classes");
  });

  it("can select an issue again after leaving analysis", async () => {
    const user = userEvent.setup();
    render(<MetricHarness />, { wrapper: withNuqsTestingAdapter({ hasMemory: true }) });
    await user.click(screen.getByText("special-students"));
    await user.click(screen.getByText("statistics"));
    await user.click(screen.getByText("special-students"));
    expect(screen.getByTestId("active-view")).toHaveTextContent("issues");
    expect(screen.getByTestId("active-issue")).toHaveTextContent("special-education:special-students");
  });
});
