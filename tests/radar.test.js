import { describe, expect, it } from "vitest";
import Ajv from "ajv";
import claudeRadar from "../radar/data/claude-playbook.json";
import humanRadar from "../radar/data/human.json";
import kmpRadar from "../radar/data/ios-android-kmp.json";
import radarSchema from "../radar/data/radar.schema.json";
import {
  ALL_FILTER,
  RADAR_SOURCES,
  itemMatchesFilter,
  resolveFilter,
  resolveRadarSource,
  validateRadar,
} from "../radar/js/radar.js";

const validateRadarSchema = new Ajv().compile(radarSchema);

function validRadar() {
  return {
    name: "test",
    stages: [{ id: "build", number: "01", name: "Build" }],
    items: [
      {
        id: "tooling",
        name: "Tooling",
        detail: "A useful tool.",
        stage: "build",
        status: "adopt",
      },
    ],
  };
}

describe("validateRadar", () => {
  it("accepts a valid radar and returns it unchanged", () => {
    const radar = validRadar();

    expect(validateRadar(radar)).toBe(radar);
  });

  it("validates all shipped radar data", () => {
    for (const radar of [humanRadar, claudeRadar, kmpRadar]) {
      expect(() => validateRadar(radar)).not.toThrow();
      expect(
        validateRadarSchema(radar),
        JSON.stringify(validateRadarSchema.errors),
      ).toBe(true);
    }
    expect(kmpRadar.items).toContainEqual(
      expect.objectContaining({
        id: "matt-pocock-skills",
        name: "Matt Pocock Skills",
        status: "adopt",
      }),
    );
    expect(kmpRadar.items).toContainEqual(
      expect.objectContaining({
        id: "memory-md",
        name: "MEMORY.md",
        stage: "agent-context",
        status: "trial",
      }),
    );
    expect(kmpRadar.items).toContainEqual(
      expect.objectContaining({
        id: "firebase-performance",
        name: "Firebase Performance Monitoring",
        stage: "release-monitoring",
        status: "adopt",
        platforms: ["android", "ios"],
      }),
    );
  });

  it("requires stages and items arrays", () => {
    expect(() => validateRadar({ name: "invalid", stages: [], items: {} })).toThrow(
      "Radar JSON must include stages and items arrays.",
    );
    expect(() => validateRadar(null)).toThrow(
      "Radar JSON must include stages and items arrays.",
    );
  });

  it("rejects duplicate or incomplete stage definitions", () => {
    const radar = validRadar();
    radar.stages.push({ id: "build", number: "02", name: "Another build stage" });

    expect(() => validateRadar(radar)).toThrow(
      "Each stage must have a unique id and name.",
    );
    expect(() => validateRadar({ stages: [null], items: [] })).toThrow(
      "Each stage must have a unique id and name.",
    );
  });

  it("rejects radar data that violates the schema", () => {
    const radar = validRadar();
    radar.unexpected = true;

    expect(validateRadarSchema(radar)).toBe(false);
    expect(() => validateRadar(radar)).toThrow(
      "Radar JSON must include a name and only supported properties.",
    );
  });

  it("applies the same GitHub metadata rules in the schema and the validator", () => {
    const meta = { stars: 1200, license: null, checked: "2026-12-08" };
    const cases = [
      [{ url: "https://github.com/owner/tool", github: meta }, true],
      [{ github: meta }, false],
      [{ url: "https://example.com/tool", github: meta }, false],
      [{ url: "https://github.com/owner/tool", github: { ...meta, stars: 1.5 } }, false],
      [{ url: "https://github.com/owner/tool", github: { ...meta, checked: "08.12.2026" } }, false],
      [{ url: "https://github.com/owner/tool", github: { stars: 1, license: "MIT" } }, false],
    ];

    for (const [fields, valid] of cases) {
      const radar = validRadar();
      Object.assign(radar.items[0], fields);

      expect(validateRadarSchema(radar)).toBe(valid);
      if (valid) expect(validateRadar(radar)).toBe(radar);
      else expect(() => validateRadar(radar)).toThrow("Invalid radar item:");
    }
  });

  it("rejects schema items with missing required fields", () => {
    const radar = validRadar();
    delete radar.items[0].detail;

    expect(validateRadarSchema(radar)).toBe(false);
    expect(() => validateRadar(radar)).toThrow("Invalid radar item:");
  });

  it.each([
    ["unknown status", (item) => (item.status = "unknown")],
    ["missing stage", (item) => (item.stage = "unknown")],
    ["duplicate id", (item, radar) => radar.items.push({ ...item })],
    ["unsafe URL scheme", (item) => (item.url = "javascript:alert(1)")],
    ["GitHub metadata without a url", (item) => (item.github = { stars: 1, license: "MIT", checked: "2026-12-08" })],
    [
      "GitHub metadata on a non-GitHub url",
      (item) => {
        item.url = "https://example.com/tool";
        item.github = { stars: 1, license: "MIT", checked: "2026-12-08" };
      },
    ],
    [
      "negative GitHub stars",
      (item) => {
        item.url = "https://github.com/owner/tool";
        item.github = { stars: -1, license: "MIT", checked: "2026-12-08" };
      },
    ],
    [
      "unknown GitHub metadata field",
      (item) => {
        item.url = "https://github.com/owner/tool";
        item.github = { stars: 1, license: "MIT", checked: "2026-12-08", forks: 2 };
      },
    ],
    ["relative URL", (item) => (item.url = "/tooling")],
    ["empty item", (_item, radar) => (radar.items[0] = null)],
  ])("rejects items with %s", (_description, modifyItem) => {
    const radar = validRadar();
    modifyItem(radar.items[0], radar);

    expect(() => validateRadar(radar)).toThrow("Invalid radar item:");
  });

  it("allows absolute HTTP and HTTPS item links", () => {
    for (const url of ["https://example.com/tool", "http://example.com/tool"]) {
      const radar = validRadar();
      radar.items[0].url = url;

      expect(() => validateRadar(radar)).not.toThrow();
    }
  });
});

function filteredRadar() {
  const radar = validRadar();
  radar.filters = [
    { id: "android", name: "Android" },
    { id: "ios", name: "iOS" },
  ];
  radar.items[0].platforms = ["android"];
  return radar;
}

describe("platform filters", () => {
  it("accepts filters and item platforms in the schema and the validator", () => {
    const radar = filteredRadar();

    expect(validateRadarSchema(radar), JSON.stringify(validateRadarSchema.errors)).toBe(
      true,
    );
    expect(validateRadar(radar)).toBe(radar);
  });

  it.each([
    ["platforms without radar filters", (radar) => delete radar.filters],
    ["an unknown platform", (radar) => (radar.items[0].platforms = ["web"])],
    ["an empty platform list", (radar) => (radar.items[0].platforms = [])],
    ["a duplicate platform", (radar) => (radar.items[0].platforms = ["ios", "ios"])],
  ])("rejects items with %s", (_description, modify) => {
    const radar = filteredRadar();
    modify(radar);

    expect(() => validateRadar(radar)).toThrow("Invalid radar item:");
  });

  it.each([
    ["an empty filter list", (radar) => (radar.filters = [])],
    ["the reserved all id", (radar) => (radar.filters[0].id = ALL_FILTER)],
    ["a duplicate id", (radar) => radar.filters.push({ id: "ios", name: "iOS again" })],
    ["a missing name", (radar) => delete radar.filters[0].name],
  ])("rejects filters with %s", (_description, modify) => {
    const radar = filteredRadar();
    delete radar.items[0].platforms;
    modify(radar);

    expect(() => validateRadar(radar)).toThrow(/filter/);
  });

  it("shows platform-neutral items under every filter", () => {
    const neutral = { id: "agent" };
    const android = { id: "cli", platforms: ["android"] };

    expect(itemMatchesFilter(neutral, "ios")).toBe(true);
    expect(itemMatchesFilter(android, ALL_FILTER)).toBe(true);
    expect(itemMatchesFilter(android, "android")).toBe(true);
    expect(itemMatchesFilter(android, "ios")).toBe(false);
  });

  it("resolves filters case-insensitively and falls back to all", () => {
    expect(resolveFilter(kmpRadar, "IOS")).toBe("ios");
    expect(resolveFilter(kmpRadar, "web")).toBe(ALL_FILTER);
    expect(resolveFilter(kmpRadar, "")).toBe(ALL_FILTER);
    expect(resolveFilter(humanRadar, "ios")).toBe(ALL_FILTER);
  });

  it("tags every platform-specific KMP radar item", () => {
    const filterIds = kmpRadar.filters.map((filter) => filter.id);
    expect(filterIds).toEqual(["kmp", "android", "ios"]);
    for (const id of ["detekt", "swiftlint", "android-cli", "xcode-agent-access", "skie"]) {
      expect(kmpRadar.items.find((item) => item.id === id).platforms).toBeDefined();
    }
    for (const id of ["claude-code", "headroom", "gitleaks"]) {
      expect(kmpRadar.items.find((item) => item.id === id).platforms).toBeUndefined();
    }
  });
});

describe("resolveRadarSource", () => {
  it("resolves source names case-insensitively", () => {
    expect(resolveRadarSource("HUMAN")).toBe("human");
    expect(resolveRadarSource("Claude-Playbook")).toBe("claude-playbook");
    expect(resolveRadarSource("IOS-ANDROID-KMP")).toBe("ios-android-kmp");
  });

  it("falls back to the iOS, Android & KMP source for unknown hashes", () => {
    expect(resolveRadarSource("unknown")).toBe("ios-android-kmp");
    expect(resolveRadarSource("")).toBe("ios-android-kmp");
    expect(RADAR_SOURCES.demo).toBeUndefined();
    expect(RADAR_SOURCES["ios-android-kmp"].path).toBe(
      "./data/ios-android-kmp.json",
    );
  });
});
