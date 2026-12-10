import { createSvgElement } from "./dom.js";
import {
  FALLBACK_MARKER_COLORS,
  FIRST_STAGE_START,
  INITIAL_VIEW_BOX,
  LOWER_STAGE_LABEL_INSET,
  LONG_LABEL_STAGE_CLEARANCE_DEGREES,
  OUTER_LABEL_RADIUS,
  OUTER_RING_RADIUS,
  FILTER_ALL_RADIUS,
  FILTER_RING_RADIUS,
  FILTER_SEGMENT_GAP_DEGREES,
  LANE_POSITIONS,
  RADAR_CORE_RADIUS,
  RADAR_SWEEP_DURATION_MS,
  SINGLE_LANE_MAX_ITEMS,
  RING_BOUNDS,
  RING_RADII,
  SECTOR_GRADIENTS,
  STAGE_MARKER_COLORS,
  SWEEP_ANCHOR_STAGE_ID,
} from "./radar-constants.js";
import { ALL_FILTER, STATUSES, itemMatchesFilter, resolveFilter } from "./radar.js";
import { playSonarPing, preloadSonarPing } from "./radar-sound.js";

function polarPoint(radius, angleDegrees) {
  const angle = (angleDegrees * Math.PI) / 180;
  return {
    x: 500 + radius * Math.cos(angle),
    y: 500 + radius * Math.sin(angle),
  };
}

function wrapLabel(text, maxLength = 19) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && `${line} ${word}`.length > maxLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function setPointLabel(label, text, angle, maxLength) {
  const lines = wrapLabel(text, maxLength);
  const width = Math.max(...lines.map((line) => line.length * 6));
  const normalizedAngle = ((angle % 360) + 360) % 360;
  const flipLabel = normalizedAngle > 90 && normalizedAngle < 270;
  const labelOffset = (flipLabel ? -1 : 1) * (15 + width / 2);
  const rotation = flipLabel ? angle + 180 : angle;
  const firstLineOffset = -((lines.length - 1) / 2);

  label.setAttribute("transform", `rotate(${rotation}) translate(${labelOffset} 0)`);
  label.replaceChildren(
    ...lines.map((line, index) =>
      createSvgElement(
        "tspan",
        { x: 0, dy: index === 0 ? `${firstLineOffset}em` : "1em" },
        line,
      ),
    ),
  );
}

function rectanglesOverlap(first, second) {
  const padding = 3;
  return (
    first.left < second.right + padding &&
    first.right + padding > second.left &&
    first.top < second.bottom + padding &&
    first.bottom + padding > second.top
  );
}

function annularSectorPath(innerRadius, outerRadius, startAngle, endAngle) {
  const outerStart = polarPoint(outerRadius, startAngle);
  const outerEnd = polarPoint(outerRadius, endAngle);
  const innerEnd = polarPoint(innerRadius, endAngle);
  const innerStart = polarPoint(innerRadius, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ");
}

function arcPath(radius, startAngle, endAngle, sweep) {
  const start = polarPoint(radius, startAngle);
  const end = polarPoint(radius, endAngle);
  const largeArc = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${end.x} ${end.y}`;
}

function stageCenterAngle(index, sectorAngle) {
  return FIRST_STAGE_START + index * sectorAngle + sectorAngle / 2;
}

export function createRadarSvg(
  data,
  showItemCard,
  hideItemCard,
  { filter: initialFilter = ALL_FILTER, onFilterChange } = {},
) {
  const hasFilters = Array.isArray(data.filters) && data.filters.length > 0;
  const coreRadius = hasFilters ? FILTER_RING_RADIUS : RADAR_CORE_RADIUS;
  const sectorAngle = 360 / data.stages.length;
  const stageHeadings = data.stages.map((stage, index) => {
    const nameParts = stage.name.split(" & ");
    const lines =
      nameParts.length === 2 ? [`${nameParts[0]} &`, nameParts[1]] : [stage.name];
    return {
      stage,
      index,
      angle: stageCenterAngle(index, sectorAngle),
      lines,
    };
  });
  const svg = createSvgElement("svg", {
    class: "radar-svg is-scanning",
    viewBox: `${INITIAL_VIEW_BOX.x} ${INITIAL_VIEW_BOX.y} ${INITIAL_VIEW_BOX.size} ${INITIAL_VIEW_BOX.size}`,
    role: "img",
    "aria-label": `Agentic Engineering radar with ${data.stages.length} stage quadrants.`,
  });
  preloadSonarPing(svg.ownerDocument?.defaultView);
  const definitions = createSvgElement("defs");
  svg.append(definitions);
  const grid = createSvgElement("pattern", {
    id: "radar-grid",
    width: 100,
    height: 100,
    patternUnits: "userSpaceOnUse",
  });
  grid.append(
    createSvgElement("rect", { width: 100, height: 100, fill: "#102311" }),
    createSvgElement("path", {
      d: "M 100 0 L 0 0 0 100",
      fill: "none",
      stroke: "#31512b",
      "stroke-width": 1,
    }),
  );
  definitions.append(grid);
  const sweepTrailEdge = polarPoint(OUTER_RING_RADIUS, -24);
  const sweepGradient = createSvgElement("linearGradient", {
    id: "radar-sweep-gradient",
    x1: 500,
    y1: 500,
    x2: 500,
    y2: sweepTrailEdge.y,
    gradientUnits: "userSpaceOnUse",
  });
  sweepGradient.append(
    createSvgElement("stop", { offset: 0, "stop-color": "#b7ff8b", "stop-opacity": 0.52 }),
    createSvgElement("stop", { offset: 1, "stop-color": "#a7ff75", "stop-opacity": 0 }),
  );
  definitions.append(sweepGradient);

  const content = createSvgElement("g", { class: "radar-content" });
  content.append(
    createSvgElement("circle", {
      cx: 500,
      cy: 500,
      r: OUTER_RING_RADIUS,
      class: "radar-background",
      fill: "url(#radar-grid)",
    }),
  );
  const stageLabels = [];
  const itemLabels = [];
  const points = [];
  stageHeadings.forEach(({ stage, index, angle }) => {
    const start = FIRST_STAGE_START + index * sectorAngle;
    const gradientId = `radar-sector-gradient-${index}`;
    const [innerColor, outerColor] =
      SECTOR_GRADIENTS[index % SECTOR_GRADIENTS.length];
    const sectorGradient = createSvgElement("radialGradient", {
      id: gradientId,
      cx: 500,
      cy: 500,
      r: OUTER_RING_RADIUS,
      gradientUnits: "userSpaceOnUse",
    });
    sectorGradient.append(
      createSvgElement("stop", {
        offset: 0,
        "stop-color": innerColor,
      }),
      createSvgElement("stop", {
        offset: 1,
        "stop-color": outerColor,
      }),
    );
    definitions.append(sectorGradient);
    for (const status of STATUSES) {
      const [innerRadius, outerRadius] = RING_BOUNDS[status];
      content.append(
        createSvgElement("path", {
          d: annularSectorPath(innerRadius, outerRadius, start, start + sectorAngle),
          class: "radar-sector",
          fill: `url(#${gradientId})`,
          "data-stage-index": index,
          "data-status": status,
          "aria-hidden": "true",
        }),
      );
    }

    const lowerHalf = Math.sin((angle * Math.PI) / 180) > 0;
    const pathStart = angle + (lowerHalf ? sectorAngle / 2 : -sectorAngle / 2);
    const pathEnd = angle + (lowerHalf ? -sectorAngle / 2 : sectorAngle / 2);
    const pathId = `radar-stage-path-${index}`;
    definitions.append(
      createSvgElement("path", {
        id: pathId,
        d: arcPath(
          OUTER_LABEL_RADIUS - (lowerHalf ? LOWER_STAGE_LABEL_INSET : 0),
          pathStart,
          pathEnd,
          lowerHalf ? 0 : 1,
        ),
      }),
    );
    const label = createSvgElement("text", {
      class: "radar-stage-label",
      "data-stage-index": index,
      "text-anchor": "middle",
      "dominant-baseline": "central",
      "aria-label": stage.name,
    });
    label.append(
      createSvgElement(
        "textPath",
        { href: `#${pathId}`, startOffset: "50%" },
        stage.name,
      ),
    );
    content.append(label);
    stageLabels.push(label);
  });

  for (const radius of RING_RADII) {
    content.append(
      createSvgElement("circle", {
        cx: 500,
        cy: 500,
        r: radius,
        class: "radar-ring",
      }),
    );
  }

  data.stages.forEach((_, index) => {
    const point = polarPoint(OUTER_RING_RADIUS, FIRST_STAGE_START + index * sectorAngle);
    content.append(
      createSvgElement("line", {
        x1: 500,
        y1: 500,
        x2: point.x,
        y2: point.y,
        class: "radar-divider",
      }),
    );
  });

  for (const status of STATUSES) {
    const [innerRadius, outerRadius] = RING_BOUNDS[status];
    const contextIndex = data.stages.findIndex(
      (stage) => stage.id === "agent-context",
    );
    const labelAngle =
      contextIndex >= 0
        ? FIRST_STAGE_START + (contextIndex + 1) * sectorAngle
        : -27;
    const labelRadius = (innerRadius + outerRadius) / 2;
    const labelPoint = polarPoint(labelRadius, labelAngle);
    const label = createSvgElement("g", {
      class: "radar-zone-label",
      "data-status": status,
      transform: `translate(${labelPoint.x} ${labelPoint.y}) rotate(${labelAngle})`,
    });
    label.append(
      createSvgElement(
        "text",
        {
          x: 0,
          y: -6,
          class: "radar-zone-label-text",
          "text-anchor": "middle",
          "dominant-baseline": "middle",
        },
        status.toUpperCase(),
      ),
    );
    content.append(label);
  }

  if (!hasFilters) {
    content.append(
      createSvgElement("circle", {
        cx: 500,
        cy: 500,
        r: RADAR_CORE_RADIUS,
        class: "radar-core",
      }),
      createSvgElement(
        "text",
        {
          x: 500,
          y: 500,
          class: "radar-core-label",
          "text-anchor": "middle",
          "dominant-baseline": "middle",
        },
        "Agentic",
      ),
    );
  }

  const sweep = createSvgElement("g", {
    class: "radar-sweep is-scanning",
    "aria-hidden": "true",
  });
  const sweepAnchorIndex = data.stages.findIndex(
    (stage) => stage.id === SWEEP_ANCHOR_STAGE_ID,
  );
  const sweepStartAngle =
    sweepAnchorIndex < 0
      ? -45
      : FIRST_STAGE_START + (sweepAnchorIndex + 1) * sectorAngle;
  sweep.style.setProperty("--sweep-start-angle", `${sweepStartAngle}deg`);
  sweep.style.setProperty("--sweep-end-angle", `${sweepStartAngle + 360}deg`);
  const sweepEnd = polarPoint(OUTER_RING_RADIUS, 0);
  const beamStart = polarPoint(coreRadius, 0);
  const sweepTrail = createSvgElement("g", { class: "radar-sweep-trail" });
  sweepTrail.append(
    createSvgElement("path", {
      d: annularSectorPath(coreRadius, OUTER_RING_RADIUS, -24, 0),
      class: "radar-sweep-wedge",
      fill: "url(#radar-sweep-gradient)",
    }),
  );
  sweep.append(
    sweepTrail,
    createSvgElement("line", {
      x1: beamStart.x,
      y1: beamStart.y,
      x2: sweepEnd.x,
      y2: sweepEnd.y,
      class: "radar-sweep-beam",
    }),
  );
  content.append(sweep);

  const sweepTrigger = createSvgElement("g", {
    class: "radar-sweep-trigger",
    role: "button",
    tabindex: 0,
    "aria-label": "Run radar sweep",
  });
  sweepTrigger.append(
    createSvgElement("circle", {
      cx: 500,
      cy: 500,
      r: 55,
      class: "radar-sweep-hit-area",
    }),
  );
  let stopSonarPing;
  function startSweep() {
    stopSonarPing?.();
    stopSonarPing = playSonarPing(svg.ownerDocument?.defaultView);
    svg.classList.remove("is-scanning");
    sweep.classList.remove("is-scanning");
    points.forEach((point) => point.classList.remove("is-scanning", "is-revealed"));
    void sweep.getBoundingClientRect();
    svg.classList.add("is-scanning");
    sweep.classList.add("is-scanning");
    points.forEach((point) => point.classList.add("is-scanning"));
  }
  sweep.addEventListener("animationend", (event) => {
    if (event.animationName !== "radar-turn") return;
    stopSonarPing?.();
    stopSonarPing = undefined;
  });
  sweepTrigger.addEventListener("click", startSweep);
  sweepTrigger.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      startSweep();
    }
  });
  if (!hasFilters) content.append(sweepTrigger);

  const pointsById = new Map();
  for (const stage of data.stages) {
    const stageIndex = data.stages.findIndex((entry) => entry.id === stage.id);
    const stageItems = data.items.filter((item) => item.stage === stage.id);
    // Numbers count every item in the stage, so they stay the same under every filter.
    const indexById = new Map(stageItems.map((item, index) => [item.id, index + 1]));

    for (const item of stageItems) {
      const group = createSvgElement("g", {
        class: `radar-point ${item.status} is-scanning`,
        "data-stage-index": stageIndex,
        "data-status": item.status,
        "data-item-id": item.id,
        role: "button",
        tabindex: 0,
        "aria-label": `Show details for ${item.name}, ${item.status}`,
      });
      points.push(group);
      group.addEventListener("animationend", (event) => {
        if (event.animationName !== "radar-point-reveal") return;
        group.classList.add("is-revealed");
        group.classList.remove("is-scanning");
      });
      const itemLabel = createSvgElement("text", {
        class: "radar-point-label",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      });
      const labelEntry = { element: itemLabel, text: item.name, angle: 0, group };
      itemLabels.push(labelEntry);
      const hitArea = createSvgElement("circle", {
        r: 12,
        class: "radar-point-hit-area",
      });
      const marker = createSvgElement("circle", {
        r: 6,
        class: "radar-point-marker",
        fill: Object.hasOwn(STAGE_MARKER_COLORS, stage.id)
          ? STAGE_MARKER_COLORS[stage.id]
          : FALLBACK_MARKER_COLORS[stageIndex % FALLBACK_MARKER_COLORS.length],
      });
      group.append(
        hitArea,
        marker,
        createSvgElement(
          "text",
          {
            class: "radar-point-index",
            x: 0,
            y: 0,
            "text-anchor": "middle",
            "dominant-baseline": "central",
            stroke: "#102311",
            "stroke-width": "2.5px",
            "paint-order": "stroke",
          },
          String(indexById.get(item.id)),
        ),
        itemLabel,
      );
      group.addEventListener("pointerenter", () => showItemCard(item, group));
      group.addEventListener("pointerleave", hideItemCard);
      group.addEventListener("focus", () => {
        showItemCard(item, group);
        setActiveRing(item.status);
      });
      group.addEventListener("blur", () => {
        hideItemCard();
        setActiveRing(null);
      });
      pointsById.set(item.id, { item, group, labelEntry });
      content.append(group);
    }
  }

  function layoutPoints(filterId) {
    for (const stage of data.stages) {
      const stageIndex = data.stages.findIndex((entry) => entry.id === stage.id);
      const stageStart = FIRST_STAGE_START + stageIndex * sectorAngle;
      const byStatus = new Map();
      for (const item of data.items) {
        if (item.stage !== stage.id) continue;
        const { group } = pointsById.get(item.id);
        const visible = itemMatchesFilter(item, filterId);
        group.classList.toggle("is-filtered-out", !visible);
        group.setAttribute("tabindex", visible ? 0 : -1);
        if (visible) group.removeAttribute("aria-hidden");
        else group.setAttribute("aria-hidden", "true");
        if (!visible) continue;
        if (!byStatus.has(item.status)) byStatus.set(item.status, []);
        byStatus.get(item.status).push(item);
      }

      for (const [status, items] of byStatus) {
        const [innerRadius, outerRadius] = RING_BOUNDS[status];
        const useLanes = items.length > SINGLE_LANE_MAX_ITEMS;
        items.forEach((item, index) => {
          const baseAngle = stageStart + (sectorAngle * (index + 1)) / (items.length + 1);
          const angle =
            items.length === 1 && item.name.length > 24
              ? baseAngle + LONG_LABEL_STAGE_CLEARANCE_DEGREES
              : baseAngle;
          const lane = useLanes ? LANE_POSITIONS[index % LANE_POSITIONS.length] : 0.5;
          const radius = innerRadius + (outerRadius - innerRadius) * lane;
          const point = polarPoint(radius, angle);
          const { group, labelEntry } = pointsById.get(item.id);
          group.setAttribute("transform", `translate(${point.x} ${point.y})`);
          const revealAngle = ((angle - sweepStartAngle) % 360 + 360) % 360;
          group.style.setProperty(
            "--reveal-delay",
            `${(revealAngle / 360) * RADAR_SWEEP_DURATION_MS}ms`,
          );
          labelEntry.angle = angle;
          setPointLabel(labelEntry.element, item.name, angle, 19);
        });
      }
    }
  }

  let activeFilter = resolveFilter(data, initialFilter);
  layoutPoints(activeFilter);

  const filterOptions = [];
  if (hasFilters) content.append(createFilterControl());
  updateFilterControl();

  function createFilterControl() {
    const control = createSvgElement("g", {
      class: "radar-filter",
      role: "radiogroup",
      "aria-label": "Platform filter",
    });
    const segmentAngle = 360 / data.filters.length;
    const firstStart = -90 - segmentAngle / 2;
    const innerRadius = FILTER_ALL_RADIUS + 3;
    const options = [{ id: ALL_FILTER, name: "All" }, ...data.filters];
    options.forEach((option, index) => {
      const button = createSvgElement("g", {
        class: "radar-filter-option",
        role: "radio",
        "data-filter": option.id,
        "aria-label":
          option.id === ALL_FILTER ? "Show all items" : `Show ${option.name} items`,
      });
      let shape;
      let label;
      const labelAttributes = {
        class: "radar-filter-label",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      };
      if (option.id === ALL_FILTER) {
        shape = createSvgElement("circle", { cx: 500, cy: 500, r: FILTER_ALL_RADIUS });
        label = createSvgElement("text", { x: 500, y: 500, ...labelAttributes }, option.name);
      } else {
        const start = firstStart + (index - 1) * segmentAngle + FILTER_SEGMENT_GAP_DEGREES / 2;
        const end = start + segmentAngle - FILTER_SEGMENT_GAP_DEGREES;
        shape = createSvgElement("path", {
          d: annularSectorPath(innerRadius, FILTER_RING_RADIUS, start, end),
        });
        // Like the stage headings: the label follows the ring, and runs the other
        // way on the lower half so it is never upside down.
        const lowerHalf = Math.sin((((start + end) / 2) * Math.PI) / 180) > 0;
        const pathId = `radar-filter-path-${option.id}`;
        definitions.append(
          createSvgElement("path", {
            id: pathId,
            d: arcPath(
              (innerRadius + FILTER_RING_RADIUS) / 2,
              lowerHalf ? end : start,
              lowerHalf ? start : end,
              lowerHalf ? 0 : 1,
            ),
          }),
        );
        label = createSvgElement("text", labelAttributes);
        label.append(
          createSvgElement("textPath", { href: `#${pathId}`, startOffset: "50%" }, option.name),
        );
      }
      shape.setAttribute("class", "radar-filter-shape");
      button.append(shape, label);
      button.addEventListener("click", () => selectFilter(option.id));
      button.addEventListener("keydown", (event) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step) {
          event.preventDefault();
          const next = options[(index + step + options.length) % options.length];
          selectFilter(next.id);
          filterOptions.find((entry) => entry.id === next.id)?.button.focus();
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectFilter(option.id);
        }
      });
      filterOptions.push({ id: option.id, button });
      control.append(button);
    });
    return control;
  }

  function updateFilterControl() {
    svg.dataset.filter = activeFilter;
    for (const { id, button } of filterOptions) {
      const active = id === activeFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
      button.setAttribute("tabindex", active ? 0 : -1);
    }
  }

  // Clicking a filter, even the active one, re-runs the sweep that reveals the items.
  function selectFilter(filterId) {
    setFilter(filterId);
    onFilterChange?.(activeFilter);
  }

  function setFilter(filterId) {
    activeFilter = resolveFilter(data, filterId);
    layoutPoints(activeFilter);
    updateFilterControl();
    layoutPointLabels();
    startSweep();
  }

  const statusElements = content.querySelectorAll("[data-status]");
  function setActiveRing(status) {
    svg.classList.toggle("has-active-ring", status !== null);
    statusElements.forEach((element) => {
      element.classList.toggle(
        "is-dimmed",
        status !== null && element.getAttribute("data-status") !== status,
      );
    });
  }
  function getStatusAtPointer(event) {
    const transform = content.getScreenCTM();
    if (!transform) return null;
    const pointer = svg.createSVGPoint();
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const localPoint = pointer.matrixTransform(transform.inverse());
    const distance = Math.hypot(localPoint.x - 500, localPoint.y - 500);
    return (
      STATUSES.find((status) => {
        const [innerRadius, outerRadius] = RING_BOUNDS[status];
        return distance >= innerRadius && distance < outerRadius;
      }) ?? null
    );
  }
  svg.addEventListener("pointermove", (event) => {
    setActiveRing(getStatusAtPointer(event));
  });
  svg.addEventListener("pointerleave", () => setActiveRing(null));

  svg.append(content);
  function layoutPointLabels() {
    const headingBounds = stageLabels.map((label) => label.getBoundingClientRect());
    for (const itemLabel of itemLabels) {
      if (itemLabel.group.classList.contains("is-filtered-out")) continue;
      for (let maxLength = 19; maxLength >= 8; maxLength -= 1) {
        setPointLabel(itemLabel.element, itemLabel.text, itemLabel.angle, maxLength);
        const labelBounds = itemLabel.element.getBoundingClientRect();
        if (!headingBounds.some((bounds) => rectanglesOverlap(labelBounds, bounds))) break;
      }
    }
  }
  return { svg, layoutPointLabels, setFilter };
}
