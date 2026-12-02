'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

function item(name, sku, price, qty, hsn, gstRate) {
  return { name, sku, price, qty, hsn, gstRate };
}

function checkBoth(order) {
  return {
    invoice: invoice.computeInvoiceFigures(order),
    pricing: pricing.computeTotals(order.items, order.coupon)
  };
}

function invoiceSummary(figures) {
  return {
    subtotal: figures.subtotal,
    discount: figures.discount,
    tax: figures.tax,
    cgst: figures.cgst,
    sgst: figures.sgst,
    total: figures.total,
    rows: figures.rows.map(({ hsn, qty, price, gstPercent, line, lineTax }) => ({
      hsn, qty, price, gstPercent, line, lineTax
    }))
  };
}

test('CURRENT BEHAVIOUR: #1001 mixed 5% and 12% items without a coupon', () => {
  const order = {
    id: 1001,
    coupon: '',
    items: [
      item('Rice', 'GRN-001', 300, 1, '1006', 5),
      item('Ghee', 'DRY-001', 310, 1, '0405', 12)
    ]
  };
  const { invoice: actual, pricing: checkout } = checkBoth(order);

  assert.deepEqual(invoiceSummary(actual), {
    subtotal: 610,
    discount: 0,
    tax: 52.2,
    cgst: 26.1,
    sgst: 26.1,
    total: 662.2,
    rows: [
      { hsn: '1006', qty: 1, price: 300, gstPercent: 5, line: 300, lineTax: 15 },
      { hsn: '0405', qty: 1, price: 310, gstPercent: 12, line: 310, lineTax: 37.2 }
    ]
  });
  assert.deepEqual(
    { subtotal: checkout.subtotal, discount: checkout.discount, tax: checkout.tax, total: checkout.total },
    { subtotal: 610, discount: 0, tax: 52.2, total: 662.2 }
  );
});

test('INVOICE MATCHES CHECKOUT: #1002 SAVE10 discount is applied before GST', () => {
  const order = {
    id: 1002,
    coupon: 'SAVE10',
    items: [
      item('Rice', 'GRN-001', 640, 1, '1006', 5),
      item('Sunflower oil', 'OIL-001', 190, 2, '1512', 5)
    ]
  };
  const { invoice: actual, pricing: checkout } = checkBoth(order);

  assert.deepEqual(invoiceSummary(actual), {
    subtotal: 1020,
    discount: 102,
    tax: 45.9,
    cgst: 22.95,
    sgst: 22.95,
    total: 963.9,
    rows: [
      { hsn: '1006', qty: 1, price: 640, gstPercent: 5, line: 640, lineTax: 28.8 },
      { hsn: '1512', qty: 2, price: 190, gstPercent: 5, line: 380, lineTax: 17.1 }
    ]
  });
  assert.deepEqual(
    { subtotal: checkout.subtotal, discount: checkout.discount, tax: checkout.tax, total: checkout.total },
    { subtotal: 1020, discount: 102, tax: 45.9, total: 963.9 }
  );
});

test('INVOICE MATCHES CHECKOUT: #1004 SAVE10 cap is applied before tax', () => {
  const order = {
    id: 1004,
    coupon: 'SAVE10',
    items: [item('Groundnut oil', 'OIL-002', 1120, 2, '1508', 5)]
  };
  const { invoice: actual, pricing: checkout } = checkBoth(order);

  assert.deepEqual(invoiceSummary(actual), {
    subtotal: 2240,
    discount: 150,
    tax: 104.5,
    cgst: 52.25,
    sgst: 52.25,
    total: 2194.5,
    rows: [
      { hsn: '1508', qty: 2, price: 1120, gstPercent: 5, line: 2240, lineTax: 104.5 }
    ]
  });
  assert.deepEqual(
    { subtotal: checkout.subtotal, discount: checkout.discount, tax: checkout.tax, total: checkout.total },
    { subtotal: 2240, discount: 150, tax: 104.5, total: 2194.5 }
  );
});

test('CURRENT BEHAVIOUR: #1008 all-18% items without a coupon agree with checkout', () => {
  const order = {
    id: 1008,
    coupon: '',
    items: [
      item('Packaged tea', 'BEV-001', 140, 1, '0902', 18),
      item('Sherbet concentrate', 'BEV-003', 180, 2, '2106', 18)
    ]
  };
  const { invoice: actual, pricing: checkout } = checkBoth(order);

  assert.deepEqual(invoiceSummary(actual), {
    subtotal: 500,
    discount: 0,
    tax: 90,
    cgst: 45,
    sgst: 45,
    total: 590,
    rows: [
      { hsn: '0902', qty: 1, price: 140, gstPercent: 18, line: 140, lineTax: 25.2 },
      { hsn: '2106', qty: 2, price: 180, gstPercent: 18, line: 360, lineTax: 64.8 }
    ]
  });
  assert.deepEqual(
    { subtotal: checkout.subtotal, discount: checkout.discount, tax: checkout.tax, total: checkout.total },
    { subtotal: 500, discount: 0, tax: 90, total: 590 }
  );
});

test('INVOICE MATCHES CHECKOUT: #1004 uses HSN GST and the SAVE10 cap before tax', () => {
  const order = {
    id: 1004,
    coupon: 'SAVE10',
    items: [item('Groundnut oil', 'OIL-002', 1120, 2, '1508')]
  };
  const { invoice: actual, pricing: checkout } = checkBoth(order);

  assert.deepEqual(invoiceSummary(actual), {
    subtotal: 2240,
    discount: 150,
    tax: 104.5,
    cgst: 52.25,
    sgst: 52.25,
    total: 2194.5,
    rows: [
      { hsn: '1508', qty: 2, price: 1120, gstPercent: 5, line: 2240, lineTax: 104.5 }
    ]
  });
  assert.equal(actual.rows[0].discount, 150);
  assert.equal(actual.rows[0].taxable, 2090);
  const html = invoice.render(order);
  assert.match(html, /<th class="r">Discount<\/th>/);
  assert.match(html, /<th class="r">Taxable<\/th>/);
  assert.match(html, /₹150\.00/);
  assert.match(html, /₹2090\.00/);
  assert.deepEqual(
    { subtotal: checkout.subtotal, discount: checkout.discount, tax: checkout.tax, total: checkout.total },
    { subtotal: 2240, discount: 150, tax: 104.5, total: 2194.5 }
  );
});
