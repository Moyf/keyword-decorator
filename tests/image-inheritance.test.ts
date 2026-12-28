import assert from "node:assert/strict";
import test from "node:test";
import { App, TFile } from "obsidian";
import { createTestDocument } from "./dom-fixture";
import { renderEditor } from "../src/settings/rule-editor";
import { getEffectiveRule } from "../src/settings/groups";
import { normalizeSettings } from "../src/settings/settings";

void test("group style reset preserves the rule image through reload, explicit marker reset inherits", () => {
  const { document } = createTestDocument();
  Object.assign(globalThis, { createEl: (tag: string) => document.createElement(tag) });
  const app = {
    metadataCache: { getFirstLinkpathDest: (path: string) => Object.assign(new TFile(), { path }) },
    vault: { getFiles: () => [], getResourcePath: (file: TFile) => "app://test/" + file.path },
  } as unknown as App;
  let config = normalizeSettings({ staticHighlighter: {
    groups: { g: { name: "Group", style: { prefixType: "image", prefixValue: "group.png", imageWidth: 30 } } },
    queries: { a: { query: "word", groupId: "g", prefixType: "image", prefixValue: "mine.png", imageWidth: 60 } },
  } }).staticHighlighter;
  let saved = "";
  let cleanup: (() => void) | undefined;
  const render = () => {
    cleanup?.();
    document.body.empty();
    cleanup = renderEditor(document.body, app, config.queries.a, {
      changed() { saved = JSON.stringify({ staticHighlighter: config }); }, refresh: render,
    }, { groups: config.groups });
  };
  const reload = () => { config = normalizeSettings(JSON.parse(saved)).staticHighlighter; render(); };
  const verify = (path: string) => {
    assert.equal(document.querySelector<HTMLInputElement>(".kd-image-input-row input")?.value, path);
    assert.equal(document.querySelector<HTMLImageElement>(".kd-live-preview img")?.src, "app://test/" + path);
  };
  render();
  assert.ok(document.body.firstElementChild?.classList.contains("kd-preview-area"));
  assert.equal(document.querySelector(".kd-editor-toolbar"), null);
  verify("mine.png");
  document.querySelector<HTMLButtonElement>(".kd-dimensions-heading .kd-inherit-reset")!.click();
  reload();
  verify("mine.png");
  document.querySelector<HTMLButtonElement>('button[title="Inherit group styles, keep custom images"]')!.click();
  verify("mine.png");
  reload();
  verify("mine.png");
  assert.equal(getEffectiveRule(config.queries.a, config.groups).imageWidth, 30);
  document.querySelector<HTMLButtonElement>(".kd-marker-source")!.previousElementSibling!.querySelector<HTMLButtonElement>(".kd-inherit-reset")!.click();
  reload();
  verify("group.png");
  assert.equal(config.queries.a.prefixValues?.image, "mine.png");
  config.groups!.g.style!.prefixValue = "replacement.png";
  render();
  verify("replacement.png");
  cleanup?.();
});
