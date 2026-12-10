import { ROADMAP_SOURCES, resolveRoadmapSource } from "./roadmap.js";
import { createElement } from "./dom.js";
import { renderRoadmap } from "./radar-view.js";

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

let roadmapLoadSequence = 0;

async function loadRoadmap(source) {
  const loadSequence = ++roadmapLoadSequence;
  renderSourceUrl(null);
  try {
    const sourceConfig = ROADMAP_SOURCES[source];
    renderSourceUrl(sourceConfig.url);
    const response = await fetch(sourceConfig.path);
    if (!response.ok) throw new Error(`Could not load roadmap (${response.status}).`);
    const roadmap = await response.json();
    if (loadSequence !== roadmapLoadSequence) return;
    renderRoadmap(roadmap, diagram);
  } catch (error) {
    if (loadSequence !== roadmapLoadSequence) return;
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

function syncRoadmapSourceFromUrl() {
  const requestedSource = window.location.hash.slice(1).toLowerCase();
  const source = resolveRoadmapSource(requestedSource);
  const canonicalHash = `#${source}`;
  if (window.location.hash !== canonicalHash) {
    window.history.replaceState(null, "", canonicalHash);
  }
  dataSource.value = source;
  loadRoadmap(source);
}

dataSource.addEventListener("change", () => {
  const hash = `#${dataSource.value}`;
  if (window.location.hash !== hash) window.location.hash = dataSource.value;
});
window.addEventListener("hashchange", syncRoadmapSourceFromUrl);
syncRoadmapSourceFromUrl();

