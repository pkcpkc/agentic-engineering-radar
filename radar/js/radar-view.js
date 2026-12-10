import { createElement } from "./dom.js";
import { validateRadar } from "./radar.js";
import { createRadarSvg } from "./radar-svg.js";
import { attachZoomControls } from "./zoom-controls.js";

export function formatStars(stars) {
  if (stars < 1000) return String(stars);
  const thousands = stars / 1000;
  return `${thousands < 100 ? thousands.toFixed(1).replace(/\.0$/, "") : Math.round(thousands)}k`;
}

function createRepoMeta(github) {
  const parts = [`★ ${formatStars(github.stars)}`, github.license ?? "No license"];
  const meta = createElement("p", "popover-meta", parts.join(" · "));
  meta.title = `GitHub stars and license, checked ${github.checked}`;
  return meta;
}

function createHoverCard(item) {
  const card = createElement("aside", "radar-item-popover");
  card.setAttribute("aria-live", "polite");
  const title = createElement("h3", "popover-title", item.name);
  const status = createElement(
    "span",
    "item-status",
    item.status[0].toUpperCase() + item.status.slice(1),
  );
  const detail = createElement("p", "popover-detail", item.detail);
  card.append(title, status, detail);
  if (item.url) {
    const link = createElement("a", "popover-link", item.url);
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    card.append(link);
    if (item.github) card.append(createRepoMeta(item.github));
  }
  return card;
}

export function renderRadar(data, diagram, { filter, onFilterChange } = {}) {
  validateRadar(data);

  const radar = createElement("section", "radar");
  const chartWrap = createElement("div", "radar-chart-wrap");
  const itemPopover = createElement("aside", "radar-item-popover");
  itemPopover.setAttribute("aria-live", "polite");
  itemPopover.hidden = true;
  let activePoint = null;
  let hideItemCardTimeout;

  itemPopover.addEventListener("pointerenter", () => clearTimeout(hideItemCardTimeout));
  itemPopover.addEventListener("pointerleave", hideItemCard);
  itemPopover.addEventListener("focusin", () => clearTimeout(hideItemCardTimeout));
  itemPopover.addEventListener("focusout", hideItemCard);

  function showItemCard(item, point) {
    clearTimeout(hideItemCardTimeout);
    activePoint = point;
    const newCard = createHoverCard(item);
    itemPopover.replaceChildren(...newCard.childNodes);
    itemPopover.setAttribute("aria-label", item.name);
    itemPopover.hidden = false;
    const wrapperBounds = chartWrap.getBoundingClientRect();
    const pointBounds = point.querySelector("circle").getBoundingClientRect();
    const cardBounds = itemPopover.getBoundingClientRect();
    const leftOfPoint = pointBounds.left - wrapperBounds.left + pointBounds.width + 10;
    const left =
      leftOfPoint + cardBounds.width <= wrapperBounds.width - 8
        ? leftOfPoint
        : pointBounds.left - wrapperBounds.left - cardBounds.width - 10;
    const top = pointBounds.top - wrapperBounds.top + pointBounds.height / 2 - cardBounds.height / 2;
    itemPopover.style.left = `${Math.max(8, Math.min(left, wrapperBounds.width - cardBounds.width - 8))}px`;
    itemPopover.style.top = `${Math.max(8, Math.min(top, wrapperBounds.height - cardBounds.height - 8))}px`;
  }

  function hideItemCard() {
    clearTimeout(hideItemCardTimeout);
    hideItemCardTimeout = setTimeout(() => {
      const currentPopover = chartWrap.querySelector(".radar-item-popover");
      if (
        !currentPopover?.matches(":hover") &&
        !currentPopover?.contains(document.activeElement) &&
        !activePoint?.matches(":hover")
      ) {
        currentPopover.hidden = true;
        activePoint = null;
      }
    }, 140);
  }

  function hidePopoverForViewChange() {
    clearTimeout(hideItemCardTimeout);
    activePoint = null;
    itemPopover.hidden = true;
  }

  const { svg, layoutPointLabels, setFilter } = createRadarSvg(data, showItemCard, hideItemCard, {
    filter,
    onFilterChange: (filterId) => {
      hidePopoverForViewChange();
      onFilterChange?.(filterId);
    },
  });
  chartWrap.append(svg, itemPopover);
  attachZoomControls(svg, hidePopoverForViewChange);
  radar.append(chartWrap);
  diagram.replaceChildren(radar);
  document.fonts.ready.then(layoutPointLabels);
  return {
    setFilter(filterId) {
      hidePopoverForViewChange();
      setFilter(filterId);
    },
  };
}
