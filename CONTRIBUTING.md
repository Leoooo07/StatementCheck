# Contributing to StatementCheck

## Make a first contribution

**Try the sample.** [Download StatementCheck.html](https://github.com/hemantlabs/StatementCheck/releases/latest/download/StatementCheck.html) and check record 4’s ₹25 gap and the independent closing balance. [Share feedback](https://github.com/hemantlabs/StatementCheck/issues/new?template=feedback.yml) if a step is confusing or the figures differ. You can help without writing code.

**Worked example.** [Search using either date format](https://github.com/hemantlabs/StatementCheck/issues/1) is resolved. Read its reproduction steps alongside the regression tests in `test.cjs`. Check [open issues](https://github.com/hemantlabs/StatementCheck/issues) and [pull requests](https://github.com/hemantlabs/StatementCheck/pulls) for current work before starting.

1. Fork the repository and create a branch from `main` in your fork.
2. Open `StatementCheck.html` locally to reproduce the behaviour. For code changes, add a focused case to `test.cjs` and run `node --test test.cjs` with Node.js 24 or newer.
3. Open a pull request against `hemantlabs/StatementCheck` on `main`. Link the issue and show how to check the result with fictional data. Documentation corrections can include a manual check instead.

## Report a problem

Share the smallest fictional CSV that reproduces the problem, the invented opening and closing balances and row order, the expected and actual results and the browser version.

Please keep bank statements, invoices, personal details, credentials and real identifiers out of public comments, commits and screenshots.

## Project checks

Keep calculation functions in the embedded `engine` script inside `StatementCheck.html`. Render imported fields as text and keep the tool usable offline.

For interface changes, try the README example and a fictional file. Check invalid input, filters, export and reset. Verify keyboard navigation and narrow screens.
