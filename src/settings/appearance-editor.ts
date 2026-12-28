import { App, ButtonComponent, getIcon, DropdownComponent, ExtraButtonComponent, Setting, SettingGroup, TextAreaComponent, TextComponent, ToggleComponent } from "obsidian";
import { localize, t } from "../i18n";
import { parseImageSize, toStoredImageSize } from "../image-size";
import { isSvgMarkupValid, normalizeImageUrl } from "../markers";
import { PrefixType, RuleAppearance } from "./settings";
import { colorSettings } from "./colors";
import { field, iconButton } from "./ui-helpers";
import { ImagePicker, ImageSuggest } from "./image-picker";
import { IconPicker, IconSuggest } from "./icon-picker";

export const CUSTOM_CSS_EXAMPLE = "& {\n  border-bottom: 2px dashed currentColor;\n  border-radius: 4px;\n  padding: 0 4px;\n}";

interface AppearanceContext {
  effective?: () => RuleAppearance;
  inherited?: boolean;
  rule?: boolean;
  groupOnce?: boolean;
  once?: boolean;
  headings?: boolean;
  refresh?: () => void;
}

export function renderAppearance(container: HTMLElement, app: App, style: RuleAppearance, onChanged: () => void, context: AppearanceContext = {}): () => void {
  const effective = () => context.effective?.() || style;
  const resetUpdates: (() => void)[] = [];
  const visibilityUpdates: (() => void)[] = [];
  const changed = () => { resetUpdates.forEach(update => update()); visibilityUpdates.forEach(update => update()); onChanged(); };
  let imageSuggest: ImageSuggest | undefined, iconSuggest: IconSuggest | undefined;
  const reset = (wrap: HTMLElement, keys: (keyof RuleAppearance)[], allowDefault = false, afterReset?: () => void, beforeReset?: () => void) => {
    if (!context.inherited && !allowDefault) return;
    wrap.addClass("has-inherit-reset");
    const button = new ExtraButtonComponent(wrap).setIcon("rotate-ccw").setTooltip(context.inherited ? localize("Use group value", "使用分组的值") : localize("Restore defaults", "恢复默认值")).onClick(() => {
      beforeReset?.();
      for (const key of keys) delete style[key];
      afterReset?.();
      changed(); context.refresh?.();
    });
    button.extraSettingsEl.addClass("kd-inherit-reset");
    const update = () => { const own = keys.some(key => style[key] !== undefined); button.setDisabled(!own); };
    resetUpdates.push(update); update();
  };
  const toggle = (parent: HTMLElement, key: "iconInheritColor" | "backgroundIncludesMarker" | "hideText" | "styleWholeLine", label: string, description: string, fallback = false) => {
    const row = new Setting(parent).setName(label).setDesc(description);
    const component = new ToggleComponent(row.controlEl).setValue(effective()[key] ?? fallback).onChange(value => { style[key] = value; changed(); });
    component.toggleEl.setAttribute("aria-label", label); reset(row.controlEl, [key]);
    return row.settingEl;
  };
  const appearance = new SettingGroup(container).setHeading(t("appearance")).listEl;
  const formats = new Setting(appearance).setName(localize("Text style", "文字样式")).controlEl;
  formats.addClass("kd-formats");
  for (const [key, icon] of [["bold", "bold"], ["italic", "italic"], ["underline", "underline"]] as const) {
    const enabled = () => key === "bold" ? effective().fontWeight === "700" : Boolean(effective()[key]);
    const button = new ButtonComponent(formats).setIcon(icon).setTooltip(t(key)).onClick(() => {
      const value = !enabled(); if (key === "bold") style.fontWeight = value ? "700" : ""; else style[key] = value;
      button.buttonEl.setAttribute("aria-pressed", String(value)); changed();
    });
    button.buttonEl.setAttribute("aria-pressed", String(enabled()));
  }
  reset(formats, ["fontWeight", "italic", "underline"], !context.rule);
  visibilityUpdates.push(colorSettings(appearance, style, effective, changed, reset));

  const marker = new SettingGroup(container).setHeading(t("marker")).listEl;
  const typeRow = new Setting(marker).setName(t("markerType"));
  const type = new DropdownComponent(typeRow.controlEl);
  for (const value of ["none", "emoji", "icon", "image", "url", "svg"] as const) type.addOption(value, t(value));
  const initial = effective();
  let currentType: PrefixType = initial.prefixType === "image" && /^https?:/i.test(initial.prefixValue || "") ? "url" : initial.prefixType || "none";
  type.setValue(currentType);
  // Explicitly resetting the marker inherits the group's active content,
  // while preserving local image history for a later type switch.
  const rememberImage = () => {
    if ((currentType === "image" || currentType === "url") && style.prefixValue) {
      style.prefixValues = { ...style.prefixValues, [currentType]: style.prefixValue };
    }
  };
  reset(typeRow.controlEl, ["prefixType", "prefixValue"], false, undefined, rememberImage);
  const source = marker.createDiv("kd-marker-source");
  const hideRow = toggle(marker, "hideText", t("hideText"), t("hideDesc"));
  const inheritColorRow = toggle(marker, "iconInheritColor", localize("Use text color for icon", "图标继承文字颜色"), localize("Use this rule's text color for its Lucide icon.", "Lucide 图标使用此规则的文字颜色。"), true);
  const remember = (value: string) => {
    style.prefixType = currentType; style.prefixValue = value;
    style.prefixValues = { ...effective().prefixValues, ...style.prefixValues, [currentType]: value };
  };
  function markerFields() {
    imageSuggest?.close(); imageSuggest = undefined; iconSuggest?.destroy(); iconSuggest = undefined; source.empty();
    const imageType = ["image", "url", "svg"].includes(currentType);
    hideRow.toggleClass("is-hidden", !imageType && currentType !== "emoji"); inheritColorRow.toggleClass("is-hidden", currentType !== "icon");
    if (currentType === "none") return;
    const valueField = field(source, currentType === "svg" ? t("svg") : currentType === "icon" ? localize("Icon", "图标") : t("markerValue"));
    const error = valueField.wrap.createDiv({ cls: "kd-error", attr: { role: "status" } });
    const validate = (value: string) => {
      let valid = true;
      if (currentType === "svg") valid = !value.trim() || isSvgMarkupValid(container.ownerDocument, value);
      if (currentType === "url") valid = !value.trim() || Boolean(normalizeImageUrl(value));
      if (currentType === "icon") valid = !value.trim() || !!getIcon(value.trim());
      error.setText(valid ? "" : currentType === "url" ? t("invalidUrl") : currentType === "icon"
        ? localize("Choose an icon from the suggestions.", "请从建议列表中选择有效图标。")
        : localize("Enter a complete, valid SVG element.", "请填写完整、有效的 SVG 元素。"));
      return valid;
    };
    const value = effective().prefixValue || "";
    if (currentType === "svg") {
      const input = new TextAreaComponent(valueField.wrap).setValue(value).setPlaceholder('<svg viewBox="0 0 24 24">…</svg>').onChange(value => {
        remember(value); input.inputEl.setAttribute("aria-invalid", String(!validate(value))); changed();
      });
      input.inputEl.id = valueField.id; input.inputEl.addClass("kd-code"); input.inputEl.spellcheck = false;
      input.inputEl.setAttribute("aria-invalid", String(!validate(value))); valueField.wrap.createDiv({ cls: "kd-caption", text: t("svgHint") });
    } else {
      const row = valueField.wrap.createDiv("kd-image-input-row");
      const placeholder = currentType === "url" ? "https://example.com/image.png" : currentType === "image" ? "assets/image.svg" : currentType === "icon" ? localize("Search icons…", "搜索图标…") : "✨";
      const input = new TextComponent(row).setValue(value).setPlaceholder(placeholder).onChange(value => {
        remember(value); input.inputEl.setAttribute("aria-invalid", String(!validate(value))); changed();
      });
      input.inputEl.id = valueField.id; input.inputEl.spellcheck = false; input.inputEl.setAttribute("aria-invalid", String(!validate(value)));
      if (currentType === "url") { input.inputEl.type = "url"; valueField.wrap.createDiv({ cls: "kd-caption", text: t("urlHint") }); }
      if (currentType === "image") {
        imageSuggest = new ImageSuggest(app, input.inputEl);
        iconButton(row, "image-plus", t("browse"), () => new ImagePicker(app, file => { input.setValue(file.path); remember(file.path); changed(); }).open());
        valueField.wrap.createDiv({ cls: "kd-caption", text: t("imageHint") });
      }
      if (currentType === "icon") {
        iconSuggest = new IconSuggest(app, input.inputEl);
        iconButton(row, "shapes", localize("Browse icons", "浏览图标"), () => new IconPicker(app, id => { input.setValue(id); remember(id); input.inputEl.setAttribute("aria-invalid", "false"); changed(); }).open());
      }
    }
    if (imageType) {
      const sizeGroup = source.createDiv({ cls: "kd-image-size", attr: { role: "group", "aria-label": t("size") } });
      const sizeHeading = sizeGroup.createDiv("kd-dimensions-heading");
      sizeHeading.createSpan({ text: t("size") });
      const sizeInputUpdates: (() => void)[] = [];
      reset(sizeHeading, ["imageWidth", "imageHeight", "imageCornerRadius"], true, () => sizeInputUpdates.forEach(update => update()));
      const dimensions = sizeGroup.createDiv("kd-dimensions");
      for (const [key, label] of [["imageWidth", "width"], ["imageHeight", "height"], ["imageCornerRadius", "cornerRadius"]] as const) {
        const sizeField = field(dimensions, t(label));
        const stored = effective()[key];
        const fallback = key === "imageCornerRadius" ? "" : "24";
        const input = sizeField.wrap.createEl("input", {
          type: "text",
          value: stored === undefined ? fallback : String(stored),
          attr: { id: sizeField.id, placeholder: fallback, spellcheck: "false" },
        });
        input.setAttribute("inputmode", "decimal");
        input.addEventListener("input", () => {
          const text = input.value.trim();
          let valid = true;
          if (!text) {
            if (key === "imageCornerRadius") delete style[key];
            else style[key] = 24;
          } else {
            const size = parseImageSize(text);
            if (size) style[key] = toStoredImageSize(size);
            else valid = false;
          }
          input.setAttribute("aria-invalid", String(!valid));
          if (valid) changed();
        });
        // Keep incomplete drafts editable (for example "1."), but never leave
        // an invalid value looking as though it was saved after focus leaves.
        const restoreInput = () => {
          const value = effective()[key];
          input.value = value === undefined ? fallback : String(value);
          input.setAttribute("aria-invalid", "false");
        };
        input.addEventListener("blur", restoreInput);
        sizeInputUpdates.push(restoreInput);
      }
      sizeGroup.createDiv({ cls: "kd-caption", text: t("sizeHint") });
    }
  }
  type.onChange(value => {
    const values = { ...effective().prefixValues, ...style.prefixValues };
    if (currentType !== "none" && style.prefixValue !== undefined) values[currentType] = style.prefixValue;
    currentType = value as PrefixType;
    style.prefixType = currentType; style.prefixValues = values;
    style.prefixValue = values[currentType] ?? (currentType === "emoji" ? "✨" : currentType === "icon" ? "sparkles" : "");
    markerFields(); changed();
  });
  markerFields();
  const backgroundMarker = toggle(marker, "backgroundIncludesMarker", localize("Include marker in background", "背景包含前缀标记"), localize("Extend the background color to the icon, emoji or image.", "背景颜色同时覆盖图标、Emoji 或图片所在的位置。"));
  const updateBackgroundMarker = () => {
    const type = effective().prefixType;
    backgroundMarker.hidden = !type || type === "none";
  };
  visibilityUpdates.push(updateBackgroundMarker);
  updateBackgroundMarker();

  const scope = new SettingGroup(container).setHeading(localize("Scope", "作用范围")).listEl;
  toggle(scope, "styleWholeLine", localize("Apply style to the whole line", "把样式附加到整行"), localize("Style the complete logical line containing a match.", "将样式应用到关键词所在的整个逻辑行。"));
  scopeChoice(scope, style, "decorateOnce", context.groupOnce ?? context.once, changed, context.refresh, context.groupOnce !== undefined);
  if (context.rule) scopeChoice(scope, style, "headings", context.headings, changed, context.refresh);

  const advanced = new Setting(container).setClass("kd-advanced").setHeading().setName(t("advanced")).setDesc(localize("CSS class and custom CSS", "样式类与自定义 CSS"));
  const body = new SettingGroup(container).listEl;
  body.hidden = true;
  advanced.addExtraButton(button => {
    const update = () => {
      button.setIcon(body.hidden ? "chevron-right" : "chevron-down").setTooltip(t("advanced"));
      button.extraSettingsEl.setAttribute("aria-expanded", String(!body.hidden));
    };
    update();
    advanced.settingEl.addEventListener("click", () => { body.hidden = !body.hidden; update(); });
  });
  const classes = field(body, t("cssClass"));
  classes.wrap.addClass("kd-block-field");
  new TextComponent(classes.wrap).setValue(effective().class || "").setPlaceholder("Keyword-style").onChange(value => { style.class = value.trim(); changed(); }).inputEl.id = classes.id;
  reset(classes.wrap, ["class"]);
  const css = field(body, t("css"));
  css.wrap.addClass("kd-block-field");
  const cssInput = new TextAreaComponent(css.wrap).setValue(effective().css || "").setPlaceholder(CUSTOM_CSS_EXAMPLE).onChange(value => { style.css = value; changed(); });
  cssInput.inputEl.addClass("kd-code", "kd-custom-css"); cssInput.inputEl.rows = 10; cssInput.inputEl.id = css.id; cssInput.inputEl.spellcheck = false; reset(css.wrap, ["css"]);
  css.wrap.createDiv({ cls: "kd-caption", text: localize("& targets this rule's match, or its whole line when enabled above.", "& 表示当前规则的匹配内容；开启整行样式后表示所在整行。") });
  return () => { imageSuggest?.close(); iconSuggest?.destroy(); };
}

export function scopeChoice(parent: HTMLElement, style: RuleAppearance, key: "headings" | "decorateOnce",
  inherited: boolean | undefined, changed: () => void, refresh?: () => void, fromGroup = false) {
  const once = key === "decorateOnce";
  const row = new Setting(parent).setName(once ? t("decorateOnce") : localize("Apply to headings", "作用于标题"))
    .setDesc(once ? t("decorateOnceDesc") : localize("Include H1–H6 headings.", "开启后也装饰 H1–H6 标题中的匹配内容。"));
  const inherit = (fromGroup ? localize("Group", "跟随分组") : localize("Global", "跟随全局")) + (inherited ? localize(" (on)", "（开）") : localize(" (off)", "（关）"));
  row.addDropdown(menu => menu.addOption("auto", inherit).addOption("true", localize("On", "开启")).addOption("false", localize("Off", "关闭"))
    .setValue(String(style[key] ?? "auto")).onChange(value => {
      if (value === "auto") delete style[key]; else style[key] = value === "true";
      changed(); refresh?.();
    }));
  row.addExtraButton(button => button.setIcon("rotate-ccw").setTooltip(localize("Restore inheritance", "恢复继承"))
    .setDisabled(style[key] === undefined).onClick(() => { delete style[key]; changed(); refresh?.(); }));
}
