# TAL: clinical research tools

TAL cleans, combines and prepares clinical research data in your browser. It works offline, has no server and uploads nothing.

## Start

Open `index.html` in Chrome or Edge.

## Import data

There are two ways, and both read .xlsx, .xls and .csv files:

1. **Data screen:** add your files once and use them in every tool.
2. **Inside a tool:** press **Import file**, or drop a file on the table box.

The Search builder, Number checker and Acronym checker take typed text, so they have no file import.

## Patient ID

Every tool uses MRN by default. Study IDs and a key are made only when you ask for them, in Labs or the De-identifier.

## Save results

- Each file holds one sheet. A result with several tables is saved as a .zip of one-sheet files.
- A result too long for one Excel sheet is split into part files.
- The De-identifier's key is always a separate file. Store it as your IRB says.

## Row limits

Most tools handle 1,000,000 rows. The Propensity matcher slows down above about 50,000 rows and the Duplicate finder above about 500,000. Measured times are in [the per-tool audit](tool-audits/32-per-tool-audit.md#row-limits).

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
| `lab-cleaner-offline.html`, `source/*.js` | Older stand-alone lab cleaner. It does not follow the rules above |

Build:

```
cd source/app
python3 build.py
cp index.html ../../index.html
```

Test: run `node t_<name>.js` in `source/app` after a build. The page tests need `jsdom`.
