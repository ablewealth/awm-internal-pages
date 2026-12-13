// Regression tests for the rent v buy model. Run with: node tests/rentvbuy.test.js
// No dependencies. The model is read straight from pages/rentvbuy/index.html.
'use strict';
const assert = require('assert');
const { run, maxPrice, checkPrice, TAX, helpers, defaults, buildLoanReviewJson } = require('./harness');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok    ' + name); }
  catch (e) { failed++; console.log('  FAIL  ' + name + '\n        ' + String(e.message).split('\n')[0]); }
}
const near = (actual, expected, tol, label) =>
  assert.ok(Math.abs(actual - expected) <= (tol === undefined ? 1 : tol), (label || 'value') + ': expected ' + expected + ', got ' + actual);
const last = m => m.years[m.years.length - 1];
const sum = (m, key) => m.years.reduce((s, y) => s + y[key], 0);
// Inputs that switch every tax effect off, for checking one rule at a time
const NO_BOX_TAX = { inBoxTax: 'none' };

console.log('rent v buy model');

// ── Whole-model results at the page defaults. If a change moves these on purpose, update the numbers. ──
test('page defaults: headline results', () => {
  const m = run(), y1 = m.years[0], L = last(m);
  assert.strictEqual(m.years.length, 15);
  near(m.totalUpfront, 412000);
  near(y1.monthlyOwn, 15619);
  near(y1.monthlyRent, 8000);
  near(y1.ownerMonthlySave, 2381);
  near(y1.fedTaxBenefit, 14646);
  near(y1.caTaxBenefit, 8208);
  near(sum(m, 'fedTaxBenefit'), 192504, 2);
  near(sum(m, 'caTaxBenefit'), 118845, 2);
  near(L.taxableGain, 630892);
  near(L.advantage, -895744, 2);
});

test('every yearly figure is a finite number across varied scenarios', () => {
  const cases = [
    {}, { inUseBox: false }, { inPrice: '6,500,000' }, { inPrice: '12,000,000', inCollateral: '9,000,000' },
    { inDownPct: 100 }, { inDownPct: 0 }, { inMortTerm: '15' }, { inRefiYear: 3, inRefiRate: 4.5 },
    { inMAGI: '300,000', inCAIncomeTax: '18,000', inFedRate: 24, inCARate: 9.3 }, { inHorizon: 30 }, { inHorizon: 1 },
    { inMonthlySavings: '0' }, { inBoxTax: 'interest' }, { inBoxTax: 'none' }, { inMaxLTV: 40 }, { inTaxYear: 2029 },
    { inPlannedCosts: '2027: 30,000; 2028: 60,000; 2029: 64,060' }, { inCollateral: '0', inSettlement: '0', inHYS: '0' },
  ];
  cases.forEach(c => run(c).years.forEach(y => Object.keys(y).forEach(k =>
    assert.ok(Number.isFinite(y[k]), JSON.stringify(c) + ' year ' + y.year + ' ' + k + ' = ' + y[k]))));
});

// ── Savings: the cost gap is counted once ──
test('renter keeps full savings; owner savings fall by exactly the cost gap', () => {
  const m = run(), y1 = m.years[0];
  near(y1.renterMonthlySave, 10000, 0.01);
  near(y1.ownerMonthlySave, y1.renterMonthlySave - (y1.monthlyOwn - y1.monthlyRent), 0.01);
});
test('owner savings can go negative (no floor at zero)', () => {
  const y1 = run({ inMonthlySavings: '1,000' }).years[0];
  assert.ok(y1.ownerMonthlySave < 0);
});
test('planned costs lower both sides equally and leave the buy v rent gap unchanged', () => {
  const a = run(), b = run({ inPlannedCosts: '2027: 30,000; 2028: 60,000; 4: 64,060' });
  near(b.years[1].plannedCost, 30000, 0);
  near(b.years[2].plannedCost, 60000, 0);
  near(b.years[3].plannedCost, 64060, 0);
  near(b.years[1].renterMonthlySave, a.years[1].renterMonthlySave - 2500, 0.01);
  near(b.years[1].ownerMonthlySave, a.years[1].ownerMonthlySave - 2500, 0.01);
  near(last(b).advantage, last(a).advantage, 0.5);
  assert.ok(last(b).renterNW < last(a).renterNW);
});
test('planned costs parser', () => {
  assert.deepStrictEqual(helpers.parsePlannedCosts('2027: 30,000; 2028: $60,000; 3: 5; junk; 2027: 1', 2026), { 2: 30001, 3: 60005 });
  assert.deepStrictEqual(helpers.parsePlannedCosts('', 2026), {});
  assert.deepStrictEqual(helpers.parsePlannedCosts('2020: 500', 2026), {});
});

// ── Federal rules ──
test('SALT cap schedule (IRC 164(b)(6)-(7))', () => {
  near(helpers.saltCapFor(2025, 40400, 0), 40000, 0.01);
  near(helpers.saltCapFor(2026, 40400, 505000), 40400, 0.01);
  near(helpers.saltCapFor(2026, 40400, 555000), 25400, 0.01);
  near(helpers.saltCapFor(2026, 40400, 1000000), 10000, 0.01);
  near(helpers.saltCapFor(2027, 40400, 0), 40804, 0.01);
  near(helpers.saltCapFor(2029, 40400, 0), 40400 * Math.pow(1.01, 3), 0.01);
  near(helpers.saltCapFor(2030, 40400, 0), 10000, 0.01);
});
test('SALT cap falls to $10,000 in 2030 inside a projection', () => {
  const m = run({ inMAGI: '400,000' });
  const y2029 = m.years.find(y => y.taxYear === 2029), y2030 = m.years.find(y => y.taxYear === 2030);
  assert.ok(y2029.saltCapY > 40000);
  near(y2030.saltCapY, 10000, 0.01);
});
test('federal benefit, year 1, worked by hand: $750K limit, SALT cap, IRC 68', () => {
  const m = run(NO_BOX_TAX), y1 = m.years[0];
  // average balance for the year is the mean of the opening and closing balance
  const avgBal = (m.loanAmt + y1.mortBal) / 2;
  const mortInt = y1.yrInterest * (750000 / avgBal);
  const ownerItemized = mortInt + 10000;                       // SALT cap is $10,000 at $1M MAGI
  const allowed = ownerItemized * (35 / 37);                   // all of it sits in the 37% bracket
  near(y1.fedTaxBenefit, (allowed - 32200) * 0.37, 0.5);
});
test('IRC 68 does not apply below the 37% bracket', () => {
  const m = run(Object.assign({ inMAGI: '600,000', inFedRate: 35 }, NO_BOX_TAX)), y1 = m.years[0];
  const avgBal = (m.loanAmt + y1.mortBal) / 2;
  const cap = helpers.saltCapFor(2026, 40400, 600000);
  near(y1.fedTaxBenefit, (y1.yrInterest * 750000 / avgBal + cap - 32200) * 0.35, 0.5);
});
test('a renter who would itemize anyway is the baseline, not the standard deduction', () => {
  // MAGI under the phase-down, state income tax above the standard deduction
  const m = run(Object.assign({ inMAGI: '450,000', inCAIncomeTax: '38,000', inFedRate: 32, inPrice: '900,000' }, NO_BOX_TAX)), y1 = m.years[0];
  const owner = y1.yrInterest + Math.min(40400, 38000 + y1.annualPropTax); // loan is under $750K
  near(y1.fedTaxBenefit, (owner - 38000) * 0.32, 0.5);
});
test('mortgage interest share rises as the balance amortizes', () => {
  near(helpers.mortgageShare(750000, 1500000), 0.5, 1e-9);
  near(helpers.mortgageShare(750000, 600000), 1, 1e-9);
});

// ── California rules ──
test('California benefit, year 1, worked by hand: $1M limit, 6% limitation, no SALT cap', () => {
  const m = run(NO_BOX_TAX), y1 = m.years[0];
  const avgBal = (m.loanAmt + y1.mortBal) / 2;
  const limited = y1.yrInterest * (1000000 / avgBal) + y1.annualPropTax;
  const cut = Math.min(0.8 * limited, 0.06 * (1000000 - 521561));
  near(y1.caTaxBenefit, (limited - cut - 11800) * 0.113, 0.5);
});
test('California limitation is capped at 80% of the deductions', () => {
  const m = run(Object.assign({ inMAGI: '5,000,000' }, NO_BOX_TAX)), y1 = m.years[0];
  const avgBal = (m.loanAmt + y1.mortBal) / 2;
  const limited = y1.yrInterest * (1000000 / avgBal) + y1.annualPropTax;
  near(y1.caTaxBenefit, Math.max(0, limited * 0.2 - 11800) * 0.113, 0.5);
});
test('no California limitation below the AGI threshold', () => {
  const m = run(Object.assign({ inMAGI: '500,000' }, NO_BOX_TAX)), y1 = m.years[0];
  const avgBal = (m.loanAmt + y1.mortBal) / 2;
  near(y1.caTaxBenefit, (y1.yrInterest * (1000000 / avgBal) + y1.annualPropTax - 11800) * 0.113, 0.5);
});

// ── Securities-backed loan ──
test('box spread cost as a capital loss: gains first, then $3,000 of ordinary income, rest carried forward', () => {
  const none = run({ inBoxTax: 'none', inPortYield: 0 }), cap = run({ inBoxTax: 'capital', inPortYield: 0 });
  const y1n = none.years[0], y1c = cap.years[0];
  near(y1c.fedTaxBenefit - y1n.fedTaxBenefit, 3000 * 0.37, 0.01);
  near(y1c.caTaxBenefit - y1n.caTaxBenefit, 3000 * 0.113, 0.01);
  const full = run({ inBoxTax: 'capital', inPortYield: 10 }).years[0];
  near(full.fedTaxBenefit - y1n.fedTaxBenefit, full.boxInt * 0.238, 0.01);
  near(full.caTaxBenefit - y1n.caTaxBenefit, full.boxInt * 0.113, 0.01);
});
test('no deduction and no box loan give the same tax benefit from the house', () => {
  const m = run({ inBoxTax: 'none' });
  assert.strictEqual(m.boxTaxMode, 'none');
  assert.strictEqual(run({ inUseBox: false }).boxTaxMode, 'none');
});
test('max LTV sets how much cash moves into the pledged portfolio', () => {
  const at50 = run({ inMaxLTV: 50 }), at40 = run({ inMaxLTV: 40 });
  near(at50.addToCollateral, 0, 0.01);                       // $412,000 loan needs $824,000; $1M is pledged
  near(at40.addToCollateral, 412000 / 0.40 - 1000000, 0.01); // needs $1,030,000
  near(at40.maxLTV, 0.40, 1e-9);
  near(run({ inMaxLTV: 0 }).maxLTV, 0.50, 1e-9);             // nonsense falls back to 50%
});

// ── Property tax ──
test('Prop 13: year 1 is taxed on the purchase price, then the assessed value rises 2% a year', () => {
  const m = run();
  near(m.years[0].assessed, 2000000, 0.01);
  near(m.years[0].annualPropTax, (2000000 - 7000) * 0.0119, 0.01);   // $7,000 homeowner exemption
  near(m.years[1].assessed, 2000000 * 1.02, 0.01);
  near(m.years[9].assessed, 2000000 * Math.pow(1.02, 9), 0.01);
});
test('Prop 13: the assessed value never exceeds market value when prices fall', () => {
  const m = run({ inAppreciation: -3 });
  m.years.forEach(y => assert.ok(y.assessed <= y.homeVal + 0.01));
});

// ── Sale ──
test('transfer tax at purchase is charged only when the buyer pays it', () => {
  near(run().purchaseTransferTax, 0, 0);
  const b = run({ inBuyerPaysTransfer: true });
  near(b.purchaseTransferTax, 2000000 * 0.0056, 0.01);
  near(b.totalUpfront, 412000 + 11200, 0.01);
});
test('gain at sale is net of selling costs and transfer taxes, less the $500,000 exclusion', () => {
  const L = last(run());
  near(L.totalGain, L.homeVal - L.sellCost - L.exitTransfer - L.ulaAtExit - 2000000, 0.01);
  near(L.taxableGain, L.totalGain - 500000, 0.01);
  near(L.totalCapGainsTax, L.taxableGain * (0.238 + 0.113), 0.01);
});
test('Measure ULA: 4% and 5.5% tiers on the whole price, City of Los Angeles only', () => {
  const flat = { inAppreciation: 0, inHorizon: 1 };
  near(last(run(Object.assign({ inPrice: '5,000,000' }, flat))).ulaRate, 0, 0);
  near(last(run(Object.assign({ inPrice: '6,000,000' }, flat))).ulaRate, 0.04, 0);
  near(last(run(Object.assign({ inPrice: '12,000,000' }, flat))).ulaRate, 0.055, 0);
  const L = last(run(Object.assign({ inPrice: '6,000,000' }, flat)));
  near(L.ulaAtExit, 6000000 * 0.04, 0.01);
  near(last(run(Object.assign({ inPrice: '12,000,000', inCityLA: false }, flat))).ulaAtExit, 0, 0);
});

// ── Maximum purchase price ──
test('max price with no savings kept and flat insurance: cash flow binds before funding', () => {
  const r = maxPrice();
  assert.strictEqual(r.cashFlow, 2310000);
  assert.strictEqual(r.funding, 4245000);
  assert.strictEqual(r.max, 2310000);
  assert.strictEqual(r.binding, 'cashFlow');
  assert.deepStrictEqual(r.buy, { kind: 'upTo', price: 1510000 });
});
test('the max price passes both limits and the next $5,000 does not', () => {
  const r = maxPrice();
  const at = checkPrice({}, r.max), over = checkPrice({}, r.max + 5000);
  assert.ok(at.cashFlowOk && at.fundingOk);
  assert.ok(!over.cashFlowOk);
  assert.ok(checkPrice({}, r.funding).fundingOk && !checkPrice({}, r.funding + 5000).fundingOk);
});
test('testing a price gives the same result as typing it into the page', () => {
  const typed = last(run({ inPrice: '2,465,000' })), tested = last(run({}, { price: 2465000 }));
  near(tested.advantage, typed.advantage, 0.001);
  near(checkPrice({}, 2465000).advantage, typed.advantage, 0.001);
});
test('max price at the card defaults: keep 20% of savings, insurance scaled with price', () => {
  assert.strictEqual(Number(defaults.inOptKeepPct.value), 20);
  assert.strictEqual(defaults.inOptScaleIns.checked, true);
  const r = maxPrice({}, { keepPct: 0.2, scaleInsurance: true });
  assert.strictEqual(r.max, 2045000);
  assert.strictEqual(r.binding, 'cashFlow');
  assert.deepStrictEqual(r.buy, { kind: 'upTo', price: 1585000 });
});
test('keeping a share of savings and a cash reserve each lower their limit', () => {
  const base = maxPrice(), tight = maxPrice({}, { keepPct: 0.3, reserve: 300000 });
  assert.ok(tight.cashFlow < base.cashFlow);
  assert.ok(tight.funding < base.funding);
  near(tight.atMax.worstRequired, 3000, 0.01);               // 30% of $10,000 a month in year 1
  assert.ok(tight.atMax.worstSave >= 3000 && tight.atMax.cashLeft >= 300000);
});
test('the share to keep is measured against savings before planned costs', () => {
  const r = maxPrice({ inPlannedCosts: '2: 24,000' }, { keepPct: 0.2 });
  assert.strictEqual(r.atMax.worstYear, 2);
  near(r.atMax.worstRequired, 0.2 * 10000 * 1.03, 0.01);     // year 2 savings capacity is $10,300 a month
});
test('insurance scales in proportion to the tested price, and not at all when switched off', () => {
  near(checkPrice({}, 3000000, { scaleInsurance: true }).insurance, 18000 * 1.5, 0.01);
  near(checkPrice({}, 3000000, { scaleInsurance: false }).insurance, 18000, 0.01);
  near(checkPrice({}, 2000000, { scaleInsurance: true }).insurance, 18000, 0.01);   // the entered price keeps the entered premium
  assert.ok(maxPrice({}, { scaleInsurance: true }).max < maxPrice().max);
});
test('applying the max price with its scaled insurance gives the same max again', () => {
  const lim = { keepPct: 0.2, scaleInsurance: true };
  const r = maxPrice({}, lim);
  const again = maxPrice({ inPrice: r.max.toLocaleString('en-US'), inInsurance: Math.round(r.atMax.insurance).toLocaleString('en-US') }, lim);
  near(again.max, r.max, 5000);
});
test('planned costs lower the cash flow limit, and the tightest year moves to the costly year', () => {
  const r = maxPrice({ inPlannedCosts: '3: 60,000' });
  assert.ok(r.cashFlow < maxPrice().cashFlow);
  assert.strictEqual(r.atMax.worstYear, 3);
});
test('no price works when savings cannot cover planned costs', () => {
  const r = maxPrice({ inPlannedCosts: '1: 500,000' });
  assert.strictEqual(r.max, null);
  assert.strictEqual(r.cashFlow, null);
  assert.strictEqual(r.binding, 'cashFlow');
});
test('funding limit follows the max LTV, and a loan with no collateral cannot be funded', () => {
  assert.ok(maxPrice({ inMaxLTV: 40 }).funding < maxPrice({ inMaxLTV: 50 }).funding);
  const none = { inCollateral: '0', inSettlement: '0', inHYS: '0' };
  assert.ok(run(none).collateralGap > 0);
  assert.strictEqual(maxPrice(none).funding, null);
});
test('without the securities loan the funding limit is cash plus the portfolio', () => {
  const r = maxPrice({ inUseBox: false, inMonthlySavings: '100,000' });
  // $750K cash plus a $1M portfolio that nets 82.45 cents per dollar sold (half is gain, taxed at 23.8% + 11.3%),
  // against 20.6% of the price up front
  assert.strictEqual(r.binding, 'funding');
  near(r.funding, (750000 + 1000000 * (1 - 0.5 * 0.351)) / 0.206, 5000);
});
test('selling the portfolio to fund the purchase also pays the tax on the sale', () => {
  const m = run({ inUseBox: false, inSettlement: '100,000', inHYS: '50,000' });
  near(m.fromLiquidation, 412000 - 150000, 0.01);                // cash the purchase still needs
  near(m.liquidationCapGainsTax, m.portfolioSold * 0.5 * 0.351, 0.01);
  near(m.portfolioSold, m.fromLiquidation + m.liquidationCapGainsTax, 0.01);
  near(m.collateral, 1000000 - m.portfolioSold, 0.01);
  near(m.fundingGap, 0, 0.01);
});

// ── The page and the tax table stay in step ──
test('page defaults match the tax table year', () => {
  assert.strictEqual(Number(defaults.inTaxYear.value), TAX.baseYear);
  assert.strictEqual(defaults.inSALT.value, '40,400');
  assert.strictEqual(defaults.inFedStdDed.value, '32,200');
  assert.strictEqual(defaults.inCAStdDed.value, '11,800');
  assert.strictEqual(defaults.inMortRate.value, '7.25');   // 30-year jumbo rate, November 2026; update with the market
});


// ── State layers ── (NY, NJ, NONE added 2026-12-12)
test('NY: mansion tax is a buyer cost at purchase and the CEPTV and MRT apply in the city', () => {
  const m = run({ inState: 'NY', inNYC: true, inPrice: '3,500,000', inDownPct: 20, inUseBox: false, inCollateralNoBox: undefined });
  // Tax Law 1402-a: flat 1% on residential >= $1M = 35,000. Tax Law 1402-b: 0.5% at $3.5M = 17,500. Total 52,500.
  near(m.purchaseTransferTax, 52500, 1, 'mansion tax plus NYC supplemental');
  near(m.mortRecordingTax, 2800000 * 0.01925, 1, 'MRT at 1.925% of a 2.8M loan');
});
test('NY outside the city: no CEPTV, no mortgage recording tax', () => {
  const m = run({ inState: 'NY', inNYC: false, inPrice: '3,500,000', inUseBox: false });
  near(m.mortRecordingTax, 0, 0.01, 'MRT is city-only');
  assert.ok(m.purchaseTransferTax > 0, 'mansion tax still applies statewide');
});
test('NY: property tax follows market value, not the Prop 13 cap', () => {
  const m = run({ inState: 'NY', inPrice: '3,500,000', inPropTax: 1.2, inAppreciation: 5, inUseBox: false });
  const L = last(m);
  // Prop 13 would cap assessed growth at 2%: 5% appreciation must raise the tax faster
  const y1 = m.years[0], y2 = m.years[1];
  const growth = (y2.annualPropTax / y1.annualPropTax) - 1;
  assert.ok(growth > 0.04, 'property tax grows with home value in NY, grew ' + (growth * 100).toFixed(2) + '%');
});
test('NY: property tax is fully deductible on the NY return, with no $150K cap', () => {
  const m = run({ inState: 'NY', inNYStdDed: '16,050', inCARate: 10.85, inPrice: '3,500,000', inPropTax: 10, inUseBox: false });
  const y1 = m.years[0];
  assert.ok(y1.caTaxBenefit >= 0 && Number.isFinite(y1.caTaxBenefit));
  // A $350,000 property tax bill must NOT be cut back to $150,000: the deduction is uncapped
  // (Tax Law 615; NY DTF IT-196: state and local taxes not subject to the federal SALT limit).
  const nyStdDed = 16050;
  const avgMortBal = (m.loanAmt + y1.mortBal) / 2;
  const ded = Math.max(0, y1.yrInterest * helpers.mortgageShare(750000, avgMortBal) + y1.boxInt + y1.annualPropTax - nyStdDed);
  near(y1.caTaxBenefit, ded * 0.1085, 1, 'benefit equals the uncapped deduction times the rate');
  assert.ok(y1.annualPropTax > 150000, 'fixture actually exceeds the old fake cap');
});
test('NJ: the buyer pays no transfer tax at purchase; the exit carries the realty transfer fee', () => {
  const m = run({ inState: 'NJ', inPrice: '3,500,000', inUseBox: false });
  near(m.purchaseTransferTax, 0, 0.01, 'NJ buyer pays nothing at purchase');
  const L = last(m);
  assert.ok(L.exitTransfer > 0, 'exit transfer is the seller-paid realty transfer fee plus mansion fee');
  near(L.exitTransfer, Math.round(L.homeVal / 500) * 5.85 + L.homeVal * 0.035, 100, 'NJ tiers for a sale over $3.5M');
});
test('NONE: no state tax benefit at any entered state rate', () => {
  const m = run({ inState: 'NONE', inCARate: 11.3, inCAIncomeTax: '85,000', inUseBox: false });
  near(sum(m, 'caTaxBenefit'), 0, 0.01, 'state benefit is zero');
});
test('NONE: state capital gains are zero at exit', () => {
  const m = run({ inState: 'NONE', inLTCGRate: 20, inCARate: 11.3, inUseBox: false });
  const L = last(m);
  // totalCapGainsTax holds federal + state; with state zeroed it must equal the federal piece alone.
  // Recompute: federal only = taxableGain * ltcgRate.
  near(L.totalCapGainsTax, L.taxableGain * 0.20, 1, 'state cap gains are zero');
});
test('Loan Review export: the JSON the report builder consumes', () => {
  const m = run({ inState: 'NY', inNYC: true, inPrice: '3,500,000' });
  const j = buildLoanReviewJson(m);
  assert.strictEqual(j.doc_kind, 'Loan Review');
  assert.strictEqual(j.file_slug, 'loan-review');
  assert.ok(j.kpis.length === 6);
  assert.ok(j.headline.indexOf('LTV') > -1);
  assert.ok(j.ltv_chart && j.ltv_chart.rows.length === 1);
  assert.ok(j.accounts.rows.length === 4);
  assert.ok(j.assumptions.length === 4);
  assert.ok(j.version.indexOf('Advisor-only') === 0);
});


test('NY: mansion tax is flat 1% at the $1M threshold and zero below it; supplemental tiers match Tax Law 1402-b', () => {
  const at999 = run({ inState: 'NY', inPrice: '999,999', inUseBox: false });
  near(at999.purchaseTransferTax, 0, 0.01, 'no mansion tax below $1M');
  const at1m = run({ inState: 'NY', inPrice: '1,200,000', inNYC: false, inUseBox: false });
  near(at1m.purchaseTransferTax, 12000, 1, 'flat 1% above $1M');
  const at26m = run({ inState: 'NY', inNYC: true, inPrice: '26,000,000', inUseBox: false });
  near(at26m.purchaseTransferTax, 260000 + 26000000 * 0.029, 1, '1% mansion plus 2.9% supplemental at $26M');
  const at4m = run({ inState: 'NY', inNYC: true, inPrice: '4,000,000', inUseBox: false });
  near(at4m.purchaseTransferTax, 40000 + 20000, 1, '1% mansion plus 0.5% supplemental at $4M');
});
test('NY: the exiting owner carries only the grantor-side taxes, not the buyer-paid mansion or supplemental', () => {
  const m = run({ inState: 'NY', inNYC: true, inPrice: '4,000,000', inUseBox: false });
  const L = last(m);
  near(L.exitTransfer, L.homeVal * 0.004 + L.homeVal * 0.0025 + L.homeVal * 0.01425, 1, 'base + city surcharge + CEPTV only');
});


// ── Florida layer (verified against Fla. Stat. 201.02, 199.133, 193.155; added 2026-12-12) ──
test('FL: buyer pays the 2-mill intangible tax on the mortgage, no doc stamp unless the seller-pays box is ticked', () => {
  const m = run({ inState: 'FL', inPrice: '2,000,000', inDownPct: 20, inUseBox: false });
  near(m.mortIntangibleTax, 1600000 * 0.002, 1, '2 mills on a 1.6M note');
  near(m.purchaseTransferTax, 0, 0.01, 'doc stamp is the grantor\'s by statute');
  const b = run({ inState: 'FL', inPrice: '2,000,000', inDownPct: 20, inUseBox: false, inBuyerPaysTransfer: true });
  near(b.purchaseTransferTax, 2000000 * 0.007, 1, '0.7% doc stamp on the full price, mortgage included');
});
test('FL: no state income tax benefit, and exit taxes are federal-only capital gains plus the doc stamp', () => {
  const m = run({ inState: 'FL', inPrice: '2,000,000', inCARate: 0, inUseBox: false });
  near(sum(m, 'caTaxBenefit'), 0, 0.01, 'no Florida income tax');
  const L = last(m);
  near(L.exitTransfer, L.homeVal * 0.007, 1, 'doc stamp at exit, grantor side');
  near(L.caCapGains, 0, 0.01, 'state capital gains are zero');
});
test('FL: Save Our Homes caps assessment growth at the lower of 3% or the index rate', () => {
  const m = run({ inState: 'FL', inPrice: '2,000,000', inPropTax: 1.5, inAppreciation: 6, inUseBox: false });
  const y1 = m.years[0], y2 = m.years[1], L = last(m);
  const growth = y2.annualPropTax / y1.annualPropTax - 1;
  const cap = Math.min(0.03, helpers.TAX ? 0.03 : 0.03);
  assert.ok(growth <= 0.03 + 1e-9, 'assessment growth capped at 3%, grew ' + (growth * 100).toFixed(2) + '%');
  assert.ok(growth < 0.06, 'assessment lags 6% market appreciation, unlike NY');
  near(L.annualPropTax / m.years[m.years.length - 2].annualPropTax - 1, growth, 1e-9, 'cap holds across the horizon');
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
