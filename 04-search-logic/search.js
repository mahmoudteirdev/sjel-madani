// سجل مدني · منطق البحث (مرجع للتنفيذ)
// مأخوذ من النموذج التفاعلي في الخطوة 9. دوال خالصة بلا اعتماديات.
// القاعدة الأهم: استخدم normalize() نفسها عند بناء الفهرس وعند البحث.

const PREFIXES = /(^|\s)(ابو|ام|عبد|بن|ابن) /g;

/** تطبيع نص عربي للمطابقة الذكية. smart=false يعيد النص كما هو (مع ضبط المسافات). */
export function normalize(s, smart = true) {
  let t = String(s ?? '').trim().replace(/\s+/g, ' ');
  if (!smart) return t;
  t = t
    .replace(/[ً-ٰٟـ]/g, '') // التشكيل والتطويل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  return t.replace(PREFIXES, '$1$2'); // «ابو طير» ← «ابوطير»
}

export const tokens = (s, smart = true) => { const n = normalize(s, smart); return n ? n.split(' ') : []; };

/** أجزاء الاسم الأربعة لشخص، كل جزء مقسّم إلى رموز. */
export const partTokens = (p, smart = true) => [p.first, p.father, p.grand, p.family].map(x => tokens(x, smart));

/** 5–10 أرقام (لاتينية أو عربية) = بحث برقم الهوية من بدايته. */
export const isIdQuery = q => /^[0-9٠-٩]{5,10}$/.test(String(q).replace(/\s/g, ''));

/** يطابق إذا كان كل جزء في الاستعلام يساوي جزءًا كاملًا من اسم الشخص، بأي ترتيب. */
export function matches(person, query, smart = true) {
  if (isIdQuery(query)) return person.id.startsWith(normalize(String(query).replace(/\s/g, ''), true));
  const q = tokens(query, smart);
  if (!q.length) return false;
  const all = partTokens(person, smart).flat();
  return q.every(t => all.includes(t));
}

/** أجزاء الاسم التي تُلوَّن بـ .sm-hl في النتائج. */
export function highlightParts(person, query, smart = true) {
  if (isIdQuery(query)) return [false, false, false, false];
  const q = tokens(query, smart);
  return partTokens(person, smart).map(ts => ts.length > 0 && ts.every(x => q.includes(x)));
}

/** التحقق قبل البحث. يعيد نص الخطأ أو null. */
export function validate(query) {
  const q = String(query ?? '').trim();
  if (!q) return 'اكتب الاسم (جزء واحد على الأقل) أو رقم الهوية.';
  const d = q.replace(/\s/g, '');
  if (/^[0-9٠-٩]+$/.test(d) && d.length !== 9 && (d.length < 5 || d.length > 10)) return 'رقم الهوية يتكون من 9 أرقام.';
  return null;
}

export function levenshtein(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

const rawTokens = s => String(s ?? '').trim().replace(/\s+/g, ' ')
  .replace(/(^|\s)(ابو|أبو|ام|أم|عبد|بن|ابن) /g, '$1$2').split(' ').filter(Boolean);

/** «هل تقصد»: يصحح كل جزء غير معروف بفرق حرف واحد، ويُرجع الاقتراح فقط إن كان يُعطي نتائج. */
export function suggest(query, people) {
  const vocab = {};
  people.forEach(p => [p.first, p.father, p.grand, p.family].forEach(x => rawTokens(x).forEach(w => { vocab[normalize(w)] = w; })));
  const keys = Object.keys(vocab);
  let changed = false;
  const out = rawTokens(query).map(w => {
    const t = normalize(w);
    if (vocab[t]) return w;
    let best = null, bd = 2;
    for (const k of keys) { const dd = levenshtein(t, k); if (dd < bd) { bd = dd; best = k; } }
    if (best) { changed = true; return vocab[best]; }
    return w;
  });
  if (!changed) return null;
  const cand = out.join(' ').replace(/(^|\s)(ابو|أبو)(?=\S)/g, '$1$2 ');
  return people.some(p => matches(p, cand, true)) ? cand : null;
}

/** 401237958 ← 401 237 958 للعرض. يُنسخ دائمًا دون مسافات. */
export const formatId = id => String(id).replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');

export function search(people, query, { smart = true } = {}) {
  const error = validate(query);
  if (error) return { error, results: [], suggestion: null };
  const results = people.filter(p => matches(p, query, smart));
  return { error: null, results, suggestion: results.length ? null : suggest(query, people) };
}
