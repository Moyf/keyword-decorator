import { scopeChoice } from "./appearance-editor";
import { themeColors } from "./groups";
import { App, Setting, SettingGroup, ToggleComponent } from "obsidian";
import { localize, t } from "../i18n";
import type { SearchQuery } from "./settings";
import { lookupEmojiShortcode } from "../emoji/shortcodes";

const EMOJI_PREVIEW_SAMPLES = [":smile:", ":tada:", ":fire:", ":heart:", ":100:"];

interface BuiltinActions {
  once?: boolean; headings?: boolean; refresh?: () => void;
  effective: () => SearchQuery;
  enabled: () => boolean;
  setEnabled: (enabled: boolean) => void;
  changed: () => void;
}

/** Built-in conversions have their own controls, separate from ordinary match types. */
export function renderBuiltinEmojiEditor(container: HTMLElement, _app: App, rule: SearchQuery, actions: BuiltinActions): void {
  const preview = container.createDiv("kd-live-preview kd-preview-area kd-emoji-preview");
  container.createDiv({ cls: "kd-section-heading", text: "Emoji shortcodes" });
  container.createDiv({ cls: "kd-caption", text: localize(
    "Display :smile:, :heart: and :happy: as system emoji. Includes 1,914 offline aliases; unknown names stay unchanged.",
    "将 :smile:、:heart:、:happy: 等短码显示为系统 Emoji。内置 1,914 个离线别名，未知名称保留原样。",
  ) });
  const refresh = () => {
    preview.empty();
    const effective = themeColors(actions.effective(), container.ownerDocument.body.classList.contains("theme-dark"));
    preview.style.setProperty("--kd-text", effective.textColor || "var(--text-normal)");
    preview.style.setProperty("--kd-bg", effective.color || "transparent");
    preview.style.setProperty("--kd-weight", effective.fontWeight || "inherit");
    preview.style.setProperty("--kd-style", effective.italic ? "italic" : "normal");
    preview.style.setProperty("--kd-decoration", effective.underline ? "underline" : "none");
    for (const shortcode of EMOJI_PREVIEW_SAMPLES) {
      const item = preview.createSpan({ cls: "kd-preview kd-emoji-sample", attr: { "aria-label": shortcode } });
      const emoji = lookupEmojiShortcode(shortcode);
      if (emoji) item.createSpan({ cls: "kd-emoji-glyph", text: emoji });
      if (effective.hideText !== true || !emoji) item.createSpan({ cls: "kd-preview-text", text: shortcode });
    }
  };
  refresh();
  const toggle = (label: string, description: string, value: boolean, changed: (enabled: boolean) => void) => {
    const row = new Setting(container).setName(label).setDesc(description).controlEl;
    new ToggleComponent(row).setValue(value).onChange(enabled => {
      changed(enabled); refresh(); actions.changed();
    }).toggleEl.setAttribute("aria-label", label);
  };
  toggle(localize("Enable conversion", "启用转换"), localize("Display :shortcodes: as emoji.", "将 :shortcodes: 显示为 Emoji。"), actions.enabled(), actions.setEnabled);
  const scope = new SettingGroup(container).setHeading(localize("Scope", "作用范围")).listEl;
  scopeChoice(scope, rule, "decorateOnce", actions.once, actions.changed, actions.refresh);
  scopeChoice(scope, rule, "headings", actions.headings, actions.changed, actions.refresh);
  toggle(t("hideText"), localize("Show only emoji. Move the cursor into a match to edit its shortcode.", "仅显示 Emoji；光标移入时显示短码原文。"), actions.effective().hideText === true, enabled => { rule.hideText = enabled; });
}
