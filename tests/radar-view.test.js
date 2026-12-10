// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import humanRadar from "../radar/data/human.json";
import kmpRadar from "../radar/data/ios-android-kmp.json";
import { createRadarSvg } from "../radar/js/radar-svg.js";
import {
  INITIAL_VIEW_BOX,
  LOWER_STAGE_LABEL_INSET,
  MIN_VIEW_BOX_SIZE,
  SECTOR_GRADIENTS,
  STAGE_MARKER_COLORS,
} from "../radar/js/radar-constants.js";
import { attachZoomControls } from "../radar/js/zoom-controls.js";

describe("createRadarSvg", () => {
  afterEach(() => {
    delete window.Audio;
  });

  it("plays ping.mp3 when the radar sweep restarts", () => {
    const audio = {
      paused: true,
      ended: false,
      loop: false,
      playbackRate: 1,
      currentTime: 0,
      preload: "none",
      load: vi.fn(),
      play: vi.fn(() => {
        audio.paused = false;
        return Promise.resolve();
      }),
      pause: vi.fn(() => {
        audio.paused = true;
      }),
    };
    window.Audio = vi.fn(function () {
      return audio;
    });

    const { svg } = createRadarSvg(humanRadar, vi.fn(), vi.fn());
    expect(audio.preload).toBe("auto");
    expect(audio.load).toHaveBeenCalledOnce();
    svg.querySelector(".radar-sweep-trigger").dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );

    expect(window.Audio).toHaveBeenCalledOnce();
    expect(window.Audio.mock.calls[0][0]).toMatch(/\/audio\/ping\.mp3$/);
    expect(audio.load).toHaveBeenCalledOnce();
    expect(audio.play).toHaveBeenCalledOnce();
    expect(audio.loop).toBe(false);
    expect(audio.playbackRate).toBe(1.11);

    const animationEnd = new Event("animationend");
    Object.defineProperty(animationEnd, "animationName", { value: "radar-turn" });
    svg.querySelector(".radar-sweep").dispatchEvent(animationEnd);

    expect(audio.pause).toHaveBeenCalledOnce();
    expect(audio.loop).toBe(false);
    expect(audio.currentTime).toBe(0);
  });

  it("uses most of the SVG view box for the radar circle", () => {
    const { svg } = createRadarSvg(humanRadar, vi.fn(), vi.fn());
    const viewBoxSize = Number(svg.getAttribute("viewBox").split(" ")[2]);
    const circleDiameter =
      Number(svg.querySelector(".radar-background").getAttribute("r")) * 2;

    expect(circleDiameter / viewBoxSize).toBeGreaterThanOrEqual(0.89);
  });

  it("renders a sector for every stage and status, plus every radar item", () => {
    const showItemCard = vi.fn();
    const hideItemCard = vi.fn();
    const { svg, layoutPointLabels } = createRadarSvg(
      humanRadar,
      showItemCard,
      hideItemCard,
    );
    expect(svg.classList.contains("is-scanning")).toBe(true);

    expect(svg.querySelectorAll(".radar-sector")).toHaveLength(
      humanRadar.stages.length * 4,
    );
    expect(svg.querySelectorAll(".radar-stage-label")).toHaveLength(
      humanRadar.stages.length,
    );
    expect(
      [...svg.querySelectorAll(".radar-stage-label")].every(
        (label) => label.getAttribute("dominant-baseline") === "central",
      ),
    ).toBe(true);
    const getStageLabelPathRadius = (index) =>
      Number(
        svg
          .querySelector(`#radar-stage-path-${index}`)
          .getAttribute("d")
          .match(/A ([\d.]+) \1 0/)?.[1],
      );
    expect(
      getStageLabelPathRadius(0) - getStageLabelPathRadius(4),
    ).toBe(LOWER_STAGE_LABEL_INSET);
    expect(svg.querySelectorAll(".radar-point")).toHaveLength(humanRadar.items.length);
    expect(svg.querySelectorAll(".radar-point-marker")).toHaveLength(
      humanRadar.items.length,
    );
    expect(svg.querySelectorAll(".radar-point-hit-area")).toHaveLength(
      humanRadar.items.length,
    );
    expect(svg.querySelectorAll(".radar-zone-label")).toHaveLength(4);
    expect(svg.querySelectorAll(".radar-zone-label rect")).toHaveLength(0);
    expect(svg.querySelector(".radar-zone-label-text").textContent).toBe("ADOPT");
    expect(
      svg.querySelector('.radar-zone-label[data-status="adopt"]').hasAttribute(
        "transform",
      ),
    ).toBe(true);
    expect(svg.querySelectorAll(".radar-point-index")).toHaveLength(
      humanRadar.items.length,
    );
    const firstPoint = svg.querySelector(".radar-point");
    expect(firstPoint.classList.contains("is-scanning")).toBe(true);
    expect(firstPoint.style.getPropertyValue("--reveal-delay")).not.toBe("");
    firstPoint.dispatchEvent(new Event("pointerenter"));
    firstPoint.dispatchEvent(new Event("pointerleave"));
    expect(showItemCard).toHaveBeenCalledOnce();
    expect(hideItemCard).toHaveBeenCalledOnce();
    expect(svg.querySelectorAll("radialGradient[id^='radar-sector-gradient-']")).toHaveLength(
      humanRadar.stages.length,
    );
    expect(
      svg.querySelector('.radar-sector[data-stage-index="0"]').getAttribute("fill"),
    ).toBe("url(#radar-sector-gradient-0)");
    expect(
      svg.querySelector("#radar-sector-gradient-0 stop:last-child").getAttribute("stop-color"),
    ).toBe(SECTOR_GRADIENTS[0][1]);
    const beam = svg.querySelector(".radar-sweep-beam");
    expect(beam.getAttribute("x1")).toBe("538");
    expect(beam.getAttribute("y1")).toBe("500");
    expect(beam.getAttribute("x2")).toBe("940");
    expect(beam.getAttribute("y2")).toBe("500");
    expect(svg.querySelector(".radar-sweep.is-scanning")).not.toBeNull();
    const sweep = svg.querySelector(".radar-sweep");
    const restartSweep = vi.spyOn(sweep, "getBoundingClientRect");
    svg.querySelector(".radar-sweep-trigger").dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    expect(restartSweep).toHaveBeenCalledOnce();
    expect(firstPoint.classList.contains("is-scanning")).toBe(true);
    expect(firstPoint.classList.contains("is-revealed")).toBe(false);
    expect(() => layoutPointLabels()).not.toThrow();
  });

  it("uses the configured section color for item markers", () => {
    const { svg } = createRadarSvg(kmpRadar, vi.fn(), vi.fn());

    const marker = svg.querySelector(
      '.radar-point[data-stage-index="0"] .radar-point-marker',
    );
    expect(marker.getAttribute("fill")).toBe(
      STAGE_MARKER_COLORS["token-efficiency"],
    );
    expect(marker.hasAttribute("stroke")).toBe(false);
    expect(marker.getAttribute("r")).toBe("6");
    expect(svg.querySelector(".radar-point-index").getAttribute("stroke")).toBe(
      "#102311",
    );
    expect(
      svg.querySelector(".radar-sweep").style.getPropertyValue("--sweep-start-angle"),
    ).toBe("-82deg");
    expect(
      svg.querySelector(".radar-point").style.getPropertyValue("--reveal-delay"),
    ).not.toBe("");
  });
});

describe("platform filter", () => {
  const visibleIds = (svg) =>
    [...svg.querySelectorAll(".radar-point:not(.is-filtered-out)")].map((point) =>
      point.getAttribute("data-item-id"),
    );
  const indexOf = (svg, id) =>
    svg.querySelector(`.radar-point[data-item-id="${id}"] .radar-point-index`).textContent;

  it("renders the filter ring only for radars with filters", () => {
    const { svg: kmpSvg } = createRadarSvg(kmpRadar, vi.fn(), vi.fn());
    const { svg: humanSvg } = createRadarSvg(humanRadar, vi.fn(), vi.fn());

    const options = [...kmpSvg.querySelectorAll(".radar-filter-option")];
    expect(options.map((option) => option.getAttribute("data-filter"))).toEqual([
      "all",
      "kmp",
      "android",
      "ios",
    ]);
    expect(kmpSvg.querySelector(".radar-filter").getAttribute("role")).toBe("radiogroup");
    expect(kmpSvg.querySelector(".radar-sweep-trigger")).toBeNull();
    expect(kmpSvg.querySelector(".radar-core")).toBeNull();
    expect(humanSvg.querySelector(".radar-filter")).toBeNull();
    expect(humanSvg.querySelector(".radar-sweep-trigger")).not.toBeNull();
  });

  it("shows matching and platform-neutral items, with stable numbers", () => {
    const onFilterChange = vi.fn();
    const { svg } = createRadarSvg(kmpRadar, vi.fn(), vi.fn(), { onFilterChange });
    expect(visibleIds(svg)).toHaveLength(kmpRadar.items.length);
    const swiftLintNumber = indexOf(svg, "swiftlint");

    svg.querySelector('.radar-filter-option[data-filter="ios"]').dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );

    const expected = kmpRadar.items
      .filter((item) => !item.platforms || item.platforms.includes("ios"))
      .map((item) => item.id);
    expect(visibleIds(svg).sort()).toEqual(expected.sort());
    expect(visibleIds(svg)).toContain("claude-code");
    expect(visibleIds(svg)).not.toContain("android-cli");
    expect(indexOf(svg, "swiftlint")).toBe(swiftLintNumber);
    expect(onFilterChange).toHaveBeenCalledWith("ios");
    expect(svg.dataset.filter).toBe("ios");
    const hidden = svg.querySelector('.radar-point[data-item-id="android-cli"]');
    expect(hidden.getAttribute("tabindex")).toBe("-1");
    expect(hidden.getAttribute("aria-hidden")).toBe("true");
    expect(
      svg.querySelector('.radar-filter-option[data-filter="ios"]').getAttribute("aria-checked"),
    ).toBe("true");
    expect(svg.querySelector(".radar-point").classList.contains("is-scanning")).toBe(true);
  });

  it("starts with the requested filter and moves with arrow keys", () => {
    const onFilterChange = vi.fn();
    const { svg, setFilter } = createRadarSvg(kmpRadar, vi.fn(), vi.fn(), {
      filter: "kmp",
      onFilterChange,
    });
    expect(visibleIds(svg)).not.toContain("swiftlint");
    expect(visibleIds(svg)).toContain("detekt");

    svg.querySelector('.radar-filter-option[data-filter="kmp"]').dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(onFilterChange).toHaveBeenLastCalledWith("android");
    expect(visibleIds(svg)).toContain("android-cli");

    setFilter("unknown");
    expect(svg.dataset.filter).toBe("all");
    expect(visibleIds(svg)).toHaveLength(kmpRadar.items.length);
    expect(onFilterChange).toHaveBeenCalledTimes(1);
  });
});

describe("attachZoomControls", () => {
  function createSvg(onViewChange = vi.fn()) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 100,
      height: 100,
      right: 100,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    svg.setPointerCapture = vi.fn();
    const pendingFrames = new Map();
    const animationWindow = svg.ownerDocument.defaultView;
    let nextFrameId = 0;
    animationWindow.requestAnimationFrame = vi.fn((callback) => {
      const frameId = ++nextFrameId;
      pendingFrames.set(frameId, callback);
      return frameId;
    });
    animationWindow.cancelAnimationFrame = vi.fn((frameId) =>
      pendingFrames.delete(frameId),
    );
    attachZoomControls(svg, onViewChange);
    return {
      svg,
      runFrame(timestamp) {
        const [frameId, callback] = pendingFrames.entries().next().value ?? [];
        if (!callback) throw new Error("No animation frame is pending");
        pendingFrames.delete(frameId);
        callback(timestamp);
      },
    };
  }

  it("zooms the view box in response to the mouse wheel", () => {
    const onViewChange = vi.fn();
    const { svg } = createSvg(onViewChange);

    svg.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: -100,
        clientX: 50,
        clientY: 50,
        cancelable: true,
      }),
    );

    expect(Number(svg.getAttribute("viewBox").split(" ")[2])).toBeCloseTo(
      INITIAL_VIEW_BOX.size / Math.exp(0.1),
    );
    expect(onViewChange).toHaveBeenCalledOnce();
  });

  it("responds more quickly to small trackpad wheel deltas", () => {
    const { svg } = createSvg();

    svg.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: -10,
        clientX: 50,
        clientY: 50,
        cancelable: true,
      }),
    );

    expect(Number(svg.getAttribute("viewBox").split(" ")[2])).toBeCloseTo(
      INITIAL_VIEW_BOX.size / Math.exp(0.0235),
    );
  });

  it("zooms to the maximum around the pointer on double click, then returns to full view", () => {
    const { svg, runFrame } = createSvg();
    const event = new MouseEvent("dblclick", {
      bubbles: true,
      cancelable: true,
      clientX: 25,
      clientY: 40,
    });

    const animationStart = svg.ownerDocument.defaultView.performance.now();
    svg.dispatchEvent(event);
    expect(svg.hasAttribute("viewBox")).toBe(false);
    runFrame(animationStart + 160);
    const midpointSize = Number(svg.getAttribute("viewBox").split(" ")[2]);
    expect(midpointSize).toBeGreaterThan(MIN_VIEW_BOX_SIZE);
    expect(midpointSize).toBeLessThan(INITIAL_VIEW_BOX.size);
    runFrame(animationStart + 400);

    const [x, y, size] = svg
      .getAttribute("viewBox")
      .split(" ")
      .map(Number);
    expect(size).toBe(MIN_VIEW_BOX_SIZE);
    expect(x).toBeCloseTo(
      INITIAL_VIEW_BOX.x + INITIAL_VIEW_BOX.size * 0.25 -
        (MIN_VIEW_BOX_SIZE * 0.25),
    );
    expect(y).toBeCloseTo(
      INITIAL_VIEW_BOX.y + INITIAL_VIEW_BOX.size * 0.4 -
        (MIN_VIEW_BOX_SIZE * 0.4),
    );
    expect(event.defaultPrevented).toBe(true);

    const zoomOutEvent = new MouseEvent("dblclick", {
      bubbles: true,
      cancelable: true,
      clientX: 25,
      clientY: 40,
    });
    const zoomOutStart = svg.ownerDocument.defaultView.performance.now();
    svg.dispatchEvent(zoomOutEvent);
    runFrame(zoomOutStart + 400);

    expect(svg.getAttribute("viewBox")).toBe(
      `${INITIAL_VIEW_BOX.x} ${INITIAL_VIEW_BOX.y} ${INITIAL_VIEW_BOX.size} ${INITIAL_VIEW_BOX.size}`,
    );
  });

  it("toggles between maximum zoom and full view on double taps", () => {
    const { svg, runFrame } = createSvg();
    const tap = (pointerId) => {
      const pointerDown = new Event("pointerdown", { cancelable: true });
      Object.assign(pointerDown, {
        pointerId,
        pointerType: "touch",
        clientX: 25,
        clientY: 40,
      });
      svg.dispatchEvent(pointerDown);

      const pointerUp = new Event("pointerup", { cancelable: true });
      Object.assign(pointerUp, {
        pointerId,
        pointerType: "touch",
        clientX: 25,
        clientY: 40,
      });
      svg.dispatchEvent(pointerUp);
    };

    tap(1);
    expect(svg.hasAttribute("viewBox")).toBe(false);
    const animationStart = svg.ownerDocument.defaultView.performance.now();
    tap(2);
    runFrame(animationStart + 400);

    expect(Number(svg.getAttribute("viewBox").split(" ")[2])).toBe(MIN_VIEW_BOX_SIZE);

    tap(3);
    tap(4);
    const zoomOutStart = svg.ownerDocument.defaultView.performance.now();
    runFrame(zoomOutStart + 400);

    expect(svg.getAttribute("viewBox")).toBe(
      `${INITIAL_VIEW_BOX.x} ${INITIAL_VIEW_BOX.y} ${INITIAL_VIEW_BOX.size} ${INITIAL_VIEW_BOX.size}`,
    );
  });
});
