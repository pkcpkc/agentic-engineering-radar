export const STATUSES = ["adopt", "trial", "assess", "hold"];

export const RADAR_SOURCES = {
  human: {
    path: "./data/human.json",
    url: "https://github.com/gethuman-sh/human",
  },
  "claude-playbook": {
    path: "./data/claude-playbook.json",
    url: "https://claude.com/de/resources/articles/the-ai-native-sdlc-playbook",
  },
  "ios-android-kmp": {
    path: "./data/ios-android-kmp.json",
    url: null,
  },
};

export function resolveRadarSource(requestedSource) {
  const source = requestedSource?.toLowerCase();
  return Object.hasOwn(RADAR_SOURCES, source) ? source : "ios-android-kmp";
}

function isGitHubRepoUrl(value) {
  return typeof value === "string" && /^https:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/.test(value);
}

function isValidGitHubMeta(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => ["stars", "license", "checked"].includes(key)) &&
    Number.isInteger(value.stars) &&
    value.stars >= 0 &&
    (value.license === null || (typeof value.license === "string" && value.license !== "")) &&
    typeof value.checked === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.checked)
  );
}

export const ALL_FILTER = "all";

function isValidPlatformList(value, filterIds) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    new Set(value).size === value.length &&
    value.every((platform) => filterIds.has(platform))
  );
}

// Items without platforms are platform-neutral and match every filter.
export function itemMatchesFilter(item, filterId) {
  return filterId === ALL_FILTER || !item.platforms || item.platforms.includes(filterId);
}

export function resolveFilter(data, requestedFilter) {
  const filter = requestedFilter?.toLowerCase();
  return data.filters?.some((entry) => entry.id === filter) ? filter : ALL_FILTER;
}

function isValidExternalUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function validateRadar(data) {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    !Array.isArray(data.stages) ||
    !Array.isArray(data.items)
  ) {
    throw new Error("Radar JSON must include stages and items arrays.");
  }

  const stageIds = new Set();
  for (const stage of data.stages) {
    if (
      !stage ||
      Object.keys(stage).some((key) => !["id", "number", "name"].includes(key)) ||
      typeof stage.id !== "string" ||
      !stage.id ||
      typeof stage.number !== "string" ||
      !stage.number ||
      typeof stage.name !== "string" ||
      !stage.name ||
      stageIds.has(stage.id)
    ) {
      throw new Error("Each stage must have a unique id and name.");
    }
    stageIds.add(stage.id);
  }

  const filterIds = new Set();
  if (data.filters !== undefined) {
    if (!Array.isArray(data.filters) || data.filters.length === 0) {
      throw new Error("Radar filters must be a non-empty array.");
    }
    for (const filter of data.filters) {
      if (
        !filter ||
        Object.keys(filter).some((key) => !["id", "name"].includes(key)) ||
        typeof filter.id !== "string" ||
        !/^[a-z0-9-]+$/.test(filter.id) ||
        filter.id === ALL_FILTER ||
        typeof filter.name !== "string" ||
        !filter.name ||
        filterIds.has(filter.id)
      ) {
        throw new Error("Each filter must have a unique id and name.");
      }
      filterIds.add(filter.id);
    }
  }

  const itemIds = new Set();
  for (const item of data.items) {
    if (
      !item ||
      Object.keys(item).some(
        (key) =>
          !["id", "name", "detail", "stage", "status", "platforms", "url", "github"].includes(key),
      ) ||
      (item.platforms !== undefined && !isValidPlatformList(item.platforms, filterIds)) ||
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.name !== "string" ||
      !item.name ||
      typeof item.detail !== "string" ||
      !item.detail ||
      typeof item.stage !== "string" ||
      !stageIds.has(item.stage) ||
      itemIds.has(item.id) ||
      !STATUSES.includes(item.status) ||
      (item.url !== undefined && !isValidExternalUrl(item.url)) ||
      (item.github !== undefined && (!isGitHubRepoUrl(item.url) || !isValidGitHubMeta(item.github)))
    ) {
      throw new Error(`Invalid radar item: ${item?.id || "(missing id)"}.`);
    }
    itemIds.add(item.id);
  }

  if (
    typeof data.name !== "string" ||
    !data.name ||
    Object.keys(data).some((key) => !["name", "stages", "filters", "items"].includes(key))
  ) {
    throw new Error("Radar JSON must include a name and only supported properties.");
  }

  return data;
}
