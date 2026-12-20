# Drug at event: independent audit (Dec 20 2026)

Status: COMPLETE.

Scope: tool id `exposure` ("Drug at event") in `source/app/tools-a.js` (lines 668-1180), the `choose` report block in `source/app/app.js` (chooseHtml / chooseApply, lines 743-757, click handler line 1019), the sample tables, the two new test files and the README section.

Method: copied `source/app` to `/tmp/audit-app2`, ran `python3 build.py` there, ran every suite there, re-ran the earlier auditor's probes p01-p08 against that copy (outputs matched its saved outputs), and wrote new probes p09-p14. All probes and outputs are in `docs/drugevent/audit/`. Made-up data only. No source, build or test file was changed; nothing committed or pushed.

## Test results

- All 62 suites (40 `t_*.js` + 22 `ala/t_*.js`) exit 0 in the copy except `t_harm.js` (exit 1, `TypeError: Cannot read properties of undefined (reading 'table')`), the known older failure. Exit codes: `audit/suites_exit_codes.txt`; last lines: `audit/suites_tail.txt`.
- `t_drugevent.js`: 97 passed, 0 failed under TZ = UTC, America/New_York, Pacific/Honolulu, Asia/Tokyo, Pacific/Kiritimati, Pacific/Pago_Pago, Asia/Kolkata, Europe/London, America/St_Johns, Etc/GMT+12, Etc/GMT-14 (`audit/p06_timezones.rerun.txt`).
- `t_drugevent_ui.js`: 23 passed, 0 failed, no page errors.

## What checked out

- Rule engine against an independent re-statement of the rules (strict, loose, grace, blackout, event-day choice, Unknown): 9,000 random patient-events, 0 differences, in 4 time zones (`p11_fuzz_goodrng`).
  Note on the earlier probes: p05, p07 and p08 used a random generator `(seed*1103515245+12345) % 2^31` that loses precision in JavaScript numbers and gives correlated data (p08's "Periods = 6" for 200,000 rows was an artifact of it). I re-ran them with a sound generator (mulberry32) as p10, p11 and p12; the conclusions held.
- Calendar days: day keys are UTC-midnight based (`core.js` line 104), so day arithmetic does not drift across daylight-saving changes.
- Merge cannot bridge across the event: only orders that start on or before the cut-off are merged (`tools-a.js` 1113-1117). See DA-4 for the other side of this.
- Older Exposure windows setups: 120 random older setups give results identical to the backup `tools-a.js` (`p12_legacy_goodrng`; also p07). See DA-8 for the one gap.
- Summary row balance: rows of the drug = removals + rows used, on the sample data (p04 F) and on 200,000 rows (51,350 = 12,702 + 38,648, `p10`).
- Performance (200,000 medication rows, 20,000 patients, route, status, supply and refill columns): run 1.1 s, heap about +49 MB; Excel file 0.7 s, 2.8 MB (`p10_perf_check`). Every-event mode about the same (p08).
- Excel export: sheets Result, Summary, Drug names found, Values found, Removed rows, Changed rows, Periods (after merging), Orders not counted for an event; 1/0 columns are numbers; Unknown takes the typed code (9) when set; dates are Excel dates (`p14_xlsx`, read back with Python).
- 'choose' block: every text going into the page passes through `esc` (`ui.js` line 4, `app.js` 743-748), including the `data-choosek` attribute; peek mode disables the selects and button (`app.js` drawResult); Apply works on the tool page and in a pipeline step (UI test). Values containing `|` are read correctly (the last `|` splits).

## Findings

Counts: high 1, medium 7, low 4.

### DA-1 (high) The group word "estrogen" misses EHR-style generic names such as "ESTROGENS, CONJUGATED"
- What happens: with the default drug word "estrogen", an order named "ESTROGENS, CONJUGATED 0.625 MG TABLET" is "Other drug (not used)" and the patient is No. Typing "conjugated estrogens" or "Premarin" also misses it. Typing "estrogens" (plural) catches it. "ESTROGENS, ESTERIFIED 0.3 MG" and "estrogens conjugated synthetic B" are missed the same way.
- Why it matters: this inverted generic form is how many EHR exports write conjugated and esterified estrogens. Exposed patients become unexposed without a warning: the name is not in the on-page Keep/Exclude list (only matching names are listed), only in the "Drug names found" sheet. "estrogen" and "estrogens" giving different answers is also surprising.
- Reproduced: `audit/p09_new_rules.js` part A; `audit/p01_ingredients.js`.
- Where: product list keys `conjugated estrogens`, `synthetic conjugated estrogens`, `esterified estrogens` only (tools-a.js lines 721-726); the group word is matched by whole word `estrogen` (`DE_GROUPS` line 804, `deWord`, `nameOf`).
- Fix: add the inverted forms ("estrogens conjugated", "estrogens esterified", "estrogens conjugated synthetic a/b") or turn "X, Y" into "Y X" before matching; treat "estrogen" and "estrogens" as the same group word and match both in names; add tests.

### DA-2 (medium) Aspirin matching: 5-ASA (mesalamine) and "non-aspirin" or "aspirin free" products count as aspirin
- What happens: "5-ASA 800 mg tablet", "mesalamine (5-ASA) 1.2 g", "Non-Aspirin Pain Reliever 500 mg" and "aspirin free pain relief 500 mg" are matched as aspirin with default Keep, so those patients become Yes. "Alka-Seltzer Original" (contains aspirin) is not matched (false No).
- Why it matters: mesalamine is common in bowel disease and is not aspirin; aspirin-free products are the opposite of the drug. These names do appear in the Keep/Exclude list, so a careful user can exclude them, but the default is wrong.
- Reproduced: `audit/p01_ingredients.js` (aspirin block).
- Where: `asa|aspirin` (tools-a.js line 672) matches "asa" in "5 asa"; the `aspirin` key matches inside "non aspirin" and "aspirin free".
- Fix: do not match "asa" after "5" or next to "mesalamine"; default "non aspirin", "aspirin free", "no aspirin" to Exclude with a note; add Alka-Seltzer (original); add tests.

### DA-3 (medium) "Orders from the event's own visit" has no upper date limit and catches home medicines
- What happens: (a) an order whose encounter is an inpatient stay three months after the event is ignored as "from the event's own visit"; (b) a historical (home) medicine recorded at the stroke admission, started years earlier, is ignored; (c) encounter type "Hospital Outpatient Visit" counts as acute because of the word "hospital". All three patients become No.
- Why it matters: (a) and (b) turn long-term users into unexposed; (b) is the usual way home medicines appear at an admission, and it contradicts the design's historical-medicine rule.
- Reproduced: `audit/p03_acute.js` (patients 1-3 No; office-visit patient 4 Yes).
- Where: tools-a.js line 1113 (`x.acute && x.acuteDay >= E - AC * RT.DAY`, no upper bound), line 823 (`DE_ACUTE` includes "hospital"); the rule ignores order class.
- Fix: require the visit day to be between `E - AC` and the event day (or a short, settable window after it); never apply the rule to historical order class rows; do not count "hospital outpatient" or "outpatient" as acute.

### DA-4 (medium) The event-day and blackout rules apply to each order, not to the start of a treatment period, so the merge setting never changes an answer
- What happens: a patient on aspirin since 2019 whose order stops 2024-03-09 and is renewed on 2024-03-09 (or after a 4-day gap) gets strict No for a 2024-03-10 event, with merge gap 30 or 0 alike. In 9,000 random patient-events, changing the merge gap (0, 30, 365) never changed a strict or loose answer.
- Why it matters: renewals at a visit just before the event are common; long-term users become No. Merging was asked for so refill gaps do not break exposure; as built it only changes the "period start" and "days since period start" columns. The why text says "Stopped before the event" and does not mention the renewal set aside (only the "Orders not counted for an event" sheet does).
- Reproduced: `audit/p13_renewal.js`; merge line of `audit/p11_fuzz_goodrng.out.txt`.
- Where: tools-a.js lines 1113-1117 (blackout and event-day rows are removed before `merge`).
- Fix: merge orders that start on or before the event first, then apply the event-day and blackout rule only to a period's first start (a renewal that continues a period within the merge gap keeps the patient on the drug); mention set-aside renewals in the why text. Needs the user's confirmation of the intended rule.

### DA-5 (medium) The discontinue-reason column excludes whole orders that were taken
- What happens: an aspirin order from 2023-01-01 to 2024-06-01 with discontinue reason "Patient declined further therapy" is removed entirely, so the patient is No at a 2024-03-10 event. The same default applies to reasons containing "duplicate", "error", "refused", "void" and others.
- Why it matters: a discontinue reason says why the order ended, not that it was never taken. The design asked to drop cancelled, entered-in-error and patient-not-taking statuses.
- Reproduced: `audit/p09_new_rules.js` part E.
- Where: `DE_STATUS_OUT` (tools-a.js line 822) is applied to both `status` and `reason` in `catOf` (line 1000 onward).
- Fix: default every discontinue-reason value to Keep except clear "entered in error" or "wrong patient"; keep the status defaults.

### DA-6 (medium) Unknown can contradict the loose answer and the medication evidence
- What happens: with the Encounters table chosen (the automatic choice when given), a patient whose aspirin order stopped 60 days before the event but who has no encounter row gets strict Unknown and loose Yes. Without encounters, an Unknown lookback (30) shorter than the loose window (90) gives the same contradiction. An open order of another drug running since 2015 does not count as a record, while an open order of the drug of interest does.
- Why it matters: Unknown usually means "missing" and is dropped or imputed; a patient with a documented order in the last 90 days is not missing, and the strict and loose columns disagree on whether data exist.
- Reproduced: `audit/p09_new_rules.js` part D; `audit/p04_counts.js` parts D and E.
- Where: tools-a.js line 1134.
- Fix: do not turn strict No into Unknown when the patient has an order of the drug or any medication record in the lookback (or when loose is Yes), whatever the mode; count open orders of any drug that span the lookback the same way.

### DA-7 (medium) Apply cannot set a choice for blank route, form, status or class values
- What happens: choosing Exclude for "Route: (blank)" or "Status: (blank)" and pressing Apply writes "Route: (blank) | exclude", but the run reads it under another key: nothing is excluded and the page shows Keep again.
- Why it matters: excluding blank status or route is a common choice; it is silently lost.
- Reproduced: `audit/p02_choices.js` (answers stay Yes,Yes,Yes; rows excluded 0; list shows keep again).
- Where: `deChoices` maps only a whole line "(blank)" to the blank key (tools-a.js line 824); `catOf` keys a blank value as "route:" (line 1001); app.js line 754 writes "Column: (blank)".
- Fix: in `deChoices`, turn "Column: (blank)" into the key "column:"; add a test that Apply on a blank value changes the answer.

### DA-8 (medium) An older saved pipeline step with no saved settings now runs for aspirin
- What happens: the older "Cohort: comorbidity, drugs and follow-up time" template had an Exposure windows step with no settings, which used the DOAC and warfarin default. A pipeline saved with that step never opened now runs the new rules with the default drug "aspirin", with no message.
- Why it matters: re-running an older analysis gives a different drug without warning.
- Reproduced: last line of `audit/p12_legacy_goodrng.out.txt` (old copy: DOAC and Vitamin K antagonist columns; new copy: Aspirin columns).
- Where: legacy detection `P.look !== undefined` (tools-a.js line 940).
- Fix: when a loaded pipeline file has an `exposure` step with neither `drugs` nor `rules` saved, run the older rules or stop with a message; make new steps always save `rules` or `drugs`.

### DA-9 (low) Summary and Changed rows double-count open orders ended by days supply
- What happens: an open order ended by days supply is counted in "No stop date (still on)" and in "Open orders ended by days supply", and listed twice in Changed rows. A row with an unreadable days supply is listed as "still on" in Changed rows and also in Removed rows.
- Why it matters: a methods text built from the Summary would overstate orders treated as still on (200,000-row run: 11,679 "still on" includes the 7,789 ended by supply).
- Reproduced: `audit/p04_counts.js` parts A and B; `audit/p10_perf_check.out.txt`.
- Where: tools-a.js line 1049 logs `open` before the supply step (1057-1060).
- Fix: log "still on" only for orders that stay open; log nothing as changed for a row that is then removed.

### DA-10 (low) Days supply end is one day longer than the supply
- What happens: an order from 2024-01-01 with 30 days supply covers an event on 2024-01-31 (31 calendar days).
- Why it matters: a convention that slightly raises Yes counts; it is not stated.
- Reproduced: `audit/p09_new_rules.js` part B.
- Where: tools-a.js line 1060.
- Fix: use start + supply × (refills + 1) − 1 as the last covered day, or keep it and state it in the Summary and README.

### DA-11 (low) Some why texts are misleading
- What happens: a patient with only lisinopril and a row with a blank drug name gets "No usable rows for the drug: 1 removed (blank drug name)", though a blank name is not known to be the drug. A renewal set aside by the blackout is not mentioned (see DA-4).
- Reproduced: `audit/p04_counts.js` part C; `audit/p13_renewal.js`.
- Where: `outBy` (tools-a.js line 1015) is filled for blank-name rows and used in the why text (line 1127).
- Fix: do not count blank-name rows as rows for the drug; add "(1 order started in the blackout was not counted)" to the why text.

### DA-12 (low) Typed choices that match nothing are ignored without a word
- What happens: "asprin 81 | exclude" (typo) or "Order Status: Active | exclude" (column header instead of the step label "Status") changes nothing and gives no note. A drug name with a line break in the cell cannot be set by Apply (the written line is split in two).
- Reproduced: `audit/p02_choices.js`.
- Where: `deChoices` (tools-a.js line 824) and its users (lines 982, 997); app.js line 754.
- Fix: list unmatched choice lines in a note; accept the column header as well as the step label; replace line breaks in keys with spaces in chooseApply.

## Verdict

Not ready to push as is. The engine matches its own rules, is fast, and older setups keep their answers, but DA-1 (estrogen names missed by the default group word) hits the headline use (estrogen at stroke), and DA-2 to DA-8 can each move patients between Yes, No and Unknown without a warning. DA-4 and DA-6 need the user's decision on the intended rule before fixing.
