// ~400 fictional SKUs, a 90-day demand history per SKU and the initial slotting of stock into bins.
// Everything is generated from a fixed seed, so the warehouse is identical for every visitor.
import { rng, pad } from './rng.js';
import { BINS, DEPOT } from './layout.js';
import { sp } from './graph.js';
import { maybeYield } from './perf.js';

const COLLATE = new Intl.Collator('en').compare;

export const CATEGORIES = {
  kitchen: { code: 'KIT', en: 'Kitchen', ru: 'Кухня' },
  textile: { code: 'TEX', en: 'Home textiles', ru: 'Текстиль' },
  outdoor: { code: 'OUT', en: 'Outdoor', ru: 'Туризм' },
  tech: { code: 'TEC', en: 'Tech accessories', ru: 'Аксессуары' },
  beauty: { code: 'BEA', en: 'Beauty & care', ru: 'Уход' },
  pet: { code: 'PET', en: 'Pet', ru: 'Зоотовары' },
  paper: { code: 'STA', en: 'Stationery', ru: 'Канцелярия' },
  toys: { code: 'TOY', en: 'Toys', ru: 'Игрушки' },
};

// [category, EN, RU, sizes ("en|ru" or shared), units per pallet, variant set]
const T = [
  ['kitchen', 'Ceramic mug', 'Кружка керамическая', ['350 ml|350 мл', '450 ml|450 мл'], 432, 'c'],
  ['kitchen', 'Stoneware bowl', 'Миска керамическая', ['16 cm|16 см', '20 cm|20 см'], 240, 'c'],
  ['kitchen', 'Glass carafe', 'Графин стеклянный', ['1 l|1 л', '1.5 l|1,5 л'], 96, '-'],
  ['kitchen', "Chef's knife", 'Нож шефа', ['18 cm|18 см', '21 cm|21 см'], 180, '-'],
  ['kitchen', 'Cast-iron skillet', 'Сковорода чугунная', ['24 cm|24 см', '28 cm|28 см'], 48, '-'],
  ['kitchen', 'Bamboo cutting board', 'Доска разделочная бамбуковая', ['M', 'L'], 160, '-'],
  ['kitchen', 'Enamel kettle', 'Чайник эмалированный', ['1.7 l|1,7 л'], 60, 'c'],
  ['kitchen', 'Linen napkins, set of 4', 'Салфетки льняные, 4 шт.', [''], 300, 'c'],
  ['kitchen', 'Pour-over dripper', 'Воронка для заваривания', [''], 260, 'c'],
  ['textile', 'Linen duvet cover', 'Пододеяльник льняной', ['150×200', '200×220'], 90, 'c'],
  ['textile', 'Waffle towel', 'Полотенце вафельное', ['50×90', '70×140'], 240, 'c'],
  ['textile', 'Wool throw', 'Плед шерстяной', ['130×170'], 64, 'c'],
  ['textile', 'Cotton pillowcase', 'Наволочка хлопковая', ['50×70', '70×70'], 360, 'c'],
  ['textile', 'Bath mat', 'Коврик для ванной', ['50×80'], 120, 'c'],
  ['outdoor', 'Trail backpack', 'Рюкзак походный', ['22 l|22 л', '30 l|30 л'], 50, 'c'],
  ['outdoor', 'Insulated bottle', 'Термобутылка', ['500 ml|500 мл', '750 ml|750 мл'], 240, 'c'],
  ['outdoor', 'Camping lantern', 'Фонарь кемпинговый', [''], 120, 'c'],
  ['outdoor', 'Folding stool', 'Табурет складной', [''], 40, 'c'],
  ['outdoor', 'Rain shell', 'Дождевик', ['S', 'M', 'L'], 150, 'c'],
  ['tech', 'USB-C cable', 'Кабель USB-C', ['1 m|1 м', '2 m|2 м'], 1500, 'c'],
  ['tech', 'Wireless charger 15 W', 'Беспроводная зарядка 15 Вт', [''], 400, 'c'],
  ['tech', 'Power bank', 'Внешний аккумулятор', ['10 000 mAh|10 000 мА·ч', '20 000 mAh|20 000 мА·ч'], 320, 'c'],
  ['tech', 'Desk lamp', 'Лампа настольная', [''], 48, 'c'],
  ['tech', 'Bluetooth speaker', 'Колонка Bluetooth', [''], 96, 'c'],
  ['tech', 'Laptop sleeve', 'Чехол для ноутбука', ['13"', '15"'], 200, 'c'],
  ['beauty', 'Hand cream', 'Крем для рук', ['75 ml|75 мл'], 1200, 's'],
  ['beauty', 'Shampoo bar', 'Твёрдый шампунь', ['90 g|90 г'], 900, 's'],
  ['beauty', 'Body oil', 'Масло для тела', ['100 ml|100 мл'], 600, 's'],
  ['beauty', 'Soy candle', 'Свеча соевая', ['200 g|200 г'], 360, 's'],
  ['pet', 'Dog harness', 'Шлейка для собак', ['S', 'M', 'L'], 400, 'c'],
  ['pet', 'Cat bowl', 'Миска для кошек', [''], 300, 'c'],
  ['pet', 'Pet bed', 'Лежанка', ['60 cm|60 см', '80 cm|80 см'], 24, 'c'],
  ['paper', 'Dot-grid notebook', 'Блокнот в точку', ['A5', 'A4'], 500, 'c'],
  ['paper', 'Gel pens, set of 6', 'Гелевые ручки, 6 шт.', [''], 800, '-'],
  ['paper', 'Desk organiser', 'Органайзер настольный', [''], 120, 'c'],
  ['paper', 'Wall planner', 'Планер настенный', ['2027'], 400, 'c'],
  ['toys', 'Wooden blocks, 48 pcs', 'Деревянные кубики, 48 шт.', [''], 80, '-'],
  ['toys', 'Jigsaw puzzle, 1000 pcs', 'Пазл, 1000 деталей', [''], 150, 't'],
  ['toys', 'Plush fox', 'Мягкая лиса', ['30 cm|30 см'], 200, '-'],
];
const V = {
  c: [['sand', 'песок'], ['graphite', 'графит'], ['olive', 'олива'], ['sage', 'шалфей'], ['terracotta', 'терракота'], ['milk', 'молоко'], ['charcoal', 'уголь'], ['sky', 'небо'], ['rust', 'ржавчина'], ['moss', 'мох'], ['ink', 'чернила'], ['clay', 'глина']],
  s: [['cedar', 'кедр'], ['fig', 'инжир'], ['neroli', 'нероли'], ['vetiver', 'ветивер'], ['sea salt', 'морская соль'], ['bergamot', 'бергамот']],
  f: [['vanilla', 'ваниль'], ['ginger', 'имбирь'], ['original', 'классика'], ['basil', 'базилик'], ['berries', 'ягоды'], ['lemon', 'лимон'], ['truffle', 'трюфель'], ['mango', 'манго']],
  t: [['northern lights', 'северное сияние'], ['lighthouse', 'маяк'], ['botanica', 'ботаника'], ['city at night', 'ночной город']],
};

// JS getDay(): 0 = Sunday. B2C fulfilment peaks Mon/Fri and dips at the weekend.
export const DOW_W = [0.62, 1.14, 1.06, 1.0, 1.03, 1.17, 0.78];
export const HISTORY = 90;

function ean13(r) {
  let s = '20' + Array.from({ length: 10 }, () => r.int(0, 9)).join('');
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += +s[i] * (i % 2 ? 3 : 1);
  return s + ((10 - (sum % 10)) % 10);
}
function poisson(r, lam) {
  if (lam <= 0) return 0;
  if (lam > 14) return Math.max(0, Math.round(lam + r.gauss() * Math.sqrt(lam)));
  const L = Math.exp(-lam); let k = 0, p = 1;
  do { k++; p *= r.next(); } while (p > L);
  return k - 1;
}

// Async only so it can yield to the browser between slices (no single long task on slow phones);
// the random sequence, and therefore the warehouse, is identical to a one-shot run.
export async function generateCatalog() {
  const r = rng('catalog/v3');
  // --- distances: every bin gets a walking distance to the packing depot + a level penalty ---
  const { dist } = sp(DEPOT);
  await maybeYield();
  for (const b of BINS) { b.dist = dist[b.node] + 1.2; b.cost = b.dist + b.level * 4.5; }

  // --- products ---
  const skus = []; const names = new Set(); const codes = new Set();
  const want = { other: 150 };
  const have = { other: 0 };
  let guard = 0;
  while (have.other < want.other && guard++ < 20000) {
    const tpl = r.pick(T);
    const kind = 'other';
    if (have[kind] >= want[kind]) continue;
    const size = r.pick(tpl[3]);
    const [sEn, sRu = sEn] = size.split('|');
    const vset = V[tpl[5]];
    const variant = vset ? r.pick(vset) : null;
    const en = [tpl[1], sEn].filter(Boolean).join(' ') + (variant ? ' — ' + variant[0] : '');
    const ru = [tpl[2], sRu].filter(Boolean).join(' ') + (variant ? ' — ' + variant[1] : '');
    if (names.has(en)) continue;
    names.add(en);
    let code;
    do code = CATEGORIES[tpl[0]].code + '-' + r.int(10200, 48900); while (codes.has(code));
    codes.add(code);
    skus.push({ i: 0, code, bar: ean13(r), name: { en, ru }, cat: tpl[0], upp: tpl[4], tpl: T.indexOf(tpl) });
    have[kind]++;
    if ((skus.length & 63) === 0) await maybeYield();
  }
  // stable order: by category then name, gives nicer tables
  const catOrder = Object.keys(CATEGORIES);
  skus.sort((a, b) => catOrder.indexOf(a.cat) - catOrder.indexOf(b.cat) || COLLATE(a.name.en, b.name.en));
  await maybeYield();
  skus.forEach((s, i) => { s.i = i; });

  // --- velocity (ABC by order lines) and demand ---
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayDow = today.getDay();
  const ranked = r.shuffle(skus.slice());
  ranked.forEach((s, k) => {
    const q = k / ranked.length;
    s.velocity = q < 0.2 ? 'A' : q < 0.5 ? 'B' : 'C';
    if (s.velocity === 'A' && s.upp < 90) s.velocity = 'B';
  });
  for (const s of skus) {
    if ((s.i & 31) === 0) await maybeYield();
    s.lines = s.velocity === 'A' ? r.range(12, 38) : s.velocity === 'B' ? r.range(3, 10) : r.range(0.25, 2.4);
    s.upl = Math.max(1, Math.round((s.upp / 260) * r.range(0.6, 1.5)));
    s.mean = s.lines * s.upl;
    s.lead = r.int(4, 9);
    const catTrend = s.cat === 'textile' ? 0.0028 : s.cat === 'outdoor' ? -0.0032 : s.cat === 'toys' ? 0.002 : 0;
    const slope = catTrend + r.range(-0.0025, 0.004);
    const promo = r.chance(0.25) ? r.int(34, 84) : -9;
    const series = new Array(HISTORY);
    for (let d = 0; d < HISTORY; d++) {
      const back = HISTORY - d;
      const dow = (todayDow - (back % 7) + 7) % 7;
      let lam = s.mean * DOW_W[dow] * Math.max(0.2, 1 + slope * (d - (HISTORY - 1)));
      if (d === promo || d === promo + 1) lam *= 2.3;
      series[d] = poisson(r, lam);
    }
    s.series = series;
    s.dead = false;
  }
  // Dead stock: a dozen slow SKUs with no demand in the last 60 days.
  const cs = skus.filter((s) => s.velocity === 'C');
  r.shuffle(cs);
  for (const s of cs.slice(0, 9)) { s.dead = true; for (let d = 30; d < HISTORY; d++) s.series[d] = 0; s.lines = 0.02; }

  // Stock profiles
  const pool = r.shuffle(skus.filter((s) => !s.dead));
  const profile = new Map();
  const takeN = (n, pred, p) => { let k = 0; for (const s of pool) { if (k >= n) break; if (!profile.has(s.i) && pred(s)) { profile.set(s.i, p); k++; } } };
  takeN(11, (s) => s.velocity !== 'C', 'low');
  takeN(9, (s) => s.velocity !== 'C', 'repl');
  takeN(9, (s) => s.velocity === 'C', 'over');
  for (const s of skus) s.profile = s.dead ? 'dead' : profile.get(s.i) || 'normal';

  await maybeYield();
  // --- slotting into bins ---
  const binSku = new Int16Array(BINS.length).fill(-1);
  const binQty = new Int32Array(BINS.length);
  const pickBins = BINS.filter((b) => b.zone === 'pick').sort((a, b) => a.cost - b.cost);
  const vRank = { A: 0, B: 1, C: 2 };
  const slotOrder = (list) => {
    const arr = list.slice().sort((a, b) => vRank[a.velocity] - vRank[b.velocity] || b.lines - a.lines);
    // deliberate slotting drift: some fast movers ended up far from packing (fuel for suggestions)
    for (let k = 0; k < Math.round(arr.length * 0.06); k++) {
      const i = r.int(0, Math.floor(arr.length * 0.2)); const j = r.int(Math.floor(arr.length * 0.55), arr.length - 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  const place = (list, bins) => {
    const free = bins.length - list.length; let skip = free;
    let bi = 0;
    for (const s of list) {
      while (skip > 0 && r.chance(skip / (bins.length - bi) * 0.9) && bi < bins.length - 1) { bi++; skip--; }
      const b = bins[bi++];
      s.pick = b.i; binSku[b.i] = s.i;
    }
  };
  place(slotOrder(skus), pickBins);

  for (const s of skus) {
    const sd = Math.sqrt(s.mean) * 1.1;
    s.rop = Math.round(s.mean * s.lead + 1.65 * sd * Math.sqrt(s.lead));
  }
  const fillOf = (s) => {
    switch (s.profile) {
      case 'low': return Math.min(0.3, (s.rop * r.range(0.25, 0.7)) / s.upp);
      case 'repl': return r.range(0.05, 0.14);
      case 'over': return r.range(0.94, 1);
      case 'dead': return r.range(0.4, 0.9);
      default: return r.range(0.3, 0.96);
    }
  };
  for (const s of skus) binQty[s.pick] = Math.max(1, Math.round(s.upp * fillOf(s)));

  await maybeYield();
  // reserve pallets in the bulk, close to the pick face aisle
  const bulkFree = BINS.filter((b) => b.zone === 'bulk');
  let nres = 0;
  for (const s of r.shuffle(skus.slice())) {
    if ((nres++ & 31) === 0) await maybeYield();
    let n;
    switch (s.profile) {
      case 'low': n = 0; break;
      case 'repl': n = r.int(1, 2); break;
      case 'over': n = r.int(3, 5); break;
      case 'dead': n = r.int(1, 2); break;
      default: n = s.velocity === 'A' ? r.int(3, 6) : s.velocity === 'B' ? r.int(2, 3) : r.int(0, 2);
    }
    const home = BINS[s.pick];
    // n smallest by key, ties in list order — identical to a stable sort, without sorting ~1k bins per SKU.
    const key = (b) => Math.abs(b.ai - home.ai) * 9 + b.level * 1.5 + ((b.i * 7919 + s.i * 31) % 13);
    const cand = [];
    if (n > 0) {
      for (const b of bulkFree) {
        if (binSku[b.i] >= 0) continue;
        const kb = key(b);
        if (cand.length === n && kb >= cand[n - 1][0]) continue;
        let j = cand.length;
        while (j > 0 && cand[j - 1][0] > kb) j--;
        cand.splice(j, 0, [kb, b]);
        if (cand.length > n) cand.pop();
      }
      for (let k = 0; k < cand.length; k++) cand[k] = cand[k][1];
    }
    for (let k = 0; k < n && k < cand.length; k++) {
      const b = cand[k];
      binSku[b.i] = s.i; binQty[b.i] = Math.round(s.upp * r.range(0.86, 1));
    }
  }
  return { skus, binSku, binQty };
}
