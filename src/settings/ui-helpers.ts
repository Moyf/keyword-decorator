import { App, ButtonComponent } from "obsidian";
import { themeColors } from "./groups";
import { localize, t } from "../i18n";
import { createPrefixNode } from "../markers";
import { SearchQuery } from "./settings";
import { lookupEmojiShortcode } from "../emoji/shortcodes";

let fieldId = 0;
export function field(parent: HTMLElement, text: string) {
  const wrap = parent.createDiv("kd-field"), id = `kd-field-${++fieldId}`;
  wrap.createEl("label", { text, attr: { for: id } });
  return { wrap, id };
}
export function backToList(parent: HTMLElement, action: () => void) {
  const back = new ButtonComponent(parent).setIcon("list").onClick(action);
  back.buttonEl.addClass("kd-back");
  back.buttonEl.createSpan({ text: localize("Back to rules", "返回列表") });
}
export function iconButton(parent: HTMLElement, icon: string, label: string, action: () => void) {
  const button = new ButtonComponent(parent).setIcon(icon).setTooltip(label).onClick(action);
  button.buttonEl.addClass("kd-icon-button");
  return button;
}
export function ruleLabel(rule: SearchQuery) { return rule.name?.trim() || rule.query.trim().split(/[\n,]/)[0] || t("unnamed"); }
export function sampleText(rule: SearchQuery) {
  if (rule.queryMode === "emoji-shortcodes") return ":smile:";
  const value = rule.query.trim();
  if (rule.queryMode === "regex" || rule.regex) return value ? `/${value}/` : t("previewText");
  return value.split(rule.queryMode === "multiple" ? /[\n,]/ : /\r?\n/)[0] || t("previewText");
}
export function renderPreview(el: HTMLElement, app: App, rule: SearchQuery, text = sampleText(rule)) {
  rule = themeColors(rule, el.ownerDocument.body.classList.contains("theme-dark"));
  el.empty(); el.addClass("kd-preview");
  el.setCssProps({
    "--kd-text": rule.textColor || "var(--text-normal)", "--kd-bg": rule.color || "transparent",
    "--kd-weight": rule.fontWeight || "inherit", "--kd-style": rule.italic ? "italic" : "normal",
    "--kd-decoration": rule.underline ? "underline" : "none",
  });
  const previewRule = rule.queryMode === "emoji-shortcodes"
    ? { ...rule, prefixType: "emoji" as const, prefixValue: lookupEmojiShortcode(text) ?? "" }
    : rule;
  const prefix = createPrefixNode(app, el.ownerDocument, previewRule, () => {
    if (prefix?.parentElement === el && !el.querySelector(".kd-preview-text")) el.createSpan({ cls: "kd-preview-text", text });
  });
  if (prefix) el.appendChild(prefix);
  const hide = Boolean(rule.hideText && prefix && (prefix.dataset.kdImageValid === "true" || (previewRule.prefixType === "emoji" && prefix.textContent?.trim())));
  if (!hide) el.createSpan({ cls: "kd-preview-text", text });
  el.setAttribute("aria-label", text);
}
