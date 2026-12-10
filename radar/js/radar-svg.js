import { createSvgElement } from "./dom.js";
import {
  FALLBACK_MARKER_COLORS,
  FIRST_STAGE_START,
  INITIAL_VIEW_BOX,
  LOWER_STAGE_LABEL_INSET,
  LONG_LABEL_STAGE_CLEARANCE_DEGREES,
  OUTER_LABEL_RADIUS,
  OUTER_RING_RADIUS,
  RADAR_CORE_RADIUS,
  RADAR_SWEEP_DURATION_MS,
  RING_BOUNDS,
  RING_RADII,
  SECTOR_GRADIENTS,
  STAGE_MARKER_COLORS,
  SWEEP_ANCHOR_STAGE_ID,
} from "./radar-constants.js";
import { STATUSES } from "./roadmap.js";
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

export function createRadarSvg(data, showItemCard, hideItemCard) {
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
    "aria-label": `AI-native SDLC radar with ${data.stages.length} stage quadrants.`,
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
    const memoryIndex = data.stages.findIndex(
      (stage) => stage.id === "agent-memory",
    );
    const labelAngle =
      memoryIndex >= 0
        ? FIRST_STAGE_START + (memoryIndex + 1) * sectorAngle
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
      "AI SDLC",
    ),
  );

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
  const beamStart = polarPoint(RADAR_CORE_RADIUS, 0);
  const sweepTrail = createSvgElement("g", { class: "radar-sweep-trail" });
  sweepTrail.append(
    createSvgElement("path", {
      d: annularSectorPath(RADAR_CORE_RADIUS, OUTER_RING_RADIUS, -24, 0),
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
  content.append(sweepTrigger);

  for (const stage of data.stages) {
    const stageIndex = data.stages.findIndex((entry) => entry.id === stage.id);
    const stageStart = FIRST_STAGE_START + stageIndex * sectorAngle;
    const stageSpan = sectorAngle;
    const stageItems = data.items.filter((item) => item.stage === stage.id);
    const indexById = new Map(stageItems.map((item, index) => [item.id, index + 1]));
    const byStatus = new Map();

    for (const item of stageItems) {
      if (!byStatus.has(item.status)) byStatus.set(item.status, []);
      byStatus.get(item.status).push(item);
    }

    for (const [status, items] of byStatus) {
      const [innerRadius, outerRadius] = RING_BOUNDS[status];
      items.forEach((item, index) => {
        const baseAngle = stageStart + (stageSpan * (index + 1)) / (items.length + 1);
        const angle =
          items.length === 1 && item.name.length > 24
            ? baseAngle + LONG_LABEL_STAGE_CLEARANCE_DEGREES
            : baseAngle;
        const radius = (innerRadius + outerRadius) / 2;
        const point = polarPoint(radius, angle);
        const group = createSvgElement("g", {
          class: `radar-point ${item.status} is-scanning`,
          "data-stage-index": stageIndex,
          "data-status": item.status,
          transform: `translate(${point.x} ${point.y})`,
          role: "button",
          tabindex: 0,
          "aria-label": `Show details for ${item.name}, ${item.status}`,
        });
        const revealAngle = ((angle - sweepStartAngle) % 360 + 360) % 360;
        group.style.setProperty(
          "--reveal-delay",
          `${(revealAngle / 360) * RADAR_SWEEP_DURATION_MS}ms`,
        );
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
        setPointLabel(itemLabel, item.name, angle, 19);
        itemLabels.push({ element: itemLabel, text: item.name, angle });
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
        content.append(group);
      });
    }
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
      for (let maxLength = 19; maxLength >= 8; maxLength -= 1) {
        setPointLabel(itemLabel.element, itemLabel.text, itemLabel.angle, maxLength);
        const labelBounds = itemLabel.element.getBoundingClientRect();
        if (!headingBounds.some((bounds) => rectanglesOverlap(labelBounds, bounds))) break;
      }
    }
  }
  return { svg, layoutPointLabels };
}
