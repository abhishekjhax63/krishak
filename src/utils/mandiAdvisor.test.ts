import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCommodity,
  commodityLabel,
  computeSellingEconomics,
  dedupeRecords,
  detectCommodity,
  normalizeDate,
  normalizeMandiRecord,
  quintalToKg,
  type MandiRecord,
} from './mandiAdvisor';

test('mandi: 1 quintal converts to exactly 100 kg', () => {
  assert.equal(quintalToKg(2400), 24);
  assert.equal(quintalToKg(1), 0.01);
  assert.equal(quintalToKg(0), 0);
});

test('mandi: normalizeDate handles AGMARKNET dd/mm/yyyy and rejects garbage', () => {
  assert.equal(normalizeDate('08/07/2026'), '2026-07-08');
  assert.equal(normalizeDate('2026-07-08'), '2026-07-08');
  assert.equal(normalizeDate('8-7-2026'), '2026-07-08');
  assert.equal(normalizeDate('not-a-date'), '');
});

test('mandi: normalizeMandiRecord drops malformed rows instead of inventing prices', () => {
  const good = normalizeMandiRecord({
    state: 'Bihar',
    district: 'Patna',
    market: 'Bihta',
    commodity: 'Wheat',
    variety: 'Lokwan',
    grade: 'FAQ',
    arrival_date: '08/07/2026',
    min_price: '2,300',
    max_price: '2,500',
    modal_price: '2,400',
  });
  assert.ok(good, 'a complete record must normalise');
  assert.equal(good?.modalPrice, 2400);
  assert.equal(good?.minPrice, 2300);
  assert.equal(good?.maxPrice, 2500);
  assert.equal(good?.arrivalDate, '2026-07-08');
  assert.equal(good?.category, 'cereals');

  // Missing market / commodity / state → dropped.
  assert.equal(normalizeMandiRecord({ commodity: 'Wheat', state: 'Bihar', modal_price: '2400' }), null);
  // Zero / unusable modal price → dropped (never show ₹0).
  assert.equal(
    normalizeMandiRecord({ state: 'Bihar', district: 'Patna', market: 'Bihta', commodity: 'Wheat', modal_price: '0' }),
    null,
  );
  assert.equal(
    normalizeMandiRecord({ state: 'Bihar', district: 'Patna', market: 'Bihta', commodity: 'Wheat', modal_price: '' }),
    null,
  );
});

test('mandi: dedupeRecords collapses repeated upstream rows and keeps the newest date', () => {
  const base: MandiRecord = {
    id: 'bihar|patna|bihta|wheat|lokwan|faq|2026-07-08',
    state: 'Bihar',
    district: 'Patna',
    market: 'Bihta',
    commodity: 'Wheat',
    variety: 'Lokwan',
    grade: 'FAQ',
    arrivalDate: '2026-07-08',
    minPrice: 2300,
    maxPrice: 2500,
    modalPrice: 2400,
    category: 'cereals',
  };
  // Same composite id → an upstream repeat of the same market/commodity/date row.
  const dup: MandiRecord = { ...base };
  // Same id but a newer reporting date must win.
  const newer: MandiRecord = { ...base, arrivalDate: '2026-07-09', modalPrice: 2450 };
  const other: MandiRecord = { ...base, id: 'bihar|patna|bihta|paddy|faq|2026-07-08', commodity: 'Paddy' };
  const result = dedupeRecords([base, dup, newer, other]);
  assert.equal(result.length, 2);
  const wheat = result.find((r) => r.commodity === 'Wheat');
  assert.equal(wheat?.arrivalDate, '2026-07-09');
  assert.equal(wheat?.modalPrice, 2450);
});

test('mandi: classifyCommodity maps real AGMARKNET names to the right category', () => {
  assert.equal(classifyCommodity('Potato'), 'vegetables');
  assert.equal(classifyCommodity('Tomato'), 'vegetables');
  assert.equal(classifyCommodity('Wheat'), 'cereals');
  assert.equal(classifyCommodity('Paddy(Dhan)'), 'cereals');
  assert.equal(classifyCommodity('Mango'), 'fruits');
  assert.equal(classifyCommodity('Arhar (Tur/Red Gram)(Whole)'), 'pulses');
  assert.equal(classifyCommodity('Groundnut'), 'oilseeds');
  assert.equal(classifyCommodity('Dry Chillies'), 'spices');
  assert.equal(classifyCommodity('Some Unknown Thing'), 'other');
});

test('mandi: commodityLabel localises to Devanagari for Hindi and passes through English', () => {
  assert.equal(commodityLabel('Wheat', 'hi'), 'गेहूँ');
  assert.equal(commodityLabel('Paddy(Dhan)', 'hi'), 'धान');
  assert.equal(commodityLabel('Potato', 'hi'), 'आलू');
  assert.equal(commodityLabel('Wheat', 'en'), 'Wheat');
  assert.equal(commodityLabel('Unmapped Crop', 'hi'), 'Unmapped Crop');
});

test('mandi: detectCommodity resolves Hindi and English farmer questions', () => {
  assert.equal(detectCommodity('आज गेहूं का भाव क्या है?'), 'wheat');
  assert.equal(detectCommodity('मेरे पास 20 क्विंटल धान है, कहां बेचना फायदेमंद होगा?'), 'paddy');
  assert.equal(detectCommodity('Compare wheat prices across available Bihar markets.'), 'wheat');
  assert.equal(detectCommodity('aloo ka rate'), 'potato');
  assert.equal(detectCommodity('what is the weather today'), null);
});

test('mandi: computeSellingEconomics follows the mandated formulas exactly', () => {
  // Gross  = 20 qtl × ₹2,400 = ₹48,000
  // Fees   = 2% of 48,000 = ₹960
  // Total  = transport 1,200 + loading 300 + fees 960 + storage 0 + other 0 = ₹2,460
  // Net    = 48,000 − 2,460 = ₹45,540
  // Profit = 45,540 − 30,000 = ₹15,540
  const r = computeSellingEconomics({
    quantityQuintals: 20,
    modalPrice: 2400,
    cultivationCost: 30000,
    transportCost: 1200,
    loadingCost: 300,
    marketFeePercent: 2,
  });
  assert.equal(r.grossRevenue, 48000);
  assert.equal(r.marketFee, 960);
  assert.equal(r.totalSellingExpenses, 2460);
  assert.equal(r.netRevenue, 45540);
  assert.equal(r.estimatedProfit, 15540);
});

test('mandi: computeSellingEconomics returns null profit when cultivation cost is unknown', () => {
  const r = computeSellingEconomics({ quantityQuintals: 10, modalPrice: 2000, transportCost: 500 });
  assert.equal(r.grossRevenue, 20000);
  assert.equal(r.netRevenue, 19500);
  assert.equal(r.estimatedProfit, null);
});

test('mandi: computeSellingEconomics ranks a nearer cheaper market above a distant higher price', () => {
  const quantity = 20;
  // Market A: higher price, but heavy freight.
  const a = computeSellingEconomics({ quantityQuintals: quantity, modalPrice: 2450, transportCost: 2600, marketFeePercent: 2 });
  // Market B: slightly lower price, cheap freight.
  const b = computeSellingEconomics({ quantityQuintals: quantity, modalPrice: 2400, transportCost: 600, marketFeePercent: 2 });
  assert.ok(
    (b.netRevenue ?? 0) > (a.netRevenue ?? 0),
    'ranking must be by net revenue, not headline price alone',
  );
});
