import { ALL_FILTER, RADAR_SOURCES, resolveFilter, resolveRadarSource } from "./radar.js";
import { createElement } from "./dom.js";
import { renderRadar } from "./radar-view.js";

const diagram = document.querySelector("#diagram");
const dataSource = document.querySelector("#data-source");
const sourceUrl = document.querySelector("#source-url");

function renderSourceUrl(url) {
  if (!url) {
    sourceUrl.hidden = true;
    sourceUrl.removeAttribute("href");
    return;
  }
  sourceUrl.href = url;
  sourceUrl.hidden = false;
}

let radarLoadSequence = 0;
// The rendered radar, so a filter-only hash change does not reload or re-render.
let current = null;

// Hash format: #<source> or #<source>/<filter>, for example #ios-android-kmp/ios.
function parseHash(hash) {
  const [source = "", filter = ""] = hash.replace(/^#/, "").toLowerCase().split("/");
  return { source, filter };
}

function formatHash(source, filter) {
  return filter && filter !== ALL_FILTER ? `#${source}/${filter}` : `#${source}`;
}

function replaceHash(hash) {
  if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
}

async function loadRadar(source, requestedFilter) {
  const loadSequence = ++radarLoadSequence;
  renderSourceUrl(null);
  try {
    const sourceConfig = RADAR_SOURCES[source];
    renderSourceUrl(sourceConfig.url);
    const response = await fetch(sourceConfig.path);
    if (!response.ok) throw new Error(`Could not load radar (${response.status}).`);
    const radar = await response.json();
    if (loadSequence !== radarLoadSequence) return;
    const filter = resolveFilter(radar, requestedFilter);
    replaceHash(formatHash(source, filter));
    const view = renderRadar(radar, diagram, {
      filter,
      onFilterChange: (filterId) => {
        current.filter = filterId;
        replaceHash(formatHash(source, filterId));
      },
    });
    current = { source, radar, filter, view };
  } catch (error) {
    if (loadSequence !== radarLoadSequence) return;
    current = null;
    console.error(error);
    renderSourceUrl(null);
    diagram.replaceChildren(
      createElement(
        "p",
        "load-error",
        `The ${source} data source could not be loaded. Serve this folder over HTTP and verify its JSON file.`,
      ),
    );
  }
}

function syncRadarSourceFromUrl() {
  const requested = parseHash(window.location.hash);
  const source = resolveRadarSource(requested.source);
  dataSource.value = source;
  if (current?.source === source) {
    const filter = resolveFilter(current.radar, requested.filter);
    replaceHash(formatHash(source, filter));
    if (filter !== current.filter) {
      current.filter = filter;
      current.view.setFilter(filter);
    }
    return;
  }
  replaceHash(formatHash(source, requested.filter));
  current = null;
  loadRadar(source, requested.filter);
}

dataSource.addEventListener("change", () => {
  const hash = `#${dataSource.value}`;
  if (window.location.hash !== hash) window.location.hash = dataSource.value;
});
window.addEventListener("hashchange", syncRadarSourceFromUrl);
syncRadarSourceFromUrl();

