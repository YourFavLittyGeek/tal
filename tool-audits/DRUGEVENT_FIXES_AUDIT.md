# Drug at event: audit of the DA-1 to DA-12 fixes (Dec 20 2026)

Status: COMPLETE.

Scope: the fixes to tool id `exposure` ("Drug at event") in `source/app/tools-a.js` (lines 668-1240), `source/app/app.js` (chooseApply line 754, addStep line 849, loadPipeJson lines 985-992), the two test files and the README section. Compared with `work-drugevent/source-app-backup-before-fixes1/` (before the fixes) and `work-drugevent/source-app-backup-before-drugevent/tools-a.js` (before the tool).

Method: copied `source/app` to `/tmp/audit-app3`, ran `python3 build.py` there (the fresh `index.html` is byte-identical to `TAL-offline.html`), ran every suite there, re-ran the first audit's probes against the new code (`fixes-audit/rerun/*.new.txt`), and wrote new probes q01-q08 (`fixes-audit/`). Two comparison builds: `/tmp/prefix-app3` (tools-a.js before the fixes) and `/tmp/old-app3` (tools-a.js before the tool). Made-up data only. No source, build or test file was changed; nothing committed or pushed.

## Test results

- 62 suites (40 `t_*.js` + 22 `ala/t_*.js`) run in the copy: 61 exit 0; `t_harm.js` exits 1 with `TypeError: Cannot read properties of undefined (reading 'table')`, the known older failure. Nothing else fails. (`fixes-audit/suites_exit_codes.txt`, `suites_tail.txt`)
- `t_drugevent.js`: 117 passed, 0 failed under TZ = UTC, America/New_York, Pacific/Honolulu, Asia/Tokyo, Pacific/Kiritimati, Pacific/Pago_Pago, Asia/Kolkata, Europe/London, America/St_Johns, Etc/GMT+12, Etc/GMT-14, Australia/Lord_Howe (`tz_runs.txt`).
- `t_drugevent_ui.js`: 27 passed, 0 failed, no page errors.

## The 12 first-audit findings

| ID | Fixed? | Evidence |
|---|---|---|
| DA-1 estrogen inverted names | Yes | p09 A: "ESTROGENS, CONJUGATED 0.625 MG" is Yes for "estrogen", "conjugated estrogens" and "Premarin"; p01: esterified and "estrogens conjugated synthetic B" kept. But see DB-2. |
| DA-2 5-ASA, aspirin-free, Alka-Seltzer | Yes for the listed names | p01: 5-ASA and mesalamine read as mesalamine, "Non-Aspirin" and "aspirin free" not aspirin, Alka-Seltzer Original is aspirin. But the change caused DB-1 (high), and other aspirin-free word orders still count (DB-3). |
| DA-3 event's own visit | Yes | p03: the three patients are now Yes; q06 V1-V4: window is event day ± setting; historical orders and "outpatient" never count as the event's visit. See DB-7. |
| DA-4 renewals | Yes, as the user's rule says | p13: renewal the day before, on the event day, or after a 4-day gap (gap 30) now Yes; gap 0 keeps No and the why text names the blackout start. q07: 10,800 random patient-events match an independent day-by-day re-statement of the rule, 0 differences, in 3 time zones. See DB-4. |
| DA-5 discontinue reason | Yes | p09 E: "Patient declined further therapy" kept, patient Yes. |
| DA-6 Unknown | Yes, as the user's rule says | p09 D and p04 D/E: no Unknown beside a loose Yes or beside an open order of another drug; q02: Unknown appears with no records. See DB-5 and DB-6. |
| DA-7 blank-value choices | Yes | p02: Apply on "Route: (blank)" and "Status: (blank)" excludes the rows (answers No,No,Yes) and the page shows Exclude again; UI test. |
| DA-8 older bare steps | Yes, when a pipeline file is loaded | UI test (bare step keeps the older rules; new steps save `rules: 'new'`), app.js line 989. `RT.runPipeline` with `params: {}` still runs the new rules (p12 last line), but a saved file always goes through loadPipeJson. |
| DA-9 open-order double count | Yes | p04 A/B: "still on" 0 when supply ends the order; no Changed row for a removed row. 200,000 rows: Changed rows 19,468 to 11,679. |
| DA-10 days supply | Yes | p09 B: 30 days from 2024-01-01 last covers 2024-01-30. |
| DA-11 why texts | Yes | p04 C: blank-name row no longer named; q06: "a new treatment started in the 1 day before the event (blackout)". |
| DA-12 choice lines | Yes | p02: "asprin 81" typo is named in a note; "Order Status: Active" works like "Status: Active"; q06: a name with a line break is written on one line and is used. |

Other checks that passed:
- Older setups: 520 random older Exposure windows setups (p12 re-run with 120, q05 with 400 more and wider settings) give results identical to the version before the tool.
- Nothing bridges across the event: an order that starts after the event is never merged (q01 B1).
- Performance, 200,000 medication rows / 20,000 patients: run 1.56 s (1.03 s before the fixes), heap about +60 MB; Excel 0.6 s, 2.7 MB (`rerun/p10.new.txt`).
- Excel export read back with Python: 8 sheets; 1/0 columns are numbers 1, 0, the typed Unknown code 9, or empty; event dates are Excel dates; Summary states the new Unknown, days-supply and event-visit rules (`rerun/p14.new.txt`).

## New findings

Counts: high 1, medium 3, low 4.

### DB-1 (high) Combination products from the shared drug list lose an ingredient, so typed drugs miss them
- What happens: with "amlodipine" typed, "amlodipine-benazepril 5-10 mg" and "amlodipine/benazepril 5/10 mg" are read as benazepril only and the patient is No. The same for lisinopril in "lisinopril-hydrochlorothiazide", losartan in "losartan-hydrochlorothiazide", metformin in "sitagliptin-metformin" (ezetimibe in "ezetimibe-simvastatin", sacubitril in "sacubitril-valsartan"). Before the fixes all of these were read with both ingredients and the patients were Yes.
- Why it matters: any drug of interest that comes in combination products (antihypertensives, diabetes drugs, statins) loses exposed patients without a warning: the name is "Other drug (not used)", so it is not in the on-page Keep/Exclude list. Aspirin and estrogen are mostly spared because their products are in the tool's own list.
- Reproduced: `fixes-audit/q04_combos.js` (new build against the pre-fix build), `q03_names.*.txt`.
- Where: tools-a.js line 837. The DA-2 fix passes `rest` (built from `deNorm(raw)`, where hyphens and slashes have become spaces) to the shared drug list; before the fixes it passed the raw name (backup line 816, `norm(raw)`). The shared list then finds only one ingredient.
- Fix: when no product key was taken, pass the raw name to `norm` as before; when one was taken, remove the matched words from the raw text keeping its separators (or call `norm` on each remaining piece). Add tests for the combinations above.

### DB-2 (medium) The inverted-name reader adds aspirin to products whose name says otherwise
- What happens: "Alka-Seltzer, Heartburn", "Alka-Seltzer, Gold" and "Excedrin, PM" are read as containing aspirin and kept, so the patient is Yes for aspirin (q08 O5). The same names written without the comma ("Alka-Seltzer Heartburn Relief", "Excedrin PM") are correctly not aspirin. "Excedrin, Aspirin Free" and "Anacin, Aspirin Free" are also aspirin (q08 O4; the first was already so before the fixes).
- Why it matters: false Yes for aspirin. They do show in the Keep list (as "combination product"), so a careful user can exclude them, but the default is wrong.
- Reproduced: `fixes-audit/q03_names.js`, `q08_unknown_open.js` O4-O5.
- Where: tools-a.js lines 833-834. The pattern's second group is lazy and stops at the first space, so only one word after the comma is used ("Aspirin Free" becomes "Aspirin"; "Heartburn" alone leaves the brand key "alka seltzer"), and the inverted reading's ingredients are added to the normal reading's instead of being used only when the normal reading finds nothing.
- Fix: use the inverted reading only when the normal reading finds no product key and no shared-list ingredient; take the whole text after the comma up to the strength; add tests with these names and with "Tylenol, Extra Strength" and "aspirin, buffered" (both read correctly now).

### DB-3 (medium) Other aspirin-free word orders still count as aspirin
- What happens: "Aspirin Free Excedrin" and "Aspirin Free Anacin" are read as aspirin + aspirin-free product; "St. Joseph Aspirin-Free 80 mg" and "Bayer Aspirin Free Back & Body" are read as aspirin with no note. All are kept by default.
- Why it matters: the DA-2 fix covers "non-aspirin" and "aspirin free" only when no longer brand key wins; these brand-first or "Aspirin Free <brand>" names still make the patient Yes.
- Reproduced: `fixes-audit/q03_names.new.txt`.
- Where: product keys `st joseph aspirin`, `bayer aspirin` are longer than `aspirin free` and are taken first (tools-a.js lines 675, 682, 704, 827, 836); "aspirin free" before a brand leaves the brand key to add aspirin.
- Fix: when "aspirin free", "non aspirin" or "no aspirin" appears anywhere in the name, do not add aspirin from any other key (and add a note); add tests.

### DB-4 (medium; needs the user's decision) A new start on the event day after days with no order counts as on the drug
- What happens: aspirin stopped 2024-02-20, a new order starts on the event day 2024-03-10 (18 days with no order): strict Yes, with the note "renewed on or just before the event (part of the same treatment period)" and "days since period start 1895". With merge gap 365, a start on the event day after 130 days off is also Yes. With merge gap 0 both are No.
- Why it matters: this follows the rule as written (orders that start by the event day are merged across gaps of up to 30 days), but the patient was not covered on the days before the event, and the start on the event day may be because of the event, which is what "a start on the event day does not count" was chosen to avoid. Without an encounter type column, the event-visit rule cannot catch it. The note calls it a renewal, so the reader cannot tell it from a true refill.
- Reproduced: `fixes-audit/q01_merge_cut.js` cases A1, A4, A5 (A2 with gap 0 and A3 with an ED encounter type are No).
- Where: tools-a.js lines 1155 and 1163 (merge of all orders that start by the event day, then the cut on the period start).
- Fix (for the user to choose): count an order that starts after the cut only when the period was still covered (with grace days) on the day before that order starts; or keep the rule and add a note such as "restarted after 18 days with no order"; state the choice in the Summary and README.

### DB-5 (medium; needs the user's decision) The Unknown check ignores the tool's own end for open orders
- What happens: a single lisinopril order from 2015 with a blank stop date and a 30-day supply (or with "Longest an open order can last" = 365) counts as "an order running through the lookback", so the patient is No, not Unknown. The same order with a written stop date 2015-02-15 gives Unknown. The same holds for an aspirin order of that shape: the answer uses the supply end (last stop 2015-02-14) but the Unknown check reads it as still open.
- Why it matters: blank stop dates are common in outpatient prescriptions, so any patient who ever had one open-ended prescription can never be Unknown; Unknown is under-counted and missing-data patients fall into No. The user's rule says "open orders included"; whether that meant orders still open by the tool's own rules is unclear.
- Reproduced: `fixes-audit/q02_unknown.js` U5, U6; `q08_unknown_open.js` O1-O3.
- Where: tools-a.js lines 1049-1051 (`anySpan` uses the raw stop date; supply, refills and the longest length are not applied) and line 1174.
- Fix (for the user to choose): end open orders in the Unknown check the same way as in the answer (days supply, longest length), or keep it and say so in the Summary.

### DB-6 (low) A medication row with a blank drug name is not a record for Unknown
- What happens: a patient whose only row is dated 2024-01-05 with a blank drug name gets Unknown "no medication row of any drug".
- Why it matters: small; the row shows the patient had a medication record in the lookback. The text "no medication row of any drug" is not quite true.
- Reproduced: `fixes-audit/q02_unknown.js` U3.
- Where: tools-a.js line 1055 (blank names return before `recDays`).
- Fix: call `recDays` for blank-name rows with a patient ID, or change the text to "no medication row with a drug name".

### DB-7 (low) Two encounter types are not read as the event's own visit
- What happens: "ED Clinical Decision Unit" is not acute because `clinic` matches inside "Clinical"; "Hospital Outpatient Observation" is not acute because "outpatient" wins over "observation". Orders from such a visit count as on the drug.
- Why it matters: observation status and ED decision units are common for stroke and TIA work-ups. Only matters when the encounter type column is chosen.
- Reproduced: `fixes-audit/q06_eventvisit.js` V5, V6.
- Where: tools-a.js line 845 (`DE_NOTACUTE` has no word boundaries and overrides "observation").
- Fix: use `\bclinic\b`; let "observation" and "emergency"/"ED" win over "outpatient"; add tests.

### DB-8 (low) Wording: "1 days"
- What happens: Summary row "Orders from the event's own visit" reads "dated from 1 days before to 1 days after the event".
- Reproduced: `fixes-audit/rerun/p14.new.txt`.
- Where: tools-a.js line 1218.
- Fix: use `pl(AC, 'day')`.

## Verdict

Not ready to push. All twelve first-audit findings are fixed (DA-4 and DA-6 as the user's rules say), the engine matches an independent re-statement of the new rules, older setups give identical results, and every suite passes except the known `t_harm.js`. But DB-1 is a regression caused by the DA-2 fix that silently drops exposed patients for any drug typed that comes in combination products. Fix DB-1 (and preferably DB-2 and DB-3) first; DB-4 and DB-5 need the user's decision on the intended rule.
