# Tool 7: Time-to-event builder — read-only audit

Date: Dec 16, 2026. Scope: Time-to-event builder only (`source/app/tools-a.js` lines 402–445). No code or tests changed.
Evidence: `07-time-to-event-builder-repro.js` (made-up data only), output in `test-results/07-time-to-event-builder-repro.txt`.
Run: `node tool-audits/07-time-to-event-builder-repro.js source/app`.

## What the tool does
Per cohort row: time zero = index date. Candidate end dates are the event (cohort column, or the earliest events-table date after index), death, last follow-up, study end, and index + maximum days. The earliest wins (on a tie the higher event code wins). Writes Time, Event (1/0/2), End date, End reason, plus tiles and a Kaplan-Meier curve. Whole calendar days (`RT.days`, core.js:38).

Sample data: no event date column is guessed, so it reports 0 events for 35 patients with no warning (deaths are censored by default).

## Confirmed defects (each reproduced)

| # | Severity | Finding | Where | Repro |
|---|---|---|---|---|
| T1 | High | A cohort event date before index (2023-01-01) hides a real later event in the events table (2024-01-01): result Event 0, censored at last seen. | line 424 keeps the earlier date, line 425 then drops it | check 1 |
| T2 | High | Death on the index day is ignored, even with "Death counts as the event": 366 days, Event 0. | line 427 `d > s` | check 2 |
| T3 | High | Death before index is ignored silently: patient shows 366 days alive, no note. | line 427 | check 3 |
| T4 | High | Leading zeros: patient 00123 gets patient 123's events-table event. | `RT.mrn` lines 417, 424 | check 8 |
| T5 | High | A cohort row with a blank ID picks up events-table rows with a blank ID. | lines 417, 424 | check 9 |
| T6 | High | A known event or death after the last follow-up date is dropped: event Sep 1, last seen Jun 1 gives Event 0 at Jun 1; same for death counted as the event. No count. | line 432 (earliest date wins) | checks 4, 4b |
| T7 | Moderate | Unreadable event or death dates ("unknown", "deceased") are treated as none, with no count. | lines 423, 427 | check 6 |
| T8 | Moderate | Repeated cohort rows count as separate patients and events (2 patients, 2 events for one person). | line 420 (no check) | check 7 |
| T9 | Moderate | A saved column missing in a new file is swapped for a guess ("Death date" → "Date of death", "Last seen" → "Last visit") without saying so. | core.js:126 | check 16 |
| T10 | Moderate | No event column and no events table: the tool still runs and shows "0 events" with no warning (this is what the sample does). | lines 423–426, 441 | check 0 |
| T11 | Low | Only the first 6 groups get a curve; the rest are dropped with no note. | line 440 `.slice(0, 6)` | check 11 |
| T12 | Low | Events-table dates before index are dropped without being counted (the cohort column ones are counted). | line 417 then 424 `d > s` | check 10 |
| T13 | Low | A negative maximum follow-up is accepted and turns every patient into "end before index". | line 430 | check 12 |
| T14 | Low | "Median follow-up" is the plain median of all times, events included (times 10, 20, 731 show 20). The usual measure is the reverse Kaplan-Meier median. | line 441 | check 15 |

## Potential risks (need his rule)
- R1 Events on the index day are excluded (check 14, counted in the note). Some designs count day 0.
- R2 Event and death on the same day with "competing event": death wins and the event is lost (check 5). The more common rule counts the event.
- R3 With no last follow-up but a study end date, patients are followed to study end (check 13), which assumes complete follow-up.
- R4 A "maximum follow-up" of 0 is accepted (check 12b); every patient ends at day 0.
- R5 The curve treats competing deaths as censored (the tool says so); a cumulative incidence curve would be the matching method.
- R6 Months and years use 30.4375 and 365.25 days; fine but should be stated in the notes.

## Performance
100,000 patients and 25,000 event rows with 3 groups: about 0.5 s.

## Test coverage
Only the smoke run in `t_run.js`; no value checks for T1–T14.

## Recommended fixes (none made)
1. T1, T12: take the earliest event after index from all sources; count every event dropped for being before index.
2. T2, T3: count death on day 0 (time 0); flag and exclude death before index as a data error, with a count.
3. T4, T5: merger ID rules (zeros and case kept, `123.0` → `123`, blank never matches), with counts.
4. T6: flag rows where an event or death is after last follow-up, and ask how to treat them (Q1). Until then, count them.
5. T7: count unreadable dates per column in the notes.
6. T8: warn and count repeated patient IDs (one row per patient is the stated input).
7. T9: refuse a missing saved column (`strictCols`).
8. T10: warn when no event source is chosen.
9. T11, T13, T14: note dropped groups, refuse negative maximum, add reverse Kaplan-Meier median follow-up (keep the plain median labelled as such).
10. Regression tests for each.

## Questions for Selim
- Q1 When an event or death is recorded after the last follow-up date, should it count (extend follow-up to that date) or be censored at last follow-up and flagged?
- Q2 Does an event on the index day count (time 0), or stay excluded?
- Q3 With competing deaths, if the event and death fall on the same day, which wins?
