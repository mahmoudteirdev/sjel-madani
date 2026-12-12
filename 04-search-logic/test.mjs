// تشغيل: node test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { search, normalize, formatId } from './search.js';
const people = JSON.parse(readFileSync(new URL('./sample-data.json', import.meta.url)));
const n = (q, o) => search(people, q, o).results.length;
assert.equal(normalize('أبو طيرٍ'), 'ابوطير');
assert.equal(n('سجى ناجي ابو طير'), 4, 'المطابقة الذكية');
assert.equal(n('سجى ناجي ابو طير', { smart: false }), 2, 'المطابقة الحرفية');
assert.equal(n('عايشه ابو سمره'), 2, 'اختلاف الكتابة');
assert.equal(search(people, 'سجى نادي ابو طير').suggestion, 'سجى ناجي ابو طير', 'هل تقصد');
assert.equal(n('401237958'), 1, 'رقم الهوية');
assert.equal(search(people, '').error, 'اكتب الاسم (جزء واحد على الأقل) أو رقم الهوية.');
assert.equal(search(people, '4012').error, 'رقم الهوية يتكون من 9 أرقام.');
assert.equal(formatId('401237958'), '401 237 958');
console.log('كل الاختبارات نجحت ✓');
