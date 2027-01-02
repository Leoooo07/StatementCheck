# StatementCheck

[**Try the live example**](https://hemantlabs.github.io/StatementCheck/StatementCheck.html) · [Test results](https://github.com/hemantlabs/StatementCheck/actions/workflows/check.yml)

Set the closing balance to 12256. The statement closes correctly, but record 4 is ₹25 short.

![Sample view of StatementCheck](./preview.jpg)

**Where does the running balance stop adding up?** Check an INR bank statement against its opening balance and an optional closing balance from the bank. Common bank export layouts are read without renaming columns. Each result shows the expected balance, the recorded amount and the gap for one transaction.

[**Download StatementCheck.html**](https://github.com/hemantlabs/StatementCheck/releases/latest/download/StatementCheck.html) · [Release notes](https://github.com/hemantlabs/StatementCheck/releases/latest) · [Source ZIP](https://github.com/hemantlabs/StatementCheck/archive/refs/heads/main.zip) · [Give feedback](https://github.com/hemantlabs/StatementCheck/issues/new?template=feedback.yml)

Open the downloaded HTML file in a desktop browser. It starts with fictional records and runs offline. The source ZIP includes the tests.

## Find the first break

[Open Balance replay](https://hemantlabs.github.io/StatementCheck/StatementCheck.html#replay). Step from record 4 to 5. The next movement adds up locally, yet the ₹25 shortfall remains. Replaying from the opening balance gives ₹12,281 at the end, against ₹12,256 recorded.

The slider follows the full statement in analysis order, independent of search and filters. The cumulative gap is recorded minus rebuilt. A later offset can bring it to zero without resolving the underlying errors. No transactions are edited.

## Try the example

1. The example starts at ₹10,000. Seven transactions end with a recorded balance of ₹12,256.
2. Select **Balance gap**. Record 4 shows an expected ₹12,790.50 and a recorded ₹12,765.50. The difference is **−₹25**. Check that movement against the source before making any adjustments.
3. Select **Repeated reference**. Both postage entries use TX204. A shared reference is a review signal, and the two entries may be legitimate. Choose **Export view** to save the filtered rows.
4. Enter `12256` in **Closing INR (optional)** and choose **Update current report**. The closing amount matches, while the ₹25 row gap remains. Change the target to `12256.01` to see a one-paisa shortfall.

Checking a missing refund? Review the flagged rows, choose **Export view** and [import the credits into RefundTally](https://github.com/hemantlabs/RefundTally#bring-bank-credits-from-statementcheck). Confirm the reference before linking a credit. [Explore all six tools](https://hemantlabs.github.io/hemantlabs/) · [GitHub profile](https://github.com/hemantlabs).

## Use your own data

Choose the CSV your bank gives you. StatementCheck finds the header and shows which column it read for each field before you load anything.

```csv
Kite Studio LLP
Txn Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance
01/06/26,Opening deposit,TX201,,"5,000.00","15,000.00"
02/06/26,Studio rent,TX202,"3,500.00",,"11,500.00"
,Total,,"3,500.00","5,000.00",
```

Here it reads records 3 and 4 and lists records 1 and 5 as left out. Enter `10000` as the opening balance. Both entries reconcile.

| In the file | How it is read |
| --- | --- |
| Separate debit and credit columns, under names such as Withdrawal Amt., Deposit, Paid out or DR | One side per entry |
| One amount column | A Dr/Cr column, `500.00 Dr`, or a minus sign for debits |
| Account details, repeated headers, carried balances, totals and notes | Left out and listed, so you can check them |
| An opening balance line at the start of the period | Filled in for you to confirm |
| Column names it does not know | Open **Change columns or see left-out records** and choose each one |

An entry that could be a transaction is never left out quietly. A bad date or amount stops the load and names the record. These layouts were tested with fictional files, and a bank can change its format at any time, so compare the column list with your statement. This reads a statement from the bank. In your own ledger of a bank account, debit and credit are the other way round.

You can also fill in the plain layout. **Example CSV** downloads it. Save it as UTF-8 and use commas, semicolons or tabs throughout.

```csv
date,description,debit,credit,balance,reference
2026-06-01,Opening deposit,,5000,15000,TX201
2026-06-02,Studio rent,3500,,11500,TX202
```

Choose the file first. Enter the balance immediately before its earliest transaction, optionally enter the closing balance from the bank for that same period, check the order of the rows and click **Load CSV**. The order is set from the first and last dates when they differ. By default, **Newest first** reverses every row, including entries with the same date. If the order inside each day differs, [set it separately](#when-dates-and-transactions-run-in-opposite-directions). Use **Update current report** to change these settings for the data on screen.

- Use exactly one positive debit or credit per transaction. Leave the other blank or zero. Use a leading minus sign for an overdraft.
- The optional reference column helps spot repeated identifiers. Empty references and placeholders such as `0000` are ignored. Record numbers count every record in the file, including the header, and skip entirely blank ones.
- Expected balance equals the previous recorded balance plus credit minus debit. The gap equals recorded minus expected. Calculations restart from each recorded balance to isolate discrepancies. Two opposing gaps can cancel in the net total, so check the gap count too.
- Review date reversals in the source. The tool never sorts transactions by date or changes a bank record.

## Try a semicolon statement

Save these fictional rows as a UTF-8 CSV. Select the file, enter opening **0** and closing **1200.74**, choose **Oldest first** and load it. You should see two transactions and no balance gaps.

~~~csv
date;description;debit;credit;balance;reference
01/06/2026;"Kite; East, shop";;1200.99;1200.99;R1
2026-06-02;Fee;0.25;;1200.74;R2
~~~

**Export view** always writes a comma-separated report for RefundTally. Selecting a replacement file pauses export and updates to the previous report until the new file loads successfully. If a file fails, correct it and select it again, or choose **Clear & load example** to discard the previous report.

## When dates and transactions run in opposite directions

This fictional export lists 2 June first, but the refund came before the fare on that day.

```csv
date,description,debit,credit,balance,reference
2026-06-02,Refund,,50,150,A
02/06/2026,Fare,20,,130,B
2026-06-01,Deposit,,100,100,C
```

1. Choose the file, enter opening `0` and closing `130`, and set **File order** to **Newest first**. Leave **Within each day** at **Same as file order** and choose **Load CSV**. The fare is processed before the refund. The report shows two gaps and a ₹150 close.
2. Set **Within each day** to **Oldest first** and choose **Update current report**. Records 4, 2 and 3 now run in posting order. The closing balance is **₹130** with no gaps. The export retains the original record numbers and date text.

For the opposite layout, choose **Oldest first** for the file and **Newest first** within each day. Only consecutive rows for the same calendar date are grouped. Verify the sequence against the source before changing it. A smaller gap alone cannot establish posting order.

## Check for a missing final entry

For the two rows above, enter `10000` as the opening balance and `12000` as the closing balance. Both rows reconcile, but the recorded ₹11,500 is ₹500 below the bank’s figure. Check the statement period, file order and final transactions before drawing conclusions.

The closing check uses the last recorded balance in the full report after applying the chosen row order. It appears separately from row flags, filters and CSV exports. A match can still hide offsetting omissions. Leave the field blank to skip this check, or enter `0` to check for a zero balance. Selecting a new file clears both balance inputs.

## File limits and privacy

- Dates are read day first: 01/06/2026, 1-6-26, 1 Jun 2026 or 2026-06-01. Use INR amounts with at most two decimals. Quote amounts containing commas. Money is calculated in integer paise.
- Each file supports up to 5 MB, 20,000 records and 100 columns. Individual amounts can be up to ₹100 crore in magnitude.
- Headline totals describe the full file. **Export view** includes every page of the filtered view. Import IDs as text in your spreadsheet to keep leading zeros.
- Clear the report or close the tab when finished. Your local input and downloaded files remain on disk. Keep private files outside the repository.

## Contribute

See how a report about [date formats in transaction search](https://github.com/hemantlabs/StatementCheck/issues/1) led to a [merged fix by @Devesh-Yadav10](https://github.com/hemantlabs/StatementCheck/pull/2). Before starting a change, check [open pull requests](https://github.com/hemantlabs/StatementCheck/pulls) and read the [contribution guide](./CONTRIBUTING.md).

Run `node --test test.cjs` using Node.js 24 or newer. The tests use the embedded engine and a minimal DOM to exercise the page controls.

Built with AI assistance. CSV and INR helpers are adapted from [PaisePair](https://github.com/hemantlabs/PaisePair). [MIT license](./LICENSE)
