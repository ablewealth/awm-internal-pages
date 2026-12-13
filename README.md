# awm-internal-pages

Planning tools for Able Wealth Management, served as static pages. Each tool runs entirely in the browser.

## Structure

- `index.html`: landing page with links to the tools
- `pages/<page-name>/index.html`: each tool lives in its own folder
- `assets/vendor/`: third-party libraries served from this site (see the README in that folder)
- `tests/`: checks that run before every deploy
- `.github/workflows/static.yml`: runs the tests, then publishes `index.html`, `pages/` and `assets/`

| Page | What it does |
|---|---|
| `pages/rentvbuy/` | Los Angeles rent v buy projection with a securities-backed loan |
| `pages/roth401k/` | Roth v pre-tax 401(k) comparison |
| `pages/tax-aware-engine/` | Growth of a fund that produces yearly deductions |
| `pages/client-doc/` | Plan walkthrough data entry and print layout |

## Add a new page

1. Create a folder: `pages/<your-page-name>/` (no spaces in the name).
2. Add an `index.html` inside it. Include `<meta name="robots" content="noindex, nofollow">`.
3. Load libraries from `assets/vendor/`, not a CDN.
4. Add a link in the root `index.html`.

Anything outside `index.html`, `pages/` and `assets/` is not published.

## Tests

```
node tests/rentvbuy.test.js   # the rent v buy model, read straight from the page
node tests/site.test.js       # links, noindex tags, no CDN scripts, vendored files, built files
```

No install is needed. Both run in the deploy workflow, and a failure stops the deploy.

When a change to the rent v buy model moves the expected figures on purpose, update the numbers in the first test of `tests/rentvbuy.test.js`.

## Rent v buy

### Saving scenarios

- **Save in this browser** keeps a named scenario in the browser's local storage on that device.
- **Save to file** downloads the inputs as a JSON file. **Load from file** reads one back.
- Loading a scenario sets every input. Inputs the scenario does not mention go back to the page default.

Scenario files hold client figures. Keep them out of this repository.

### Maximum purchase price

The Maximum Purchase Price card finds the highest price that passes two tests, with every other input as entered:

- **Cash flow:** savings cover housing and planned costs in every year, with a chosen share of that year's savings left over (20% by default).
- **Funding:** the down payment and closing costs can be funded with no gap, the loan stays within the max LTV, and the chosen cash reserve is left after closing.

It also reports the price range where buying matches or beats renting at the horizon. Rent, the down payment percent and savings do not change with the price being tested. Insurance moves in proportion to the price (the entered premium applies at the entered price) unless that box is unticked, and Use this price updates the insurance input to match. The search runs from $100,000 to $30,000,000 and rounds down to the nearest $5,000.

### Yearly tax update

All figures are married filing jointly. The dollar amounts sit in two places:

1. The `TAX` table near the top of the script in `pages/rentvbuy/index.html`.
2. The defaults and notes in the Tax Assumptions and Transaction Costs cards on the page.

| Figure | 2026 value | Where it comes from |
|---|---|---|
| SALT cap and phase-down threshold | $40,400 and $505,000, each +1% a year through 2029, then a $10,000 cap | IRC 164(b)(6) and (7) |
| Federal standard deduction | $32,200 | IRS inflation revenue procedure (Rev. Proc. 2025-32 for 2026) |
| Start of the 37% bracket | $768,700 | Same revenue procedure |
| Itemized deduction limit in the 37% bracket | 2/37 of the deductions | IRC 68 |
| Mortgage debt limit, federal | $750,000 | IRC 163(h)(3)(F) |
| Mortgage debt limit, California | $1,000,000 | Cal. Rev. and Tax. Code 17225 |
| California standard deduction | $11,800 | FTB yearly indexing, published each fall |
| California itemized deduction limitation threshold | $521,561 (the 2025 figure of $504,411 indexed 3.4%) | Cal. Rev. and Tax. Code 17077; confirm against the Schedule CA (540) instructions when published |
| California brackets | 9.3% to $768,218, 10.3% to $921,854, 11.3% to $1,536,426, then 12.3%; plus 1% over $1,000,000 | FTB yearly indexing; Cal. Rev. and Tax. Code 17043 |
| Measure ULA | 4% above $5.4M, 5.5% above $10.9M | City of Los Angeles, adjusted each July 1 |
| NYS transfer tax (grantor side) | 0.4%, plus 0.25% more in a city of 1M+ on residential consideration of $3M+ | Tax Law 1402(a)(1)-(2) — verified against section text (TaxMCP, 2026-12) |
| NY mansion tax (grantee/buyer pays, statewide) | flat 1% on residential consideration of $1M+ | Tax Law 1402-a — verified against section text (TaxMCP, 2026-12) |
| NYC supplemental transfer tax (grantee/buyer pays, cities of 1M+) | 0.25% $2-3M, 0.5% $3-5M, 1.25% $5-10M, 2.25% $10-15M, 2.5% $15-20M, 2.75% $20-25M, 2.9% $25M+ | Tax Law 1402-b — verified against section text (TaxMCP, 2026-12) |
| NYC CEPTV (grantor side) | 1% to $500K, 1.425% above | NYC Admin Code 11-2102 — verified against section text (codelibrary.amlegal.com + NYC DOF RPTT page, 2026-12) |
| NYC mortgage recording tax | 1.8% under $500K, 1.925% at or above (residential; all other mortgages of $500K+ pay 2.8%) | Tax Law 253 / 253-a + NYS MT-15 Schedule C Table 4 (basic 0.5% + MCTD additional 0.30% + city 1.00%/1.125%); NYC DOF MRT page — verified 2026-12 |
| NY property tax deduction | uncapped: real property taxes are fully deductible on the NY return; state and local income taxes are NOT deductible | Tax Law 615 and 615(c)(1); NY DTF IT-196 instructions — verified against section text (TaxMCP, 2026-12). The earlier $150K cap did not exist in any primary source and was removed. |
| NY standard deduction | $16,050 | NY yearly indexing; the page default must move with it |

New York payer rules, per the statute: the 1402 base tax is the grantor's (seller's), so it follows the
seller-pays checkbox; the 1402-a mansion tax and the 1402-b supplemental are the **grantee's** (buyer's),
so the model always charges them to the buyer at purchase and never to the owner at exit. The exit carries
the base tax, the $3M+ city surcharge and the NYC CEPTV only.
| Florida doc stamp on deeds | 0.7% of consideration, mortgage included, grantor side | Fla. Stat. 201.02 — verified against section text (TaxMCP, 2026-12) |
| Florida intangible tax on the note | 2 mills (0.2%) on the new mortgage note, buyer's recording cost | Fla. Stat. 199.133 — verified against section text (TaxMCP, 2026-12) |
| Florida Save Our Homes cap | assessment growth limited to the lower of 3% or the CPI change | Fla. Stat. 193.155 — verified against section text (TaxMCP, 2026-12) |
| NJ realty transfer fee | $2.90 per $500 to $350K, $4.40 to $550K, $4.80 to $850K, $5.30 to $1M, $5.85 above | N.J.S.A. 46:1A-1; VERIFY at the yearly update |
| NJ mansion fee (residential over $1M, seller pays since July 2025) | 1% to $2M, 2% to $3.5M, 3.5% above | N.J.S.A. 46:1A-1; confirm against the tax skill's states reference |
| Home sale exclusion | $500,000 | IRC 121 |

After updating, change `TAX.baseYear` and the First Tax Year default together, then run the tests. The last test checks that the page defaults and the table agree.

### What the model leaves out

- Returns on investments are entered after tax; yearly tax on dividends and interest is not modeled.
- Charitable gifts and other itemized deductions.
- AMT, and the extra $100,000 of home equity debt California allows.
- Purchase closing costs are not added to basis at sale.
- An unused box spread loss at the end of the projection is given no value.
- Insurance is a dollar input. Changing the price by hand does not change it; only the maximum price search scales it.
- New York: STAR and Enhanced STAR school-tax credits, the NYC personal income tax on the owner's income, county-level mortgage recording taxes outside the city, and cooperative apartment quirks.
- New Jersey: the ANCHOR rebate program and senior freeze; the state income tax benefit uses the standard deduction shape of the NY layer.
- Florida: the homestead exemption on assessed value (excluded, so property tax is overstated a little); the Miami-Dade variation (0.60% doc stamp, plus a 0.45% surtax on anything other than single-family); portability of the Save Our Homes differential on a later move.
- mansion tax and CEPTV brackets are applied to the full price, not margined by tier.

## State layers

The Tax Assumptions card selects the state. The layers differ in what they model:

- **California** (the original layer): Prop 13 assessed-value cap, the $7K homeowner exemption, the $1M mortgage limit, the itemized haircut, Measure ULA at exit inside the city.
- **New York**: market-value property tax (no cap), the $750K federal mortgage limit, property tax fully deductible on the NY return (no dollar cap; state income tax not deductible, Tax Law 615), the NY standard deduction input. Purchase: the buyer always pays the flat 1% mansion tax; the 0.4% NYS tax and the NYC CEPTV follow the seller-pays checkbox. In the city the buyer also pays the mortgage recording tax on the loan. Exit: 0.4% plus the CEPTV and the supplemental tax in the city.
- **New Jersey**: market-value property tax, the $750K mortgage limit, property tax deductible in full. The buyer pays no transfer tax at purchase; at exit the seller carries the realty transfer fee plus the tiered mansion fee for residential sales over $1M (seller-paid since July 2025).
- **Florida** — no state income tax, so no state deduction benefit and no state capital gains. Purchase: the 199.133 intangible tax (2 mills on the new note) is always the buyer's; the 201.02 doc stamp (0.7%, consideration including the mortgage) is the grantor's behind the seller-pays checkbox. Exit: the doc stamp on the sale. Save Our Homes caps assessment growth at the lower of 3% or the index rate (homestead assumed).
- **None / other**: no state income tax benefit and no state capital gains; the transfer tax percent stays a free input. Use it for states without a layer here, with the state line supplied by the AWM tax skill where one exists.

State figures live in the `TAX` table with the sources above. NY transfer-tax, MRT and deduction figures are verified against primary sources (2026-12, TaxMCP section text plus the NYC/NYS codes); the NJ realty-fee/mansion rows and the NY standard deduction remain VERIFY items for the yearly update. The verification pass is `verify_tax_figures` in the AWM tax skill's year-rollover procedure.

## Loan Review export

The **Export Loan Review JSON** button next to the scenario controls writes the JSON the AWM Loan Review report builder consumes (`awm-financial-planning` skill, `assets/loan-review/build.py`). One file in, page and PDF out:

1. Enter the household's scenario and run the model.
2. Export the JSON. It carries the headline, KPIs, the LTV reading, the funding waterfall, and year-one monthly costs — plus empty `findings`, `decisions`, `open_items` and `next_steps` tables for the advisor to author.
3. Open the JSON, fill in `household`, the take-home line in `cashflow_chart`, and the advisor sections. Client figures live in this file, never in the repository.
4. Run `build.py <json> <outdir>` for the house-style HTML and PDF.

The export is a draft, not a decision: verify every figure against the plan of record before anything client-facing.

## Tax-aware engine: rebuilding

The page loads `app.js` and `tailwind.css`, which are built from `app.jsx`. After editing `app.jsx`, run from the repository root:

```
npx esbuild@0.25.10 pages/tax-aware-engine/app.jsx --outfile=pages/tax-aware-engine/app.js \
  --jsx=transform --target=es2019 --minify --charset=utf8 --legal-comments=none \
  --banner:js="/* Built from app.jsx. Do not edit; rebuild with the commands in the README. */"

printf '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n' > /tmp/tw.css
npx tailwindcss@3.4.17 -i /tmp/tw.css -o pages/tax-aware-engine/tailwind.css \
  --content pages/tax-aware-engine/app.jsx --minify
```

`node tests/site.test.js` fails if the built files are behind the source.
