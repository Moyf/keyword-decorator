import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSettings } from "../src/settings/settings";
import { getEffectiveQueries } from "../src/settings/groups";
import { contrastRatio } from "../src/settings/colors";
import { ExportModal } from "../src/settings/export";
import { applySettingsImport, parseSettingsImport } from "../src/settings/import";

void test("global scope changes only affect inherited rules, including after export", () => {
  const base = { query: "word", regex: false, color: "#abc" };
  const settings = normalizeSettings({ staticHighlighter: {
    queries: { a: base, b: { ...base, groupId: "g" }, c: { ...base, groupId: "g", decorateOnce: true, headings: false } },
    groups: { g: { name: "g", style: { decorateOnce: false, styleWholeLine: true } } },
  } });
  const config = settings.staticHighlighter;
  assert.equal(getEffectiveQueries(config).a.headings, false);
  assert.equal(getEffectiveQueries(config).a.decorateOnce, false);
  config.headings = config.decorateOnce = true;
  const parsed = parseSettingsImport(JSON.parse(ExportModal.serialize(config.queries, settings)));
  assert.deepEqual(parsed.errors, []);
  const restored = applySettingsImport(parsed.value!, normalizeSettings({}), "replace").staticHighlighter;
  const rules = getEffectiveQueries(restored);
  assert.deepEqual(Object.values(rules).map(r => [r.decorateOnce, r.headings, r.styleWholeLine]), [[true,true,false],[false,true,true],[true,false,true]]);
  delete restored.queries.c.decorateOnce;
  assert.equal(getEffectiveQueries(restored).c.decorateOnce, false);
  delete restored.groups!.g.style!.decorateOnce;
  assert.equal(getEffectiveQueries(restored).c.decorateOnce, true);
});

void test("separate palettes inherit legacy colors without mutating shared values", () => {
  const config = normalizeSettings({ staticHighlighter: { queries: { a: { query: "x", color: "#abc", textColor: "#123", darkColor: "#4448", lightTextColor: null } } } }).staticHighlighter;
  assert.equal(getEffectiveQueries(config, true).a.color, "#abc");
  config.queries.a.splitColors = true;
  assert.equal(getEffectiveQueries(config, true).a.color, "#4448");
  assert.equal(getEffectiveQueries(config, false).a.color, "#abc");
  assert.equal(getEffectiveQueries(config, false).a.textColor, null);
  assert.equal(getEffectiveQueries(config, true).a.textColor, "#123");
  assert.equal(config.queries.a.color, "#abc");
});

void test("contrast composites alpha and compares unrounded values", () => {
  const white = [255,255,255,255], black = [0,0,0,255];
  assert.equal(contrastRatio(black, [0,0,0,0], white), 21);
  assert.equal(contrastRatio(black, [0,0,0,0], black), 1);
  assert.equal(contrastRatio([0,0,0,0], white, black), 1);
  const ratio = contrastRatio([119,119,115,255], white, black);
  assert.ok(ratio < 4.5);
  assert.equal(ratio.toFixed(2), "4.50");
  assert.ok(contrastRatio(white, [255,255,255,128], black) < 4.5);
});
