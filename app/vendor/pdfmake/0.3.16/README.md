# Local pdfmake runtime

Focus loads these files only when the user exports a PDF report:

1. `pdfmake.min.js` defines the global `pdfMake`.
2. `fonts_barlow.js` registers the Barlow font files in pdfmake's virtual
   file system and adds the `Barlow` and `BarlowDisplay` font families.

`fonts_barlow.js` is generated from the TTF files in `fonts/` (Barlow,
SIL Open Font License 1.1, see `fonts/OFL.txt`). It embeds the fonts as
base64 so exports work from `file://` without fetch or network access.

`vfs_fonts.js` is the unmodified upstream Roboto bundle kept as part of the
pinned pdfmake distribution. Focus does not load it.

Do not add these scripts to `index.html`. Do not load them during normal app
startup. Do not replace them with CDN URLs or remote fonts.

The wrapper that loads them lazily is `app/js/pdf/pdf-loader.js`. Report
architecture and maintenance rules are documented in
`app/js/pdf/README.md` and `app/docs/EXPORT-GUIDELINES.md` §7.
