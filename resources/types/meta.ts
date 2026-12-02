export type DictLocale = 'zh-CN' | 'zh-HK' | 'en-US';

export interface SeedDictItem {
  value: string;
  label: string;
  labelMessages?: Record<string, string>;
  color?: string;
  extra?: Record<string, string>;
}

export interface SeedDict {
  code: string;
  name: string;
  nameMessages?: Record<string, string>;
  groupName: string;
  isBuiltin?: boolean;
  items: SeedDictItem[];
}

export type BadgeVariant =
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'outline'
  | 'success'
  | 'warning'
  | 'info'
  | 'neutral'
  | 'pink'
  | 'cyan'
  | 'orange'
  | 'purple'
  | 'error';

export interface EnumMetaItem {
  label: string;
  variant: BadgeVariant;
  action?: string;
  badgeColor?: string;
  color?: string;
  icon?: string;
  description?: string;
}

export interface MetaObject<K extends string> {
  readonly values: K[];
  readonly meta: Record<K, EnumMetaItem>;
  getMeta(value: K | null | undefined): EnumMetaItem;
  getOptions(
    translateFn?: (key: string) => string
  ): { value: K; label: string; variant?: BadgeVariant }[];
}

export type EnumMeta<T extends string> = Record<T, EnumMetaItem> & MetaObject<T>;

export function defineMeta<T extends string>(meta: Record<T, EnumMetaItem>): EnumMeta<T> {
  const values = Object.keys(meta) as T[];
  const metaObj: MetaObject<T> = {
    values,
    meta,
    getMeta: (value: T | null | undefined) =>
      (value && meta[value]) || { label: String(value ?? ''), variant: 'default' },
    getOptions: (translateFn?: (key: string) => string) =>
      values.map((value) => ({
        value,
        label: translateFn ? translateFn(meta[value].label) : meta[value].label,
        variant: meta[value].variant
      }))
  };

  return Object.assign({}, meta, metaObj);
}

export function getDictByCode(dicts: readonly SeedDict[], code: string): SeedDict | undefined {
  return dicts.find((dict) => dict.code === code);
}

export function getDictItem(
  dict: SeedDict | undefined,
  value: string | null | undefined
): SeedDictItem | undefined {
  if (!dict || !value) return undefined;
  return dict.items.find((item) => item.value === value);
}

export function getDictItemLabel(
  dict: SeedDict | undefined,
  value: string | null | undefined,
  locale: DictLocale = 'zh-CN'
): string {
  if (!value) return '';
  const item = getDictItem(dict, value);
  if (!item) return value;
  return item.labelMessages?.[locale] ?? item.label;
}

export function getDictOptions(
  dict: SeedDict | undefined,
  locale: DictLocale = 'zh-CN'
): { value: string; label: string; color?: string; extra?: Record<string, string> }[] {
  if (!dict) return [];
  return dict.items.map((item) => ({
    value: item.value,
    label: item.labelMessages?.[locale] ?? item.label,
    color: item.color,
    extra: item.extra
  }));
}
