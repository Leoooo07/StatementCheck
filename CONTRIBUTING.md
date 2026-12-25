# Contributing to StatementCheck

Use [GitHub issues](https://github.com/Leoooo07/StatementCheck/issues/new) to report an incorrect result. Share the smallest fictional CSV that reproduces it, your opening balance and row order, the expected result, what appeared instead and the browser version.

Please keep bank statements, invoices, personal details, credentials and real identifiers out of public comments, commits and screenshots.

## Test a change

1. Keep the calculation functions in the embedded `engine` script. Render imported fields as text and keep the tool usable offline.
2. Add a focused regression test in `test.cjs`. Run `node --test test.cjs` with Node.js 24 or newer.
3. Open `StatementCheck.html` and check the example in the README, then load a fictional file. Check invalid input, filters, export and reset. Verify keyboard navigation and narrow screens for interface changes.
4. In your pull request, describe how the user-visible result changed and which checks you ran.
