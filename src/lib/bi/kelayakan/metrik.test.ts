import test from 'node:test';
import assert from 'node:assert/strict';
import { diskontoBulanan, irrBulanan, irrTahunan, npv, paybackBulan, roiPct } from './metrik';

const dekat = (a: number | null, b: number, tol: number) => assert.ok(a !== null && Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('npv', () => dekat(npv([-1000, 300, 300, 300, 300], 0.1), -49.04, 0.01 + 0.0) );
test('diskontoBulanan(12)', () => dekat(diskontoBulanan(12), 0.009489, 1e-6));
test('irrBulanan', () => {
  dekat(irrBulanan([-1000, 500, 500, 500]), 0.2338, 1e-3);
  dekat(irrBulanan([-100, 110]), 0.1, 1e-6);
});
test('irr tanpa perubahan tanda adalah null', () => {
  assert.equal(irrBulanan([100, 100]), null);
  assert.equal(irrBulanan([-100, -100]), null);
  assert.equal(irrTahunan([100, 100]), null);
});
test('irrTahunan = (1+bulanan)^12 - 1', () => dekat(irrTahunan([-100, 110]), 1.1 ** 12 - 1, 1e-6));
test('paybackBulan diinterpolasi', () => {
  assert.equal(paybackBulan([-1000, 400, 400, 400]), 2.5);
  assert.equal(paybackBulan([-1000, 100]), null);
  assert.equal(paybackBulan([0, 0]), null);
});
test('roiPct', () => {
  assert.equal(roiPct([-1000, 600, 600]), 20);
  assert.equal(roiPct([100, 100]), null);
});
test('array kosong tidak menghasilkan NaN', () => {
  assert.equal(npv([], 0.1), 0);
  assert.equal(irrBulanan([]), null);
  assert.equal(paybackBulan([]), null);
  assert.equal(roiPct([]), null);
});

test('IRR tetap terdefinisi untuk horizon panjang (180 bulan)', () => {
  const arus = [-1e9, ...Array(179).fill(2e7)];
  const r = irrBulanan(arus);
  assert.ok(r !== null && Math.abs(npv(arus, r)) < 1);
});
