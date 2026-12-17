# Local pdfmake runtime

Focus loads these files only when the user exports a PDF report:

1. `pdfmake.min.js` defines the global `pdfMake`.
2. `vfs_fonts.js` registers the bundled Roboto font files in pdfmake's
   virtual file system.

Do not add these scripts to `index.html`. Do not load them during normal app
startup. Do not replace them with CDN URLs or remote fonts.

The wrapper that loads them lazily is `app/js/pdf/pdf-loader.js`. Report
architecture and maintenance rules are documented in
`app/js/pdf/README.md` and `app/docs/EXPORT-GUIDELINES.md` §7.
