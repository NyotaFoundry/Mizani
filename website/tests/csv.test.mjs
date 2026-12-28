import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLedgerFile } from '../src/app/services/finance-csv.ts';

const header = 'date,type,amount,currency,fee,category';
const file = text => new File([text], 'synthetic.csv', { type: 'text/csv' });

test('keeps separate currencies, fees and quoted labels without converting via floating point', async () => {
  const ledger = await readLedgerFile(file([
    header,
    '2024-02-29,EXPENSE,3500,UGX,500,"Fare, city"',
    '2024-03-02,INCOME,102.33,KES,0.33,Work',
    '2024-03-01,ADJUSTMENT,-100,UGX,0,',
  ].join('\r\n')));
  assert.deepEqual(ledger.currencies, ['KES', 'UGX']);
  assert.deepEqual(ledger.rows.map(row => [row.amountMinor, row.feeMinor]), [[3500n,500n],[10233n,33n],[-100n,0n]]);
  assert.equal(ledger.rows[0].category, 'Fare, city');
  assert.equal(ledger.lastDate, '2024-03-02');
});

test('rejects invalid dates, zero expenses, negative fees, excess precision and overflowing amounts', async () => {
  const ledger = await readLedgerFile(file([
    header,
    '2026-02-29,INCOME,10,KES,0,Work',
    '2026-02-28,EXPENSE,0,UGX,0,Transport',
    '2026-02-28,EXPENSE,10,UGX,-1,Transport',
    '2026-02-28,TRANSFER,1.01,UGX,0,',
    '2026-02-28,INCOME,9223372036854775808,UGX,0,Work',
    '2026-02-28,REFUND,33.50,KES,1.00,Fare',
  ].join('\n')));
  assert.equal(ledger.quality.rejectedRows, 5);
  assert.equal(ledger.rows.length, 1);
  assert.equal(ledger.rows[0].amountMinor, 3350n);
});

test('fails closed on broken headers, oversized rows, bad encoding and unfinished quotes', async () => {
  await assert.rejects(readLedgerFile(file(header + ',amount')), /duplicate/);
  await assert.rejects(readLedgerFile(file(header + '\n' + ','.repeat(200))), /Too many columns/);
  await assert.rejects(readLedgerFile(file(new Uint8Array([255]))), /UTF-8/);
  await assert.rejects(readLedgerFile(file(header + '\n"broken')), /quoted value/);
});
