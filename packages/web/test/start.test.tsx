import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import HomePage from "../app/page";
import StartPage from "../app/start/page";

describe("Start and Home pages", () => {
  it("guides users into the local development workflow without retired examples", () => {
    const html = renderToStaticMarkup(createElement(StartPage));
    expect(html).toContain("A little setup.");
    expect(html).toContain("node scripts/setup.mjs");
    expect(html).toContain("anvilmark development landscape");
    expect(html).toContain("anvilmark bridge --port 4317");
    expect(html).toContain("anvilmark calibrate-repo");
    expect(html).toContain("anvilmark-project-mcp.mjs");
    expect(html).toContain("anvilmark development --help");
    expect(html).toContain('href="/workspace"');
    expect(html).not.toContain('href="/demo"');
    expect(html).not.toContain('href="/playground"');
    expect(html).not.toContain('href="/studio"');
    expect(html).not.toContain("Atlas Support Desk");
    expect(html).not.toContain("npx anvilmark");

    const homeHtml = renderToStaticMarkup(createElement(HomePage));
    expect(homeHtml).toContain("2-Option Repo-Calibrated Model Router");
    expect(homeHtml).toContain("Option 1 · Recommended");
    expect(homeHtml).toContain("Option 2 · Local GPU");
    expect(homeHtml).toContain('href="/start"');
  });
});
