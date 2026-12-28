import type { RuleAppearance, RuleGroup, SearchQueries, SearchQuery, StaticHighlightOptions } from "./settings";

export const appearanceKeys = [
  "class", "color", "textColor", "fontWeight", "italic", "underline", "prefixType", "prefixValue", "prefixValues", "css",
  "hideText", "imageWidth", "imageHeight", "imageCornerRadius", "iconInheritColor", "backgroundIncludesMarker", "styleWholeLine",
  "decorateOnce", "splitColors", "lightColor", "darkColor", "lightTextColor", "darkTextColor",
] as const as readonly (keyof RuleAppearance)[];

/** Return a display-ready rule without changing the stored rule or group style. */
export function getEffectiveRule(rule: SearchQuery, groups?: Record<string, RuleGroup>, once = false): SearchQuery {
  const group = rule.groupId ? groups?.[rule.groupId] : undefined;
  const definedRuleFields = Object.fromEntries(
    Object.entries(rule).filter(([, value]) => value !== undefined),
  );
  const effective = { ...(group?.style ?? {}), ...definedRuleFields } as SearchQuery;
  // Resolve marker content as a unit. An inactive remembered path must not
  // replace the group's active marker when its type is inherited.
  if (rule.prefixType && rule.prefixValue === undefined && rule.prefixValues?.[rule.prefixType] !== undefined) {
    effective.prefixValue = rule.prefixValues[rule.prefixType];
  } else if (!rule.prefixType && rule.prefixValue === undefined && group?.style?.prefixType) {
    effective.prefixValue = group.style.prefixValue ?? group.style.prefixValues?.[group.style.prefixType] ?? "";
  }
  // A rule's explicit shared color also takes priority over a split group palette.
  for (const [shared, light, dark] of [["color", "lightColor", "darkColor"], ["textColor", "lightTextColor", "darkTextColor"]] as const) {
    if (rule[shared] === undefined) continue;
    if (rule[light] === undefined) delete effective[light];
    if (rule[dark] === undefined) delete effective[dark];
  }
  effective.enabled = rule.enabled !== false && group?.enabled !== false;
  effective.iconInheritColor ??= true;
  effective.backgroundIncludesMarker ??= false;
  effective.styleWholeLine ??= false;
  effective.decorateOnce ??= once;
  return effective;
}

export function themeColors<T extends RuleAppearance>(rule: T, dark: boolean): T {
  if (!rule.splitColors) return rule;
  const color = dark ? rule.darkColor : rule.lightColor;
  const textColor = dark ? rule.darkTextColor : rule.lightTextColor;
  return { ...rule, color: color === undefined ? rule.color : color,
    textColor: textColor === undefined ? rule.textColor : textColor };
}

export function getEffectiveQueries(config: StaticHighlightOptions, dark = typeof document !== "undefined" && document.body.classList.contains("theme-dark")): SearchQueries {
  const queries = Object.create(null) as SearchQueries;
  for (const [id, rule] of Object.entries(config.queries)) {
    const effective = getEffectiveRule(rule, config.groups, config.decorateOnce);
    effective.headings = rule.headings ?? config.headings ?? false;
    queries[id] = themeColors(effective, dark);
  }
  return queries;
}

/** Return a valid group order containing each group exactly once. */
export function repairGroupOrder(config: StaticHighlightOptions): string[] {
  const groups = config.groups ?? {};
  const result: string[] = [];
  const seen = new Set<string>();
  for (const id of config.groupOrder ?? []) {
    if (typeof id === "string" && Object.prototype.hasOwnProperty.call(groups, id) && !seen.has(id)) {
      result.push(id);
      seen.add(id);
    }
  }
  for (const id of Object.keys(groups)) if (!seen.has(id)) result.push(id);
  return result;
}

/** Sort ungrouped rules first, then each group's rules, preserving member order. */
export function syncGroupedQueryOrder(config: StaticHighlightOptions): void {
  const validGroups = config.groups ?? {};
  const groupOrder = repairGroupOrder(config);
  const rank = new Map(groupOrder.map((id, index) => [id, index]));
  const originalOrder = [...config.queryOrder];
  const seen = new Set<string>();
  for (const id of Object.keys(config.queries)) if (!originalOrder.includes(id)) originalOrder.push(id);
  const orderedIds = originalOrder.filter(id => {
    if (!Object.prototype.hasOwnProperty.call(config.queries, id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const groupFor = (id: string) => {
    const groupId = config.queries[id].groupId;
    return groupId && Object.prototype.hasOwnProperty.call(validGroups, groupId) ? groupId : undefined;
  };
  orderedIds.sort((left, right) => {
    const leftGroup = groupFor(left);
    const rightGroup = groupFor(right);
    if (!leftGroup) return rightGroup ? -1 : 0;
    if (!rightGroup) return 1;
    return (rank.get(leftGroup) ?? Number.MAX_SAFE_INTEGER) - (rank.get(rightGroup) ?? Number.MAX_SAFE_INTEGER);
  });
  config.queryOrder.splice(0, config.queryOrder.length, ...orderedIds);
}

export function clearRuleAppearance(rule: SearchQuery, group?: RuleGroup): void {
  const type = rule.prefixType ?? group?.style?.prefixType;
  const customImage = (type === "image" || type === "url") &&
    !!(rule.prefixValue ?? (rule.prefixType && rule.prefixValues?.[type]));
  for (const key of appearanceKeys) {
    if (key === "prefixValues" || (customImage && (key === "prefixType" || key === "prefixValue"))) continue;
    delete rule[key];
  }
}
