import { ColorComponent, Setting, SliderComponent, TextComponent } from "obsidian";
import { localize, t } from "../i18n";
import { themeColors } from "./groups";
import type { RuleAppearance } from "./settings";

function expand(value: string) {
  return /^#[a-f\d]{3,4}$/i.test(value) ? "#" + value.slice(1).split("").map(c => c + c).join("") : value;
}

function over(top: number[], bottom: number[]) {
  const alpha = top[3] / 255;
  return bottom.slice(0, 3).map((channel, i) => top[i] * alpha + channel * (1 - alpha));
}

function luminance(rgb: number[]) {
  return rgb.reduce((sum, channel, i) => {
    const s = channel / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  }, 0);
}

export function contrastRatio(text: number[], highlight: number[], paper: number[]) {
  const background = over(highlight, paper);
  const a = luminance(over(text, background)), b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function contrastHint(parent: HTMLElement, effective: () => RuleAppearance) {
  const doc = parent.ownerDocument;
  const hint = parent.createDiv({ cls: "kd-caption kd-contrast", attr: { role: "status" } });
  const probe = parent.createSpan("kd-color-probe");
  const ctx = parent.createEl("canvas", { attr: { hidden: "", width: "1", height: "1" } }).getContext?.("2d", { willReadFrequently: true });
  const read = (value: string) => {
    // Avoid canvas premultiplication rounding for translucent user colors.
    const hex = expand(value);
    if (/^#[a-f\d]{6}([a-f\d]{2})?$/i.test(hex)) {
      return [1, 3, 5, 7].map(i => parseInt(hex.slice(i, i + 2) || "ff", 16));
    }
    probe.setCssProps({ color: value });
    ctx!.clearRect(0, 0, 1, 1);
    ctx!.fillStyle = doc.defaultView!.getComputedStyle(probe).color;
    ctx!.fillRect(0, 0, 1, 1);
    return Array.from(ctx!.getImageData(0, 0, 1, 1).data);
  };
  return () => {
    if (!ctx || !doc.defaultView || !parent.isConnected) return;
    const rule = themeColors(effective(), doc.body.classList.contains("theme-dark"));
    const paper = over(read("var(--background-primary)"), read("var(--background-secondary)"));
    const ratio = contrastRatio(read(rule.textColor || "var(--text-normal)"), read(rule.color || "transparent"), paper);
    const low = ratio < 4.5;
    hint.toggleClass("kd-error", low);
    hint.setText(localize("Current theme contrast ", "当前主题对比度 ") + ratio.toFixed(2) + ":1 · " +
      (low ? localize("Text and background colors are too similar. Body text may be hard to read.", "文字和背景颜色太接近，正文可能看不清。")
        : localize("Good contrast for body text.", "正文对比度充足。")));
  };
}

export function colorSettings(parent: HTMLElement, style: RuleAppearance, effective: () => RuleAppearance,
  changed: () => void, reset: (el: HTMLElement, keys: (keyof RuleAppearance)[], defaults: boolean) => void) {
  // Host components can fire onChange synchronously from setValue.
  // Painting a palette must never materialize inherited values on the rule.
  let syncing = false;
  const split = new Setting(parent).setName(localize("Separate light and dark colors", "分别设置浅色和深色主题颜色"));
  split.settingEl.addClass("kd-split-colors");
  split.addToggle(toggle => toggle.setValue(!!effective().splitColors).onChange(value => {
    style.splitColors = value;
    changed();
  }));
  reset(split.controlEl, ["splitColors"], true);
  // Keep the switch and its focus in place. Only swap the rows below it.
  const palettes = [undefined, false, true];
  const updates: (() => void)[] = [];
  for (const dark of palettes) {
    const visible = () => !!effective().splitColors === (dark !== undefined);
    if (dark !== undefined) {
      const heading = new Setting(parent).setHeading().setName(dark ? localize("Dark", "深色主题") : localize("Light", "浅色主题"));
      updates.push(() => { heading.settingEl.hidden = !visible(); });
    }
    const current = () => dark === undefined ? effective() : themeColors(effective(), dark);
    for (const text of [true, false]) {
      const key = dark === undefined ? (text ? "textColor" : "color") :
        dark ? (text ? "darkTextColor" : "darkColor") : (text ? "lightTextColor" : "lightColor");
      const value = () => expand((text ? current().textColor : current().color) || "");
      const label = text ? t("textColor") : t("background");
      const row = new Setting(parent).setName(label).setClass("kd-palette");
      const picker = new ColorComponent(row.controlEl);
      const input = new TextComponent(row.controlEl).setValue(value()).setPlaceholder(text ? localize("Theme", "主题文字") : localize("None", "透明"));
      input.inputEl.setAttribute("aria-label", label);
      const commit = (v: string) => {
        if (syncing) return;
        style[key] = v || null;
        input.setValue(v);
        input.inputEl.setAttribute("aria-invalid", "false");
        changed();
      };
      picker.onChange(v => commit(v + value().slice(7)));
      input.onChange(raw => {
        if (syncing) return;
        const v = expand(raw.trim());
        const valid = !v || /^#[\da-f]{6}([\da-f]{2})?$/i.test(v);
        input.inputEl.setAttribute("aria-invalid", String(!valid));
        if (valid) { style[key] = v || null; changed(); }
      });
      reset(row.controlEl, [key], true);
      updates.push(() => {
        const el = row.settingEl;
        if (el.hidden && visible()) {
          input.setValue(value());
          input.inputEl.setAttribute("aria-invalid", "false");
        }
        el.hidden = !visible();
        if (visible()) picker.setValue(/^#[a-f\d]{6}/i.test(value()) ? value().slice(0, 7) : text ? "#d7993c" : "#ffe099");
      });
      if (text) continue;
      const opacity = new Setting(parent).setName(localize("Highlight opacity", "底色不透明度"));
      const slider = new SliderComponent(opacity.controlEl).setLimits(0, 100, 1).onChange(n =>
        commit(value().slice(0, 7) + Math.round(n * 255 / 100).toString(16).padStart(2, "0")));
      const percent = opacity.controlEl.createSpan("kd-caption");
      updates.push(() => {
        opacity.settingEl.hidden = !visible() || !/^#[\da-f]{6}([\da-f]{2})?$/i.test(value());
        const n = Math.round(parseInt(value().slice(7) || "ff", 16) * 100 / 255);
        if (Number.isFinite(n)) slider.setValue(n);
        percent.setText(n + "%");
      });
    }
  }
  const restore = new Setting(parent).setName(localize("Reset all colors", "恢复全部颜色"));
  reset(restore.controlEl, ["color", "textColor", "lightColor", "lightTextColor", "darkColor", "darkTextColor"], true);
  updates.push(contrastHint(parent, effective));
  const update = () => {
    syncing = true;
    try { updates.forEach(fn => fn()); }
    finally { syncing = false; }
  };
  update();
  if (!parent.isConnected) parent.ownerDocument.defaultView?.requestAnimationFrame?.(() => {
    if (parent.isConnected) update();
  });
  return update;
}
