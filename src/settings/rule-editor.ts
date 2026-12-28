import { App, DropdownComponent, ExtraButtonComponent, Setting, SettingGroup, TextAreaComponent, TextComponent } from "obsidian";
import { localize, t } from "../i18n";
import { MAX_REGEX_PATTERN_LENGTH } from "../highlighters/matching";
import { QueryMode, RuleGroup, SearchQuery } from "./settings";
import { clearRuleAppearance, getEffectiveRule } from "./groups";
import { backToList, field, iconButton, renderPreview } from "./ui-helpers";
import { renderAppearance } from "./appearance-editor";
import { renderBuiltinEmojiEditor } from "./builtin-editor";

interface EditorActions {
  changed: () => void; back: () => void; duplicate: () => void; remove: () => void; move: (delta: number) => void;
  groupChanged?: () => void; refresh?: () => void;
}
interface EditorContext { once?: boolean; headings?: boolean; groups?: Record<string, RuleGroup>; groupOrder?: string[]; ruleId?: string }

export function renderEditor(container: HTMLElement, app: App, rule: SearchQuery, actions: EditorActions, context: EditorContext = {}): () => void {
  const effective = () => getEffectiveRule(rule, context.groups, context.once);
  const header = container.createDiv("kd-editor-toolbar");
  backToList(header, actions.back);
  if (rule.queryMode === "emoji-shortcodes") header.createSpan({ cls: "kd-caption", text: localize("Built-in conversion", "内置转换") });
  const buttons = header.createDiv("kd-actions");
  iconButton(buttons, "arrow-up", t("up"), () => actions.move(-1));
  iconButton(buttons, "arrow-down", t("down"), () => actions.move(1));
  if (rule.queryMode === "emoji-shortcodes") {
    iconButton(buttons, "trash-2", t("delete"), actions.remove).buttonEl.addClass("kd-delete");
    renderBuiltinEmojiEditor(container, app, rule, {
      once: context.once, headings: context.headings, refresh: actions.refresh,
      effective, enabled: () => rule.enabled !== false,
      setEnabled: enabled => { rule.enabled = enabled; }, changed: actions.changed,
    });
    return () => undefined;
  }
  iconButton(buttons, "copy-plus", t("duplicate"), actions.duplicate);
  iconButton(buttons, "trash-2", t("delete"), actions.remove).buttonEl.addClass("kd-delete");
  const identity = new SettingGroup(container).listEl;
  const name = new TextComponent(new Setting(identity).setName(t("name")).controlEl).setPlaceholder(t("namePlaceholder")).setValue(rule.name || "").onChange(value => {
    rule.name = value; actions.changed();
  });
  name.inputEl.addClass("kd-name-input"); name.inputEl.setAttribute("aria-label", t("name"));
  const groupRow = new Setting(identity).setName(localize("Group", "所属分组"));
  const group = new DropdownComponent(groupRow.controlEl).addOption("", localize("Ungrouped", "未分组"));
  const groupIds = [...new Set([...(context.groupOrder || []), ...Object.keys(context.groups || {})])];
  for (const id of groupIds) if (context.groups?.[id]) group.addOption(id, context.groups[id].name);
  group.setValue(rule.groupId || "").onChange(value => {
    if (value) rule.groupId = value; else delete rule.groupId;
    if (actions.groupChanged) actions.groupChanged(); else actions.changed();
  });
  if (rule.groupId && context.groups?.[rule.groupId]) {
    const inheritance = groupRow.controlEl;
    new ExtraButtonComponent(inheritance).setIcon("rotate-ccw").setTooltip(localize("Inherit group styles, keep custom images", "恢复分组样式，保留自定义图片")).onClick(() => {
      clearRuleAppearance(rule, context.groups?.[rule.groupId || ""]); actions.changed(); actions.refresh?.();
    });
  }
  const previewArea = container.createDiv("kd-preview-area");
  header.after(previewArea);
  const preview = previewArea.createDiv("kd-live-preview");
  if (context.ruleId) preview.addClass(`kd-rule-${context.ruleId}`.replace(/[^a-zA-Z0-9_-]/g, "-"));
  const change = () => { renderPreview(preview, app, effective()); actions.changed(); };
  renderPreview(preview, app, effective());
  const match = new SettingGroup(container).setHeading(t("matching")).listEl;
  const mode = new DropdownComponent(new Setting(match).setName(t("mode")).controlEl);
  for (const value of ["keywords", "regex"] as const) mode.addOption(value, t(value));
  mode.setValue(rule.queryMode === "regex" || rule.regex ? "regex" : "keywords");
  const queryField = field(match, t("query"));
  queryField.wrap.addClass("kd-block-field");
  const visibleQuery = rule.queryMode === "multiple" ? rule.query.split(/[\n,]/).map(value => value.trim()).filter(Boolean).join("\n") : rule.query;
  const query = new TextAreaComponent(queryField.wrap).setValue(visibleQuery).onChange(value => {
    rule.query = value; rule.queryMode = mode.getValue() as QueryMode; rule.regex = mode.getValue() === "regex"; validate(); change();
  });
  query.inputEl.id = queryField.id; query.inputEl.addClass("kd-query-input"); query.inputEl.rows = 2; query.inputEl.spellcheck = false;
  const hint = queryField.wrap.createDiv("kd-caption"), error = queryField.wrap.createDiv({ cls: "kd-error", attr: { role: "status" } });
  function validate() {
    let valid = true;
    if (mode.getValue() === "regex" && rule.query) { try { new RegExp(rule.query, "m"); } catch { valid = false; } }
    const tooLong = mode.getValue() === "regex" && rule.query.length > MAX_REGEX_PATTERN_LENGTH;
    error.setText(tooLong ? localize(`Patterns are limited to ${MAX_REGEX_PATTERN_LENGTH} characters.`, `正则表达式最多 ${MAX_REGEX_PATTERN_LENGTH} 个字符。`) : valid ? "" : t("invalidRegex"));
    query.inputEl.setAttribute("aria-invalid", String(!valid || tooLong));
    hint.setText(mode.getValue() === "regex" ? localize("Enter a pattern without / delimiters. ^ and $ match the start and end of each line.", "填写表达式，不包含两侧的 /；^ 和 $ 分别匹配每行的开头和结尾。") : t("queryHint"));
  }
  mode.onChange(() => {
    rule.query = query.getValue();
    rule.queryMode = mode.getValue() as QueryMode; rule.regex = mode.getValue() === "regex";
    validate(); change(); actions.refresh?.();
  });
  validate();
  return renderAppearance(container, app, rule, change, { effective, rule: true, groupOnce: context.groups?.[rule.groupId || ""]?.style?.decorateOnce, once: context.once, headings: context.headings, inherited: !!rule.groupId && !!context.groups?.[rule.groupId], refresh: actions.refresh });
}
