import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const source = await readFile(new URL('../pdf.js', import.meta.url), 'utf8');
const numberedLines = (prefix, count) =>
 Array.from({ length: count }, (_, i) => prefix + String(i + 1).padStart(2, '0')).join('\n');

async function render({ description = 'Design work', senderAddress = '', customerAddress = '', secondItem = false } = {}) {
 const pages = [];
 const window = {};
 const document = {
  createElement(tag) {
   assert.equal(tag, 'canvas');
   const draws = [];
   pages.push(draws);
   return {
    getContext: () => ({ scale() {}, fillRect() {}, measureText: s => ({ width: s.length * 8 }),
     fillText: (text, x, y) => draws.push({ text, x, y }) }),
    toBlob: emit => emit(new Blob(['test canvas'])),
   };
  },
 };
 vm.runInNewContext(source, { window, document, Blob, TextEncoder, Uint8Array, setTimeout });
 const items = [{ description, qty: '1', rate: '100' }];
 if (secondItem) items.push({ description: 'Second item', qty: '2', rate: '50' });
 const blob = await window.makeInvoicePDF({
  number: 'SF/11/12/00001', date: '2026-12-11', sender: { name: 'Sender', address: senderAddress },
  customer: { name: 'Customer', address: customerAddress }, items, notes: '',
 }, { currency: n => 'INR ' + (n / 100).toFixed(2), displayDate: d => d, rowsFor: d => d.items,
  cents: i => Number(i.qty) * Number(i.rate) * 100, total: () => (secondItem ? 20000 : 10000) });
 assert.equal(blob.type, 'application/pdf');
 assert.match(await blob.text(), new RegExp('/Count ' + pages.length + ' /Kids'));
 return pages;
}

function assertLines(pages, lines) {
 for (const line of lines.split('\n')) {
  const draws = pages.flat().filter(d => d.text === line);
  assert.equal(draws.length, 1, line + ' must be rendered exactly once');
  assert.ok(draws[0].y <= 1030, line + ' must be above the footer');
 }
}

test('ordinary invoices still fit on one page', async () => {
 const pages = await render();
 assert.equal(pages.length, 1);
 assertLines(pages, 'Design work');
});

test('long work descriptions flow across pages with the row prices printed once', async () => {
 const description = numberedLines('W', 60);
 assert.ok(description.length <= 320);
 const pages = await render({ description, secondItem: true });
 assert.ok(pages.length > 1);
 assertLines(pages, description + '\nSecond item');
 assert.equal(pages.flat().filter(d => d.text === 'INR 100.00' && d.x === 731).length, 2);
 for (const page of pages.filter(p => p.some(d => /^W\d{2}$/.test(d.text)))) {
  assert.ok(page.some(d => d.text === 'WORK DESCRIPTION'));
 }
});

test('long billing addresses flow across pages before work items', async () => {
 const senderAddress = numberedLines('S', 60);
 const customerAddress = numberedLines('C', 48);
 const pages = await render({ senderAddress, customerAddress });
 assert.ok(pages.length > 1);
 assertLines(pages, senderAddress + '\n' + customerAddress + '\nDesign work');
 const draws = pages.flat().map(d => d.text);
 assert.ok(draws.indexOf('S60') < draws.indexOf('Design work'));
 assert.ok(draws.indexOf('C48') < draws.indexOf('Design work'));
});
