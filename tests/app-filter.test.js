// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import kmpRadar from "../radar/data/ios-android-kmp.json";

const visibleIds = () =>
  [...document.querySelectorAll(".radar-point:not(.is-filtered-out)")].map((point) =>
    point.getAttribute("data-item-id"),
  );

describe("platform filter in the URL", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads, canonicalizes, and writes the filter in the hash without reloading", async () => {
    document.body.innerHTML = `
      <select id="data-source">
        <option value="human">human</option>
        <option value="ios-android-kmp">iOS, Android &amp; KMP</option>
      </select>
      <a id="source-url" class="source-url" hidden></a>
      <div id="diagram"></div>
    `;
    window.history.replaceState(null, "", "/#IOS-ANDROID-KMP/IOS");
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { ready: Promise.resolve() },
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(kmpRadar),
    });
    vi.stubGlobal(
      "Audio",
      vi.fn(function MockAudio() {
        return { load: vi.fn(), play: vi.fn(() => Promise.resolve()), pause: vi.fn() };
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await import("../radar/js/app.js");

    await vi.waitFor(() => {
      expect(document.querySelector(".radar-svg")).not.toBeNull();
    });
    expect(window.location.hash).toBe("#ios-android-kmp/ios");
    expect(visibleIds()).toContain("swiftlint");
    expect(visibleIds()).not.toContain("android-cli");

    document
      .querySelector('.radar-filter-option[data-filter="all"]')
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(window.location.hash).toBe("#ios-android-kmp");
    expect(visibleIds()).toHaveLength(kmpRadar.items.length);

    const svg = document.querySelector(".radar-svg");
    window.history.replaceState(null, "", "/#ios-android-kmp/kmp");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(document.querySelector(".radar-svg")).toBe(svg);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(visibleIds()).toContain("detekt");
    expect(visibleIds()).not.toContain("swiftlint");

    window.history.replaceState(null, "", "/#ios-android-kmp/web");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(window.location.hash).toBe("#ios-android-kmp");
    expect(visibleIds()).toHaveLength(kmpRadar.items.length);
  });
});
