// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatRoadmap, listDataFiles, parseGitHubRepo } from "../scripts/github-meta.mjs";
import { formatStars, renderRoadmap } from "../radar/js/radar-view.js";

describe("parseGitHubRepo", () => {
  it("extracts owner and repo from GitHub URLs", () => {
    expect(parseGitHubRepo("https://github.com/meta/idb")).toBe("meta/idb");
    expect(parseGitHubRepo("https://github.com/android/skills/tree/main/testing")).toBe(
      "android/skills",
    );
    expect(parseGitHubRepo("https://github.com/owner/tool.git")).toBe("owner/tool");
  });

  it("ignores non-repository URLs", () => {
    expect(parseGitHubRepo("https://maestro.dev/")).toBeNull();
    expect(parseGitHubRepo("https://github.com/meta")).toBeNull();
    expect(parseGitHubRepo("not a url")).toBeNull();
  });
});

describe("formatRoadmap", () => {
  it("reproduces every shipped data file byte for byte", () => {
    const files = listDataFiles();
    expect(files).toHaveLength(4);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(formatRoadmap(JSON.parse(source))).toBe(source);
    }
  });

  it("writes GitHub metadata on one line below the url", () => {
    const output = formatRoadmap({
      name: "test",
      stages: [{ id: "build", number: "01", name: "Build" }],
      items: [
        {
          id: "tool",
          name: "Tool",
          detail: "A tool.",
          stage: "build",
          status: "adopt",
          url: "https://github.com/owner/tool",
          github: { stars: 1200, license: "MIT", checked: "2026-12-08" },
        },
      ],
    });

    expect(output).toContain(
      '      "url": "https://github.com/owner/tool",\n' +
        '      "github": { "stars": 1200, "license": "MIT", "checked": "2026-12-08" }\n',
    );
  });
});

describe("hover card", () => {
  it("formats star counts compactly", () => {
    expect(formatStars(37)).toBe("37");
    expect(formatStars(1000)).toBe("1k");
    expect(formatStars(16612)).toBe("16.6k");
    expect(formatStars(108_400)).toBe("108k");
  });

  it("shows stars and license below the link", () => {
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { ready: Promise.resolve() },
    });
    const diagram = document.createElement("div");
    document.body.append(diagram);
    renderRoadmap(
      {
        name: "test",
        stages: [{ id: "build", number: "01", name: "Build" }],
        items: [
          {
            id: "tool",
            name: "Tool",
            detail: "A tool.",
            stage: "build",
            status: "adopt",
            url: "https://github.com/owner/tool",
            github: { stars: 16612, license: null, checked: "2026-12-08" },
          },
        ],
      },
      diagram,
    );

    diagram.querySelector(".radar-point").dispatchEvent(new Event("pointerenter"));
    const link = diagram.querySelector(".popover-link");
    const meta = diagram.querySelector(".popover-meta");

    expect(link.nextElementSibling).toBe(meta);
    expect(meta.textContent).toBe("★ 16.6k · No license");
    expect(meta.title).toBe("GitHub stars and license, checked 2026-12-08");
    diagram.remove();
  });
});
