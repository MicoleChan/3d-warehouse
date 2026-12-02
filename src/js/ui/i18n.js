import { STR } from './strings.js';
let lang = 'en';
const listeners = new Set();
export const getLang = () => lang;
export function setLang(l) {
  lang = l === 'ru' ? 'ru' : 'en';
  document.documentElement.lang = lang;
  for (const fn of [...listeners]) fn(lang);
}
export const onLang = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const PL = {
  pallet: { en: ['pallet', 'pallets'], ru: ['паллета', 'паллеты', 'паллет'] },
  unit: { en: ['unit', 'units'], ru: ['шт.', 'шт.', 'шт.'] },
  line: { en: ['line', 'lines'], ru: ['строка', 'строки', 'строк'] },
  order: { en: ['order', 'orders'], ru: ['заказ', 'заказа', 'заказов'] },
  day: { en: ['day', 'days'], ru: ['день', 'дня', 'дней'] },
  loc: { en: ['location', 'locations'], ru: ['ячейка', 'ячейки', 'ячеек'] },
  sku: { en: ['SKU', 'SKUs'], ru: ['SKU', 'SKU', 'SKU'] },
  appt: { en: ['appointment', 'appointments'], ru: ['слот', 'слота', 'слотов'] },
  truck: { en: ['truck', 'trucks'], ru: ['машина', 'машины', 'машин'] },
};
export function plural(n, w, withNum = true) {
  const f = PL[w][lang];
  let word;
  if (lang === 'ru') {
    const a = Math.abs(Math.round(n)) % 100, b = a % 10;
    word = a > 10 && a < 20 ? f[2] : b > 1 && b < 5 ? f[1] : b === 1 ? f[0] : f[2];
    if (!Number.isInteger(n)) word = f[1];
  } else word = n === 1 ? f[0] : f[1];
  return withNum ? `${num(n)} ${word}` : word;
}
const NF = new Map();
export function num(n, d = 0) {
  if (!isFinite(n)) return '∞';
  const k = lang + d;
  let f = NF.get(k);
  if (!f) { f = new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: d }); NF.set(k, f); }
  return f.format(n);
}
export function t(key, vars) {
  const e = STR[key];
  let s = e ? e[lang] ?? e.en : key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => { const v = vars[k]; if (v == null) return ''; if (typeof v === 'object' && 'n' in v) return plural(v.n, v.w); return typeof v === 'number' ? num(v) : v; });
  return s;
}
export const tr = (o) => (o == null ? '' : typeof o === 'string' ? o : o[lang] ?? o.en);
export function hm(ts) { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
// Hand-rolled (same output as toLocaleDateString en-GB / ru-RU short) — avoids an ICU date formatter on boot.
const WD = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ru: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'] };
const MO = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'], ru: ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'] };
export function dayLabel(ts = Date.now()) {
  const d = new Date(ts);
  return lang === 'ru' ? `${WD.ru[d.getDay()]}, ${d.getDate()} ${MO.ru[d.getMonth()]}` : `${WD.en[d.getDay()]} ${d.getDate()} ${MO.en[d.getMonth()]}`;
}
export function dur(ms) {
  const m = Math.round(Math.abs(ms) / 60000);
  const h = Math.floor(m / 60), mm = m % 60;
  const H = lang === 'ru' ? 'ч' : 'h', M = lang === 'ru' ? 'мин' : 'min';
  return h ? `${h} ${H} ${mm ? mm + ' ' + M : ''}`.trim() : `${mm} ${M}`;
}
