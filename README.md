# TAL: clinical research tools

TAL cleans, combines and prepares clinical research data in your browser. It works offline, has no server and uploads nothing.

## Start

Open `index.html` in Chrome or Edge.

## Import data

There are two ways, and both read .xlsx, .xls and .csv files:

1. **Data screen:** add your files once and use them in every tool.
2. **Inside a tool:** press **Import file**, or drop a file on the table box.

The Search builder, Number checker and Acronym checker take typed text, so they have no file import.

## Your own lists

Load the list like any other file, then choose it under **Tables** in the tool. All lists are optional.

| Tool | List | Columns |
|---|---|---|
| Medication normalizer, Drug at event, Medication adherence | Drugs | Name (brand or other), generic name, class, group. Generic name alone is enough |
| Comorbidity scores | ICD-10-CM codes | Code |
| Logic checker | Allowed ranges | Column name, lowest, highest |
| Report text miner | Findings | Finding, words to look for |
| De-identifier | Names to remove from free text | One or more name columns |

Your list is used before the built-in one. Each tool says how many entries it read and how many it skipped.

## Patient ID

Every tool uses MRN by default. Study IDs and a key are made only when you ask for them, in Labs or the De-identifier.

## Save results

- Each file holds one sheet. A result with several tables is saved as a .zip of one-sheet files.
- A result too long for one Excel sheet is split into part files.
- The De-identifier's key is always a separate file. Store it as your IRB says.

## Row limits

Most tools handle 1,000,000 rows. The slowest is the Duplicate finder: 13 seconds at 500,000 rows and 43 at 1,000,000. From 20,000 rows, tools and pipelines run in the background and can be cancelled. Labs and Imaging reports run on the page. Measured times are in [the per-tool audit](tool-audits/32-per-tool-audit.md#row-limits).

## Patient data

Never commit real patient data. `.gitignore` blocks spreadsheets and CSV files. Check with your IT department and IRB before you load real data. Results need review: TAL is not a validated clinical device.

## Development

| Path | Contents |
|---|---|
| `index.html` | The built app |
| `source/app/` | Source code and tests (`t_*.js`) |
| `source/app/ala/` | Aneurysm imaging reports module |
| `source/app/sgs/` | Copy of the figure engine |
| `source/app/fixtures/` | Made-up data for tests only, never in the built app |
| `tool-audits/` | Audits, newest: `32-per-tool-audit.md` |
| `docs/working-notes.md` | Older design notes |

Build:

```
cd source/app
python3 build.py
cp index.html ../../index.html
```

Test: run `node t_<name>.js` in `source/app` after a build. The page tests need `jsdom`.
