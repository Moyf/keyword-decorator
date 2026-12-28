import assert from "node:assert/strict";
import test from "node:test";
import { createTestDocument } from "./dom-fixture";
import { type App, Setting, SettingGroup } from "obsidian";
import type DynamicHighlightsPlugin from "../src/main";
import { SettingTab } from "../src/settings/ui";
import { normalizeSettings } from "../src/settings/settings";

void test("native pages keep distinct identities across duplicate labels, rename and deletion", () => {
  const settings = normalizeSettings({ staticHighlighter: {
    queries: { a: { query: "first", name: "Same" }, b: { query: "second", name: "Same" } },
    queryOrder: ["b", "a"], groups: { a: { name: "Same" } },
  } });
  const tab = new SettingTab({} as App, { settings } as DynamicHighlightsPlugin);
  const pages = () => tab.getSettingDefinitions().flatMap(item =>
    "type" in item && item.type === "group" ? item.items?.flatMap(child =>
      "type" in child && child.type === "page" && "id" in child ? [{ id: child.id, name: child.name }] : []) ?? [] : []);
  assert.deepEqual(pages().map(item => item.id), ["rule:b", "rule:a", "group:a"]);
  const config = settings.staticHighlighter;
  config.queries.b.name = "Changed";
  delete config.queries.a;
  config.queries.c = { query: "third", regex: false, name: "Same" };
  config.queryOrder = ["c", "b"];
  assert.deepEqual(pages().map(item => [item.id, item.name]), [
    ["rule:c", "Same"], ["rule:b", "Changed"], ["group:a", "Same"],
  ]);
});

void test("reusing a native setting row keeps one searchable list after returning from a page", () => {
  const { document, window } = createTestDocument();
  const settings = normalizeSettings({ staticHighlighter: {
    groups: { g: { name: "明日方舟", collapsed: true } },
    queries: {
      other: { name: "Other", query: "unrelated" },
      a: { name: "First", query: "alpha", groupId: "g" },
      b: { name: "Second", query: "beta", groupId: "g" },
    },
  } });
  const tab = new SettingTab({} as App, { settings, registerSettingsDocument: () => () => {} } as unknown as DynamicHighlightsPlugin);
  tab.containerEl = document.body.createDiv();
  const group = new SettingGroup(tab.containerEl), row = new Setting(group.listEl);
  const home = tab.getSettingDefinitions().find(item => "cls" in item && item.cls === "kd-home-group");
  const field = home && "items" in home && home.items?.[0];
  assert.ok(field && "render" in field && field.render);
  const render = field.render;
  const ids = () => Array.from(row.settingEl.querySelectorAll<HTMLElement>(".kd-rule"), el => el.dataset.id);
  const input = () => row.settingEl.querySelector<HTMLInputElement>(".kd-search input")!;
  const search = (value: string, event = "input") => {
    input().value = value;
    input().dispatchEvent(new window.Event(event));
  };
  render(row, group);
  const previous = input();
  render(row, group);
  assert.equal(row.settingEl.querySelectorAll(".kd-rule-list").length, 1);
  search("明日方舟", "compositionend");
  assert.deepEqual(ids(), ["a", "b"]);
  assert.equal(row.settingEl.querySelector(".kd-group-items.is-collapsed"), null);
  render(row, group);
  assert.equal(input().value, "明日方舟");
  previous.value = "Other";
  previous.dispatchEvent(new window.Event("input"));
  assert.deepEqual(ids(), ["a", "b"]);
  search("FIRST");
  assert.deepEqual(ids(), ["a"]);
  search("beta");
  assert.deepEqual(ids(), ["b"]);
  search("no-such-rule");
  assert.deepEqual(ids(), []);
  assert.ok(row.settingEl.querySelector(".kd-list-empty"));
  search("");
  assert.equal(ids().length, 3);
  assert.ok(row.settingEl.querySelector(".kd-group-items.is-collapsed"));
  tab.hide();
});
