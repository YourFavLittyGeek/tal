# Drug at event: audit of the DB-1 to DB-8 fixes (Dec 20 2026)

Status: COMPLETE.

Scope: the second round of fixes to tool id `exposure` ("Drug at event"). Files changed this round (compared with `work-drugevent/source-app-backup-before-fixes2/`): `source/app/tools-a.js` and `source/app/t_drugevent.js`, plus the README section. `app.js` and `t_drugevent_ui.js` are byte-identical to the backup, so chooseHtml, chooseApply, loadPipeJson and addStep did not change this round.

Method: copied `source/app` to `/tmp/audit-app4` and ran `python3 build.py` there (the new `index.html` is byte-identical to `TAL-offline.html`). Comparison builds: `/tmp/prev-app4` (tools-a.js before this round) and `/tmp/old-app4` (tools-a.js before the tool existed). Re-ran the earlier probes on both the previous and the new build (`fixes2-audit/rerun/*.prev.txt`, `*.new.txt`) and wrote new probes r01-r07 (`fixes2-audit/`). Made-up data only. No source, build or test file was changed; nothing committed or pushed.

## Test results

- 62 suites (40 `t_*.js` + 22 `ala/t_*.js`) run in the copy with `NODE_PATH=/tmp/jsdeps/node_modules`: 61 exit 0. `t_harm.js` exits 1 with `TypeError: Cannot read properties of undefined (reading 'table')`, the known older failure. Nothing else fails (`fixes2-audit/suites_exit_codes.txt`, `suites_tail.txt`).
- `t_drugevent.js`: 135 passed, 0 failed under TZ = UTC, America/New_York, Pacific/Honolulu, Asia/Tokyo, Pacific/Kiritimati, Pacific/Pago_Pago, Asia/Kolkata, Europe/London, America/St_Johns, Etc/GMT+12, Etc/GMT-14, Australia/Lord_Howe (`tz_runs.txt`).
- `t_drugevent_ui.js`: 27 passed, 0 failed, no page errors.

## The 8 second-audit findings

| ID | Fixed? | Evidence |
|---|---|---|
| DB-1 combinations lose an ingredient | Yes for two-ingredient names | `rerun/q04_combos` (prev vs new): amlodipine-benazepril, lisinopril-HCTZ, losartan-HCTZ, sitagliptin-metformin, ezetimibe-simvastatin, sacubitril-valsartan now keep both ingredients and the patients are Yes. r01: 234 hyphen or slash combination names gained the missing ingredient. Three-ingredient names are still short, and one of them lost HCTZ: see DC-1. |
| DB-2 inverted reading adds aspirin | Yes | `rerun/q08` O4-O5: "Excedrin, Aspirin Free" and "Alka-Seltzer, Heartburn" are No. The test covers "Alka-Seltzer, Gold", "Excedrin, PM", "aspirin, buffered" and "Tylenol, Extra Strength". |
| DB-3 aspirin-free word orders | Yes | r01: "Bayer Aspirin Free", "Aspirin Free Excedrin/Anacin", "Pain Reliever (No Aspirin)" are aspirin-free products, not aspirin. Only "aspirin free", "non aspirin" and "no aspirin" are read, so "ASA free" and "no ASA" still read as aspirin. That matches the rule as written and is not counted as a finding. |
| DB-4 restart after days with no order | Yes, as the user's rule says | `rerun/q01` A1, A4, A5, F1 are now No with "a new treatment started on the event day / in the blackout"; C2 (overlap) is Yes. `rerun/p13`: a 4-day gap before a blackout renewal is now No. r02: 27,000 random patient-events (3 time zones, random blackout, gap, grace, loose, same-day setting) match an independent day-by-day statement of the rule, 0 differences, 4,047 with a joined late order. r03: chains of late orders, broken chains, rows in any order, open orders, grace days and loose 0 all behave as the rule says. |
| DB-5 Unknown ignores automatic ends | Yes | `rerun/q02` U5, U6 and `rerun/q08` O1-O3 are now Unknown. r04 (13 shapes × 3 settings): unreadable refills, supply 0, "30 days", stop after today, year 9999, before 1900, unreadable supply, refills "2.0" and -1, 30.5 days, the first and last day of the lookback all agree with the answer's own end rule. With "Still on (ignore days supply)", open orders are records forever, which matches the answer. |
| DB-6 blank-name row as a record | Yes | `rerun/q02` U3 is now No (record found). |
| DB-7 encounter types | Yes for the two named types | r05: "ED Clinical Decision Unit", "Hospital Outpatient Observation" and "Outpatient Observation" are now the event's own visit. "Clinical Support" and "Clinical Trial Visit" are not. But the fix goes further than "outpatient": see DC-2. |
| DB-8 "1 days" | Yes for the named row | Summary: "from 1 day before to 1 day after"; the test checks "2 days". Other "1 days" texts are left: see DC-5. |

## The 12 first-audit findings still hold

Re-runs of p01, p02, p03, p04, p09, p13 (prev vs new): identical output, except the p13 line that DB-4 changes on purpose. Details:

- DA-1, DA-2, DA-5, DA-7, DA-10, DA-11, DA-12: unchanged results (`rerun/p01`, `p02`, `p09`, `p04`).
- DA-3: `rerun/p03` unchanged. `q06` V5 and V6 changed on purpose (DB-7).
- DA-4: holds. A renewal continues the period only back to back, which is DB-4.
- DA-6: holds. A loose Yes is never Unknown. 200,000-row run: Unknown rose from 168 to 418, all from DB-5. Strict Yes fell by 1 (DB-4).
- DA-8: app.js unchanged and the UI test passes.
- DA-9: "Changed rows" is still 11,679 on the 200,000-row file.
- Older setups: 520 random older Exposure windows setups (`rerun/q05_legacy_more` 400, `rerun/p12_legacy_goodrng` 120) give results identical to the build before the tool existed. The only different line is the known bare step with empty params. A saved pipeline always goes through loadPipeJson, which handles it (DA-8).
- Performance, 200,000 medication rows / 20,000 patients (`rerun/p10.*`): 2.1-2.3 s on both the previous and the new build on this machine, heap about +60-75 MB.
- Excel export (`rerun/p14.new.txt`, read back with openpyxl): 8 sheets. The 1/0 columns hold numbers 1, 0 and the typed code 9, or are empty. Event dates are Excel dates and day counts are numbers. The Summary has the Unknown, visit and merge settings.

## New findings

Counts: high 0, medium 1, low 4.

### DC-1 (medium) Three-ingredient names, and two ingredients joined by a comma, keep only one or two ingredients. HCTZ is now lost from triple combinations.

- What happens: with "hydrochlorothiazide" typed, "amlodipine-valsartan-hydrochlorothiazide 10-320-25" and "olmesartan-amlodipine-hydrochlorothiazide" were Yes before this round and are now No. They are now read as amlodipine + valsartan and olmesartan + amlodipine. Before this round they were read as HCTZ alone, so typed amlodipine or valsartan missed them. Either way, one ingredient is missing.
  - "clopidogrel-aspirin-atorvastatin" is aspirin + atorvastatin, so typed clopidogrel misses it (both builds).
  - Comma-written pairs keep one ingredient: "Sacubitril, Valsartan" is valsartan, "amlodipine, benazepril" is benazepril, and "Levodopa, Carbidopa" is nothing (both builds).
  - Aspirin and estrogen products are not affected when their ingredient is the drug of interest, because they come from the tool's own product list.
- Why it matters: for a drug of interest that comes in three-drug or comma-listed products (antihypertensives, diabetes drugs, statins, antiplatelets), exposed patients are counted No without a warning. The name is "Other drug (not used)", so it is not in the Keep/Exclude list.
- Reproduced: `fixes2-audit/r07_three_part.js` (`r07_three_part.out.txt`, prev vs new), `r01_names.classified.txt` ("lost" and "swapped" groups).
- Where: tools-a.js line 837. With no listed product, `norm(raw)` is called once. The shared normalizer (lines 1888-1894) returns the first pair of drugs it finds and stops, and a comma is not a combination separator there.
- Fix: in `deRead`, also split the name on `-`, `/`, `+`, `&`, `,` and the word "and" (outside numbers), read each piece with `norm`, and add every generic found to the result. Add tests for the names above.

### DC-2 (low) "ED", "ER", "emergency" and "observation" now override "clinic", "office", "telephone", "video" and "telehealth", not only "outpatient"

- What happens: these types were not the event's own visit before this round and now are: "Post-ED Follow-up Clinic", "ED Follow-up (Outpatient Clinic)", "Telephone call after ER visit", "Outpatient Infusion (after ED)", "Office visit - Emergency Medicine follow up" and "Emergency Telehealth". An order from such a visit, dated within the set days of the event, is ignored.
- Why it matters: follow-up clinic visits and phone calls are where home medicines are renewed. If one falls within the window (1 day by default), the patient can become No. The README says these words win "even when the name also says outpatient". It does not mention clinic, office or telephone.
- Reproduced: `fixes2-audit/r05_enctypes.js` (`r05_enctypes.compare.txt`, prev vs new).
- Where: tools-a.js line 853 (`DE_STRONG`) and line 1115 (`DE_STRONG.test(et) || !DE_NOTACUTE.test(et)` lets the strong words override the whole not-acute list).
- Fix: let the strong words override only "outpatient / out patient". Keep clinic, office, telephone, video, telehealth and "follow up" as not the event's visit. Add the types above to the test.

### DC-3 (low) When grace days are more than the merge gap, a refill joins the earlier of two periods, and the earlier period is reported

- What happens: grace 60, gap 0. Period A runs 2023-01-01 to 2024-01-20 and period B runs 2024-02-05 to 2024-03-08, with a refill on 2024-03-09 (event 2024-03-10).
  - The refill joins period A, not B. The Periods sheet then shows A as 2023-01-01 to 2024-04-08, overlapping B.
  - The result gives period start 2023-01-01 and "days since period start" 434, where B (34 days) is the period that was running.
  - Without the refill, the result also reports A, because its grace days reach the event. That part predates this round.
  - Yes/No is not affected.
- Why it matters: "days since period start" (duration of use) is wrong only with this unusual setting. The Periods sheet becomes confusing.
- Reproduced: `fixes2-audit/r03_b2b_cases.js` G1, G2 (`r03_b2b_cases.out.txt`).
- Where: tools-a.js line 1174 (`per2.find(...)` takes the first period that covers the day before the refill). Line 1185 (`on`, `lo` = the first period that covers) predates this round.
- Fix: search the periods from the latest backward (`findLast`) in all three places.

### DC-4 (low) The back-to-back rule and the automatic ends in the Unknown check are not stated in the Summary or the notes

- What happens: the notes say "a treatment period (orders merged across gaps of 30 days or less) ... A renewal on or just before the event counts when it continues a period that started earlier". The Summary rows are "Merge gap (days)" and "Unknown when ... no medication row of any drug dated in it or running through it".
  - Neither says that a renewal on the event day or in the blackout counts only back to back (the earlier order, with grace days, still covered the day before), whatever the merge gap.
  - Neither says that an open order of another drug ends by days supply or the longest length in the Unknown check.
  - The README states both rules. The words "back to back" appear only in a code comment (line 1171).
- Why it matters: the Summary is what a researcher copies into Methods. As worded, a reader would expect a refill after a 20-day gap on the event day to count.
- Reproduced: `rerun/p14.new.txt` (Summary read back from the Excel file). Text at tools-a.js lines 1241-1242 (Summary rows) and 1251-1252 (notes).
- Fix: add a Summary row "A renewal on the event day or in the blackout: counts only back to back (the earlier order, with grace days, covered the day before)". Add the same sentence to the note, and "(open orders end by days supply or the longest length)" to the Unknown row and note.

### DC-5 (low) "1 days" when the loose, Unknown-lookback or longest-open setting is 1

- What happens: with loose 1, Unknown lookback 1 and longest open 1, the output shows:
  - column names "Aspirin in 1 days before" and "(1/0)";
  - the why text "No record in the 1 days before the event";
  - Summary texts "1 days" and "no record of any kind in the 1 days before";
  - the changed-row text "(1 days (no stop date))";
  - the notes "for at most 1 days" and "in the 1 days before the event".
- Why it matters: cosmetic. The defaults are 90, 365 and blank.
- Reproduced: `fixes2-audit/r06_wording.js` (`r06_wording.out.txt`).
- Where: tools-a.js lines 1199, 1207 and 1242-1252 (the `${LOOSE} days`, `${UNKD} days` and `${MAXO} days` templates).
- Fix: use `pl()` in the texts. Column names can stay as they are, so that later pipeline steps keep finding them.

## Verdict

Ready to push, with one caution. All eight second-audit findings are fixed: DB-4 and DB-5 as the user's rules say. The twelve first-audit findings still hold. The new back-to-back rule matches an independent statement of it on 27,000 random cases. Older setups give identical results, performance is unchanged, and every suite passes except the known `t_harm.js`.

The caution is DC-1 (medium). For drugs that come in three-ingredient or comma-listed products, exposed patients can still be counted No without a warning, and HCTZ triple combinations got worse this round. It does not affect aspirin or estrogen as the drug of interest. I would fix DC-1 before using the tool for antihypertensive, diabetes or lipid drugs. DC-2 to DC-5 are low and can wait.
