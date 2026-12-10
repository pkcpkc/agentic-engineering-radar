import { INITIAL_VIEW_BOX, MIN_VIEW_BOX_SIZE } from "./radar-constants.js";

export function attachZoomControls(svg, onViewChange) {
  let viewBox = { ...INITIAL_VIEW_BOX };
  const activePointers = new Map();
  const tapCandidates = new Map();
  const animationWindow = svg.ownerDocument.defaultView;
  let zoomAnimationFrame;
  let lastTouchTap;
  let gesture;

  function constrainViewBox(x, y, size) {
    const boundedSize = Math.min(INITIAL_VIEW_BOX.size, Math.max(MIN_VIEW_BOX_SIZE, size));
    const maxX = INITIAL_VIEW_BOX.x + INITIAL_VIEW_BOX.size - boundedSize;
    const maxY = INITIAL_VIEW_BOX.y + INITIAL_VIEW_BOX.size - boundedSize;
    return {
      x: Math.max(INITIAL_VIEW_BOX.x, Math.min(x, maxX)),
      y: Math.max(INITIAL_VIEW_BOX.y, Math.min(y, maxY)),
      size: boundedSize,
    };
  }

  function setViewBox(x, y, size) {
    const nextViewBox = constrainViewBox(x, y, size);
    if (
      nextViewBox.x === viewBox.x &&
      nextViewBox.y === viewBox.y &&
      nextViewBox.size === viewBox.size
    ) {
      return;
    }
    viewBox = nextViewBox;
    svg.setAttribute(
      "viewBox",
      `${viewBox.x} ${viewBox.y} ${viewBox.size} ${viewBox.size}`,
    );
    onViewChange();
  }

  function getZoomedViewBox(clientX, clientY, factor, box = viewBox) {
    const point = toViewBoxPoint(clientX, clientY, box);
    const size = Math.min(
      INITIAL_VIEW_BOX.size,
      Math.max(MIN_VIEW_BOX_SIZE, box.size / factor),
    );
    const ratio = size / box.size;
    return constrainViewBox(
      point.x - (point.x - box.x) * ratio,
      point.y - (point.y - box.y) * ratio,
      size,
    );
  }

  function toViewBoxPoint(clientX, clientY, box = viewBox) {
    const bounds = svg.getBoundingClientRect();
    return {
      x: box.x + ((clientX - bounds.left) / bounds.width) * box.size,
      y: box.y + ((clientY - bounds.top) / bounds.height) * box.size,
    };
  }

  function zoomAt(clientX, clientY, factor) {
    const nextViewBox = getZoomedViewBox(clientX, clientY, factor);
    setViewBox(nextViewBox.x, nextViewBox.y, nextViewBox.size);
  }

  function cancelZoomAnimation() {
    if (zoomAnimationFrame === undefined) return;
    animationWindow.cancelAnimationFrame(zoomAnimationFrame);
    zoomAnimationFrame = undefined;
  }

  function toggleZoomAt(clientX, clientY) {
    cancelZoomAnimation();
    const start = { ...viewBox };
    const target =
      start.size < INITIAL_VIEW_BOX.size
        ? { ...INITIAL_VIEW_BOX }
        : getZoomedViewBox(
            clientX,
            clientY,
            INITIAL_VIEW_BOX.size / MIN_VIEW_BOX_SIZE,
            start,
          );
    if (
      !animationWindow?.requestAnimationFrame ||
      !animationWindow.cancelAnimationFrame ||
      animationWindow.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    ) {
      setViewBox(target.x, target.y, target.size);
      return;
    }

    const startTime = animationWindow.performance.now();
    const duration = 320;

    function animate(timestamp) {
      const progress = Math.min(1, (timestamp - startTime) / duration);
      const easedProgress = 1 - (1 - progress) ** 3;
      setViewBox(
        start.x + (target.x - start.x) * easedProgress,
        start.y + (target.y - start.y) * easedProgress,
        start.size + (target.size - start.size) * easedProgress,
      );
      if (progress < 1) {
        zoomAnimationFrame = animationWindow.requestAnimationFrame(animate);
      } else {
        zoomAnimationFrame = undefined;
      }
    }

    zoomAnimationFrame = animationWindow.requestAnimationFrame(animate);
  }

  function midpoint(first, second) {
    return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
  }

  function distance(first, second) {
    return Math.hypot(second.x - first.x, second.y - first.y);
  }

  function beginPan(pointer) {
    gesture = {
      type: "pan",
      startPointer: pointer,
      startViewBox: { ...viewBox },
    };
  }

  svg.addEventListener(
    "wheel",
    (event) => {
      cancelZoomAnimation();
      const sensitivity =
        0.001 + 0.0015 * Math.max(0, 1 - Math.abs(event.deltaY) / 100);
      const factor = Math.exp(-event.deltaY * sensitivity);
      const nextSize = Math.min(
        INITIAL_VIEW_BOX.size,
        Math.max(MIN_VIEW_BOX_SIZE, viewBox.size / factor),
      );
      if (nextSize === viewBox.size) return;
      event.preventDefault();
      zoomAt(event.clientX, event.clientY, factor);
    },
    { passive: false },
  );

  svg.addEventListener("dblclick", (event) => {
    event.preventDefault();
    toggleZoomAt(event.clientX, event.clientY);
  });

  svg.addEventListener("pointerdown", (event) => {
    cancelZoomAnimation();
    if (
      event.pointerType === "mouse" &&
      (event.button !== 0 || event.target.closest?.(".radar-point"))
    ) {
      return;
    }
    if (event.pointerType === "touch") event.preventDefault();
    const pointer = { x: event.clientX, y: event.clientY };
    activePointers.set(event.pointerId, pointer);
    if (event.pointerType === "touch") {
      tapCandidates.set(event.pointerId, pointer);
      svg.setPointerCapture(event.pointerId);
      if (activePointers.size > 1) {
        tapCandidates.clear();
        lastTouchTap = undefined;
      }
    } else {
      lastTouchTap = undefined;
    }

    if (activePointers.size === 1) {
      beginPan(pointer);
    } else if (activePointers.size === 2) {
      const [first, second] = activePointers.values();
      gesture = {
        type: "pinch",
        startDistance: distance(first, second),
        startMidpoint: midpoint(first, second),
        startViewBox: { ...viewBox },
      };
    }
  });

  svg.addEventListener("pointermove", (event) => {
    if (!activePointers.has(event.pointerId)) return;
    const pointer = { x: event.clientX, y: event.clientY };
    activePointers.set(event.pointerId, pointer);
    const tapStart = tapCandidates.get(event.pointerId);
    if (tapStart && distance(tapStart, pointer) > 10) {
      tapCandidates.delete(event.pointerId);
      lastTouchTap = undefined;
    }

    if (gesture?.type === "pan" && activePointers.size === 1) {
      const bounds = svg.getBoundingClientRect();
      const { startPointer, startViewBox } = gesture;
      const dx = ((pointer.x - startPointer.x) / bounds.width) * startViewBox.size;
      const dy = ((pointer.y - startPointer.y) / bounds.height) * startViewBox.size;
      setViewBox(startViewBox.x - dx, startViewBox.y - dy, startViewBox.size);
    } else if (gesture?.type === "pinch" && activePointers.size === 2) {
      const [first, second] = activePointers.values();
      const center = midpoint(first, second);
      const startViewBox = gesture.startViewBox;
      const centerInViewBox = toViewBoxPoint(
        gesture.startMidpoint.x,
        gesture.startMidpoint.y,
        startViewBox,
      );
      const bounds = svg.getBoundingClientRect();
      const size = Math.min(
        INITIAL_VIEW_BOX.size,
        Math.max(
          MIN_VIEW_BOX_SIZE,
          gesture.startViewBox.size * gesture.startDistance / distance(first, second),
        ),
      );
      setViewBox(
        centerInViewBox.x - ((center.x - bounds.left) / bounds.width) * size,
        centerInViewBox.y - ((center.y - bounds.top) / bounds.height) * size,
        size,
      );
    }
  });

  function endPointer(event) {
    const tapStart = tapCandidates.get(event.pointerId);
    const isTouchTap =
      event.type === "pointerup" &&
      event.pointerType === "touch" &&
      activePointers.size === 1 &&
      tapStart &&
      distance(tapStart, { x: event.clientX, y: event.clientY }) <= 10;
    tapCandidates.delete(event.pointerId);
    activePointers.delete(event.pointerId);
    if (activePointers.size === 1) {
      beginPan(activePointers.values().next().value);
    } else {
      gesture = undefined;
    }

    if (isTouchTap) {
      const tap = { x: event.clientX, y: event.clientY, time: Date.now() };
      if (
        lastTouchTap &&
        tap.time - lastTouchTap.time <= 350 &&
        distance(lastTouchTap, tap) <= 24
      ) {
        lastTouchTap = undefined;
        toggleZoomAt(tap.x, tap.y);
      } else {
        lastTouchTap = tap;
      }
    } else if (event.pointerType === "touch") {
      lastTouchTap = undefined;
    }
  }

  svg.addEventListener("pointerup", endPointer);
  svg.addEventListener("pointercancel", endPointer);
}
