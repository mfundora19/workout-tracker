# app/data/ — your export & import files

Keep your Excel exports, CSV exports and JSON backups in this folder.

- **Export** (Data → Export Excel / JSON / CSV): your browser saves downloads to
  its own Downloads folder — move the files here afterwards for safekeeping.
- **Import** (Data → Import): pick files from here when restoring on this
  computer or after moving them to another machine.

Storage is separate for the local `file://` copy, a hosted HTTPS address,
different domains and different browser profiles. To move workouts between
them manually, export a JSON backup in the old one and import it in the new
one. Focus never syncs or uploads data automatically.

Backups are plain files with your personal health data. Keep them private and
never commit them: the repository ignores `app/data/` exports and any root
`data/` folder. Import limits: `.json` and `.xlsx`/`.xls` files up to 10 MB and
20,000 records; larger files are rejected before parsing.

Suggested filenames (the app already names them this way):

```
focus-export-2026-08-07.xlsx     ← for Google Sheets / Excel
focus-workout-2026-08-07.json    ← full backup, moves between computers
focus-workouts-2026-08-07.csv    ← simple spreadsheet
```
