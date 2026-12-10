// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import humanRadar from "../radar/data/human.json";

describe("app startup", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the hash-selected radar and renders the chart", async () => {
    document.body.innerHTML = `
      <select id="data-source">
        <option value="ios-android-kmp">iOS, Android &amp; KMP</option>
        <option value="human">human</option>
        <option value="claude-playbook">Claude playbook</option>
      </select>
      <a id="source-url" class="source-url" hidden></a>
      <div id="diagram"></div>
    `;
    window.history.replaceState(null, "", "/#human");
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { ready: Promise.resolve() },
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(humanRadar),
    });
    const audio = { load: vi.fn() };
    vi.stubGlobal(
      "Audio",
      vi.fn(function MockAudio() {
        return audio;
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await import("../radar/js/app.js");

    await vi.waitFor(() => {
      expect(document.querySelector(".radar-svg")).not.toBeNull();
    });
    expect(fetchMock).toHaveBeenCalledWith("./data/human.json");
    expect(document.querySelector("#data-source").value).toBe("human");
    expect(document.querySelectorAll(".radar-point")).toHaveLength(
      humanRadar.items.length,
    );
    expect(audio.preload).toBe("auto");
    expect(audio.load).toHaveBeenCalledOnce();
    const sourceLink = document.querySelector(".source-url");
    expect(sourceLink.href).toBe("https://github.com/gethuman-sh/human");
    expect(sourceLink.hidden).toBe(false);
    expect(sourceLink.textContent).toBe("");
  });
});
