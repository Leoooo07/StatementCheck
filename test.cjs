'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname,'StatementCheck.html'),'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi)].map(m=>m[1]);
const lib = vm.runInNewContext(scripts[0]+'\nreport');
const {analyse, sample, summary, select, exportRows} = lib;

function page() {
  function node() {
    return {
      style:{}, children:[], files:[], textContent:'', value:'',
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children=children; },
      setAttribute(k,v) { this[k]=v; },
      click() { this.onclick?.(); }, focus(){}, remove(){}
    };
  }
  const ids = Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(m=>[m[1],node()]));
  const document = {getElementById:k=>ids[k], createElement:node, body:node()};
  const context = vm.createContext({document, TextDecoder, Blob, URL:{createObjectURL:b=>b,revokeObjectURL(){}},setTimeout:f=>f()});
  for (const script of scripts) vm.runInContext(script,context);
  return {ids, downloads:document.body.children};
}

const header='date,description,debit,credit,balance,reference\n';
test('sample isolates a single gap and flags both repeated entries',()=>{
  const rows=analyse(sample,'10000');
  const info=summary(rows);
  assert.equal(info.net,-2500);
  assert.equal(info.closing,1225600);
  assert.equal(info.issues,3);
  assert.equal(info.count,1);
  assert.equal(rows[2].gap,-2500);
  assert.equal(rows[3].gap,0);
  assert.equal(select(rows,'Repeated reference','').length,2);
  assert.equal(select(rows,'Balance gap','TX203')[0].line,4);
});
test('newest-first source reverses same-day rows while retaining record numbers',()=>{
  const lines=sample.split('\n');
  const rows=analyse([lines[0],...lines.slice(1).reverse()].join('\n'),'10000','newest');
  assert.equal(rows[0].line,8);
  assert.equal(rows[2].line,6);
  assert.equal(summary(rows).count,1);
});
const mixedDays = header + [
  '2026-06-02,Refund,,50,150,A',
  '02/06/2026,Fare,20,,130,B',
  '2026-06-01,Deposit,,100,100,C'
].join('\n');

test('newest dates with oldest entries first each day preserve source records and closing',()=>{
  const reversed=summary(analyse(mixedDays,'0','newest'),'130');
  assert.equal(reversed.count,2);
  assert.equal(reversed.closingGap,2000);
  const rows=analyse(mixedDays,'0','newest','oldest');
  assert.deepEqual(Array.from(rows,r=>r.line),[4,2,3]);
  assert.equal(summary(rows,'130').closingGap,0);
  assert.equal(summary(rows).issues,0);
  assert.match(exportRows(rows),/3,"02\/06\/2026","Fare","B",20,0,130,130,0,"OK"/);
});

test('oldest dates with newest entries first each day keep genuine gaps and duplicate flags',()=>{
  const text=header+[
    '2026-06-01,Fee,0.04,,-0.02,R',
    '2026-06-01,Refund,,0.02,0.02,X',
    '2026-06-02,Fare,1,,0.97,R',
    '2026-06-02,Deposit,,2,1.97,Y'
  ].join('\n');
  const rows=analyse(text,'0','oldest','newest');
  assert.deepEqual(Array.from(rows,r=>r.line),[3,2,5,4]);
  assert.deepEqual(Array.from(rows,r=>r.gap),[0,0,-1,0]);
  assert.equal(select(rows,'Repeated reference','').length,2);
  assert.equal(summary(rows,'0.97').closingGap,0);
});

test('a same-day override never sorts nonadjacent dates or hides a date reversal',()=>{
  const text=header+'2026-06-02,A,,1,1,\n2026-06-01,B,,2,3,\n2026-06-02,C,,3,6,';
  const rows=analyse(text,'0','oldest','newest');
  assert.deepEqual(Array.from(rows,r=>r.line),[2,3,4]);
  assert.equal(select(rows,'Date order','')[0].line,3);
  assert.throws(()=>analyse(text,'0','oldest','guess'),/same-day/i);
});

test('load, update, filter, export and reset respect the order within a day',async()=>{
  const {ids,downloads}=page();
  assert.equal(ids.withinDay.value,'file');
  ids.file.files=[new Blob([mixedDays])]; ids.file.onchange();
  ids.opening.value='0'; ids.closing.value='130';
  ids.order.value='newest'; ids.withinDay.value='oldest';
  await ids.load.onclick();
  assert.match(ids.caption.textContent,/oldest first within each day/);
  assert.match(ids.closingCheck.textContent,/matches/);
  ids.filter.value='Balance gap'; ids.filter.onchange();
  assert.equal(ids.export.disabled,true);
  ids.withinDay.value='file'; ids.apply.click();
  assert.equal(ids.body.children.length,2);
  assert.match(ids.closingCheck.textContent,/₹20\.00 above/);
  ids.withinDay.value='oldest'; ids.apply.click();
  assert.equal(ids.body.children.length,0);
  ids.filter.value='all'; ids.filter.onchange();
  ids.export.click();
  const csv=await downloads[0].href.text();
  assert.deepEqual(csv.trim().split('\r\n').slice(1).map(r=>r.split(',')[0]),['4','2','3']);
  ids.reset.click();
  assert.equal(ids.withinDay.value,'file');
  assert.equal(ids.order.value,'oldest');
  assert.match(ids.signal.textContent,/1 balance gap/);
});

test('overdraft, zero, blank references and paise work across leap day',()=>{
  const text=header+'29/02/2024,"Tea, rolls",0.05,0,-0.03,\r\n01/03/2024,Refund,,0.03,0,';
  const rows=analyse(text,'0.02');
  assert.equal(summary(rows).issues,0);
  assert.equal(rows[1].expected,0);
  assert.ok(exportRows(rows).includes(',-0.03,-0.03,0,'));
});
test('reject invalid movements, dates, order options and opening balances',()=>{
  for (const part of ['1,2,1,',',,1,','0,0,1,','-1,,1,',',1.009,1,',',1,,']) {
    assert.throws(()=>analyse(header+'2026-03-03,Test,'+part,'0'));
  }
  assert.throws(()=>analyse(sample,''));
  assert.throws(()=>analyse(sample,'0','guess'));
  assert.throws(()=>analyse(sample.replace('2026-06-01','2026-02-30'),'0'));
});
test('offsetting gaps still flag both rows and a date reversal',()=>{
  const rows=analyse(header+'2026-01-20,A,,10,9,\n2026-01-19,B,,1,11,','0');
  assert.equal(summary(rows).net,0);
  assert.equal(summary(rows).count,2);
  assert.equal(select(rows,'Date order','').length,1);
});
test('mixed case references match and user text remains literal on export',()=>{
  const rows=analyse(header+'2026-02-01,=SUM(1),1,,1,@abc\n2026-02-01,X,1,,0,@ABC','2');
  assert.equal(summary(rows).issues,2);
  const csv=exportRows(rows);
  assert.ok(csv.includes("'=SUM(1)") && csv.includes("'@ABC"));
});
test('page requires the real opening balance, filters and exports the gap', async()=>{
  const {ids,downloads}=page();
  ids.file.files=[new Blob([sample])]; ids.file.onchange();
  assert.equal(ids.opening.value,'');
  await ids.load.onclick();
  assert.equal(ids.mode.textContent,'Example data');
  ids.opening.value='10000';
  await ids.load.onclick();
  assert.equal(ids.mode.textContent,'Local data');
  ids.filter.value='Balance gap'; ids.filter.onchange();
  assert.equal(ids.body.children.length,1);
  ids.export.click();
  const out=await downloads[0].href.text();
  assert.match(out,/Card settlement/);
  assert.equal(out.trim().split('\r\n').length,2);
  ids.reset.click();
  assert.equal(ids.body.children.length,7);
});

test('malformed UTF-8 and wrong headers preserve the previous report',async()=>{
  const {ids}=page(), before=ids.body.children.length;
  for (const file of [new Blob([new Uint8Array([0xff,0xfe])]),new Blob(['a,b\n1,2']),new Blob(['""X,,\n']),{size:5000001}]) {
    ids.file.files=[file];
    await ids.load.onclick();
    assert.equal(ids.body.children.length,before);
    assert.ok(ids.error.textContent.length);
    assert.equal(ids.load.disabled,false);
  }
});
test('a stale read cannot replace a reset report',async()=>{
  const {ids}=page();
  let done;
  ids.file.files=[{size:12,arrayBuffer:()=>new Promise(resolve=>{done=resolve;})}];
  const pending=ids.load.onclick();
  ids.reset.click();
  done(await new Blob([sample]).arrayBuffer());
  await pending;
  assert.equal(ids.mode.textContent,'Example data');
  assert.equal(ids.reset.hidden,true);
});
test('an empty search disables export and reset clears the query',()=>{
  const {ids}=page();
  ids.search.value='impossible search term';
  ids.search.oninput();
  assert.equal(ids.export.disabled,true);
  ids.reset.click();
  assert.equal(ids.search.value,'');
  assert.equal(ids.export.disabled,false);
});

test('a missing final entry can leave every row balanced but the closing amount short',()=>{
  const rows=analyse(header+'2026-06-01,Deposit,,10.01,10.01,X','0');
  const info=summary(rows,'10.02');
  assert.equal(info.count,0);
  assert.equal(info.issues,0);
  assert.equal(info.net,0);
  assert.equal(info.expectedClosing,1002);
  assert.equal(info.closingGap,-1);
  assert.equal(select(rows,'issues','').length,0);
});

test('an optional closing balance distinguishes blank, zero and invalid input',()=>{
  const rows=analyse(header+'2026-06-01,Fee,1,,0,F','1');
  assert.equal(summary(rows).closingGap,null);
  assert.equal(summary(rows,'  ').expectedClosing,null);
  assert.equal(summary(rows,' 0 ').closingGap,0);
  for (const value of ['1.123','abc','1,23','-','1000000000.01'])
    assert.throws(()=>summary(rows,value),/Expected closing balance/);
});

test('newest-first compares the final same-day overdraft to the paise',()=>{
  const text=header+'2026-06-01,Fee,0.02,,-1000.01,A\n2026-06-01,Deposit,,0.01,-999.99,B';
  const rows=analyse(text,'-1000','newest');
  assert.equal(summary(rows,'-1,000.01').closingGap,0);
  assert.equal(summary(rows,'-1000.02').closingGap,1);
  assert.equal(summary(rows,'-1000').closingGap,-1);
});

test('closing checks stay separate from filtered rows, exports and invalid edits',async()=>{
  const {ids,downloads}=page();
  assert.equal(ids.closingCheck.textContent,'');
  ids.closing.value='12256';
  ids.apply.click();
  assert.match(ids.closingCheck.textContent,/matches/i);
  assert.match(ids.signal.textContent,/1 balance gap/);
  ids.closing.value='12257';
  ids.apply.click();
  const warning=ids.closingCheck.textContent;
  assert.match(warning,/₹1\.00 below/);
  ids.filter.value='Balance gap'; ids.filter.onchange();
  assert.equal(ids.closingCheck.textContent,warning);
  ids.export.click();
  const csv=await downloads[0].href.text();
  assert.equal(csv.trim().split('\r\n').length,2);
  assert.ok(!csv.includes('12257'));
  ids.closing.value='bad'; ids.apply.click();
  assert.match(ids.error.textContent,/closing balance/);
  assert.equal(ids.closingCheck.textContent,warning);
  assert.equal(ids.body.children.length,1);
  ids.closing.value=''; ids.apply.click();
  assert.equal(ids.closingCheck.textContent,'');
});

test('new input and reset clear the previous closing target',async()=>{
  const {ids}=page();
  ids.closing.value='30'; ids.apply.click();
  ids.file.files=[new Blob([header+'2026-06-01,Deposit,,0.01,0.01,A'])];
  ids.file.onchange();
  assert.equal(ids.closing.value,'');
  ids.opening.value='0'; ids.closing.value='0';
  await ids.load.onclick();
  assert.match(ids.closingCheck.textContent,/₹0\.01 above/);
  assert.equal(ids.closingCheck.className,'warn');
  assert.equal(ids.mode.textContent,'Local data');
  ids.reset.click();
  assert.equal(ids.closing.value,'');
  assert.equal(ids.closingCheck.textContent,'');
});

test('complete date search matches both supported source formats, preserving original dates', () => {
  const rows = analyse(header + '2026-06-04,Card settlement,,10,10,A\n04/06/2026,Fee,2,,8,B\n2026-06-05,Deposit,,2,10,C','0');
  for (const query of ['2026-06-04','04/06/2026']) {
    const matches = select(rows,'all',query);
    assert.equal(matches.length,2);
    assert.equal(matches[0].date,'2026-06-04');
    assert.equal(matches[1].date,'04/06/2026');
    const exported = exportRows(matches);
    assert.match(exported,/2026-06-04/);
    assert.match(exported,/04\/06\/2026/);
  }
  assert.equal(select(rows,'all','31/06/2026').length,0);
  assert.equal(select(rows,'all','2026-06').length,2);
  assert.equal(select(rows,'all','Fee').length,1);
  assert.equal(select(rows,'all','B').length,1);
  const demo = analyse(sample,'10000');
  assert.equal(select(demo,'Balance gap','04/06/2026').length,1);
});

test('filtered page date search exports the same row with its original date', async () => {
  const {ids,downloads}=page();
  ids.filter.value='Balance gap'; ids.filter.onchange();
  ids.search.value='04/06/2026'; ids.search.oninput();
  assert.equal(ids.body.children.length,1);
  ids.export.click();
  assert.match(await downloads[0].href.text(),/2026-06-04/);
});

const separated = '\uFEFF\r\n"date";description;debit;credit;balance;reference\r\n' +
  '01/06/2026;"Kite; ""East"", shop";;1,200.99;1,200.99;A\r\n' +
  '2026-06-02;Fee;0.25;;1200.74;B';
test('semicolon statements produce the same comma report and exact paise',()=>{
  const rows=analyse(separated,'0');
  const expected=analyse(header+'01/06/2026,"Kite; ""East"", shop",,1200.99,1200.99,A\n2026-06-02,Fee,0.25,,1200.74,B','0');
  assert.equal(summary(rows,'1200.74').closingGap,0);
  assert.equal(exportRows(rows),exportRows(expected));
  assert.equal(rows[0].description,'Kite; "East", shop');
});

test('only unquoted header separators matter, even with multiline fields and blank records',()=>{
  for (const [sep,other] of [[';',','],[',',';']]) {
    const csv=['"extra'+other+'field"','balance','date','credit','debit','description'].join(sep)+'\n\n'+
      ['x','1.01','2026-06-01','1.01','','"First\nSecond'+sep+' part"'].join(sep);
    const [r]=analyse(csv,'0');
    assert.equal(r.line,2);
    assert.equal(r.gap,0);
    assert.equal(r.description,'First\nSecond'+sep+' part');
  }
});

test('reject mixed headers, wrong row separators, broken quoting and decimal commas',()=>{
  assert.throws(()=>analyse(separated.replace(';balance',',balance'),'0'),/separator/);
  assert.throws(()=>analyse(separated.replace('Fee;0.25','Fee,0.25'),'0'),/Record 3/);
  assert.throws(()=>analyse(separated.replace('0.25','0,25'),'0'),/Record 3/);
  assert.throws(()=>analyse(separated.replace('Fee','"Fee'),'0'),/closing quote/);
});

test('bad replacement cannot export old rows or apply new settings to old data',async()=>{
  const {ids,downloads}=page();
  ids.file.files=[new Blob([sample])];ids.file.onchange();ids.opening.value='10000';
  await ids.load.onclick();
  ids.file.files=[new Blob(['wrong;columns\n1;2'])];ids.file.onchange();
  assert.equal(ids.export.disabled,true);
  ids.opening.value='0';await ids.load.onclick();
  assert.equal(ids.apply.disabled,true);
  ids.search.value='Card';ids.search.oninput();ids.export.click();
  assert.equal(downloads.length,0);
  assert.equal(ids.body.children.length,1);
  ids.file.files=[new Blob([separated])];ids.file.onchange();ids.opening.value='0';ids.closing.value='1200.74';
  await ids.load.onclick();
  assert.equal(ids.apply.disabled,false);
  assert.match(ids.closingCheck.textContent,/matches/);
  ids.search.value='Kite';ids.search.oninput();ids.export.click();
  const bytes=Buffer.from(await downloads[0].href.arrayBuffer());
  assert.deepEqual(bytes,Buffer.from(exportRows(analyse(separated,'0').slice(0,1))));
});

test('reset cancels a pending replacement and restores example export',async()=>{
  const {ids}=page();
  let finish;
  ids.file.files=[{size:20,arrayBuffer:()=>new Promise(resolve=>{finish=resolve})}];
  ids.file.onchange();ids.opening.value='0';
  const read=ids.load.onclick();
  assert.equal(ids.reset.hidden,false);
  assert.equal(ids.export.disabled,true);
  ids.reset.click();finish(await new Blob([separated]).arrayBuffer());await read;
  assert.equal(ids.mode.textContent,'Example data');
  assert.equal(ids.export.disabled,false);
  assert.equal(ids.apply.disabled,false);
});

test('replay preserves a break when the following movement reconciles locally',()=>{
  const r=lib.replay(analyse(sample,'10000'));
  assert.equal(r.first,2);
  assert.equal(r.frames[3].gap,0);
  assert.equal(r.frames[3].drift,-2500);
  assert.equal(r.frames.at(-1).rebuilt,1228100);
});
test('offsetting discrepancies remain visible even with a clean closing balance',()=>{
  const rows=analyse(header+'2026-06-01,One,,10,109,A\n2026-06-02,Two,,10,120,B','100');
  const r=lib.replay(rows);
  assert.equal(r.peak,-100);
  assert.equal(r.frames[1].drift,0);
  assert.equal(r.frames[1].gap,100);
});
test('replay opens at first break, steps forward and jumps back',()=>{
  const {ids}=page();
  assert.equal(ids.scrub.value,'2');
  ids.nextStep.click();
  assert.match(ids.clue.textContent,/carries through/);
  ids.jump.click();
  assert.equal(ids.scrub.value,'2');
});

// Fictional files in common export layouts. Each one opens at 10,000.00 and holds the same three movements.
const layouts = {
  'padded columns and a value date':`Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
01/06/26,Deposit,000000000000000,01/06/26,,"5,000.00","15,000.00"
02/06/26,Studio rent,000000000000000,02/06/26,"3,500.00",,"11,500.00"
04/06/26,Courier,000000000000000,04/06/26,10.50,,"11,489.50"`,
  'account details above and a total below':`Kite Studio LLP,,,,,,
Statement From : 01/06/2026 To : 30/06/2026

S No.,Value Date,Transaction Date,Cheque Number,Transaction Remarks,Withdrawal Amount (INR ),Deposit Amount (INR ),Balance (INR )
1,31/05/2026,01/06/2026,-,Deposit,0.00,5000.00,15000.00
2,02/06/2026,02/06/2026,-,Studio rent,3500.00,0.00,11500.00
3,04/06/2026,04/06/2026,-,Courier,10.50,0.00,11489.50
,,,,Total,3510.50,5000.00,
Generated for a test`,
  'tabs and month names':'Txn Date\tDescription\tRef No./Cheque No.\tDebit\tCredit\tBalance\n1 Jun 2026\tDeposit\tA1\t \t5,000.00\t15,000.00\n2 Jun 2026\tStudio rent\tA2\t3,500.00\t \t11,500.00\n4 Jun 2026\tCourier\tA3\t10.50\t \t11,489.50',
  'printed opening and closing lines':`Tran Date,CHQNO,PARTICULARS,DR,CR,BAL
,,OPENING BALANCE,,,10000.00
01-06-2026,,Deposit,,5000.00,15000.00
02-06-2026,,Studio rent,3500.00,,11500.00
04-06-2026,,Courier,10.50,,11489.50
,,CLOSING BALANCE,,,11489.50`,
  'one amount column and two Dr/Cr columns':`Sl. No.,Date,Description,Amount,Dr / Cr,Balance,Dr / Cr
1,01-06-2026,Deposit,"5,000.00",CR,"15,000.00",CR
2,02-06-2026,Studio rent,"3,500.00",DR,"11,500.00",CR
3,04-06-2026,Courier,10.50,DR,"11,489.50",CR`,
  'a minus sign for debits':`Date;Details;Amount;Balance
2026-06-01;Deposit;5000.00;15000.00
2026-06-02;Studio rent;-3500.00;11500.00
2026-06-04;Courier;-10.50;11489.50`,
  'Dr and Cr inside the amounts':`Date,Particulars,Amount,Balance
01-Jun-2026,Deposit,5000.00 Cr,15000.00 Cr
02-Jun-2026,Studio rent,3500.00 Dr,11500.00 Cr
04-Jun-2026,Courier,10.50 Dr,11489.50 Cr`,
  'repeated headers and carried balances':`Date,Particulars,Debit,Credit,Balance
01/06/2026,Deposit,,5000,15000
,Balance C/F,,,15000
Date,Particulars,Debit,Credit,Balance
,Balance B/F,,,15000
02/06/2026,Studio rent,3500,,11500
********,********,********,********,********
04/06/2026,Courier,10.50,,11489.50`
};
for (const [name,text] of Object.entries(layouts)) test('reads '+name,()=>{
  const rows=analyse(text,'10000');
  assert.deepEqual(Array.from(rows,r=>[r.credit-r.debit,r.balance,r.flags.length,r.description]),
    [[500000,1500000,0,'Deposit'],[-350000,1150000,0,'Studio rent'],[-1050,1148950,0,'Courier']]);
  assert.match(exportRows(rows),/"(2026-06-04|04\/06\/2026)","Courier"/);
  // The same file with one changed balance, and with one movement removed.
  const changed=analyse(text.replace(/11,?500(\.00)?/,m=>m.replace('500','525')),'10000');
  assert.equal(summary(changed).count,2);
  const short=analyse(text.split('\n').filter(l=>!l.includes('Studio rent')).join('\n'),'10000');
  assert.equal(summary(short).count,1);
});

test('reports every record left out and keeps the numbering of the file',()=>{
  const text=layouts['account details above and a total below'], found=lib.inspect(text);
  assert.equal(found.own,false);
  assert.deepEqual(Array.from(found.left,r=>r.line),[1,2,7,8]);
  assert.equal(found.head[found.layout.columns.date],'Transaction Date');
  assert.equal(analyse(text,'10000')[0].line,4);
  assert.equal(lib.inspect(sample).own,true);
});

test('a last entry with a bad or missing date is refused, never dropped as a footer',()=>{
  const text=layouts['padded columns and a value date'];
  for (const date of ['31/06/26','','n/a'])
    assert.throws(()=>analyse(text.replace('04/06/26,Courier',date+',Courier'),'10000'),/Record 4/);
  assert.throws(()=>analyse(text.replace('10.50','ten'),'10000'),/Record 4/);
  assert.throws(()=>analyse(sample+'\n2026-06-31,Fee,1,,12255,','10000'),/valid transaction date/);
});

test('a single amount needs a side, and a contradicting sign is refused',()=>{
  const text='Date,Details,Amount,Dr/Cr,Balance\n01/06/2026,A,50,Cr,150\n02/06/2026,B,20,Dr,130\n03/06/2026,C,10,Dr,120';
  assert.equal(summary(analyse(text,'100')).count,0);
  assert.equal(summary(analyse(text.replace('20,Dr','-20,Dr').replace('10,Dr','-10,Dr'),'100')).count,0);
  assert.throws(()=>analyse(text.replace('20,Dr','-20,Dr'),'100'),/do not agree/);
  assert.throws(()=>analyse(text.replace('50,Cr','-50,Cr'),'100'),/do not agree/);
  assert.throws(()=>analyse(text.replace('20,Dr','20,'),'100'),/Record 3.*Dr or Cr/);
  assert.throws(()=>analyse('Date,Details,Amount,Balance\n01/06/2026,A,50,150','100'),/which entries are debits/);
});

test('a Dr/Cr column after the balance follows the reading that adds up',()=>{
  const head='Date,Particulars,Debit,Credit,Balance,Dr/Cr\n';
  const overdrawn=analyse(head+'01/06/2026,A,150,,50,Dr\n02/06/2026,B,,20,30,Dr\n03/06/2026,C,,80,50,Cr','100');
  assert.deepEqual(Array.from(overdrawn,r=>r.balance),[-5000,-3000,5000]);
  assert.equal(summary(overdrawn).count,0);
  const movement=analyse(head+'01/06/2026,A,10,,90,Dr\n02/06/2026,B,,20,110,Cr\n03/06/2026,C,5,,105,Dr','100');
  assert.equal(summary(movement).count,0);
});

test('placeholder and spreadsheet-rounded references are not repeated references',()=>{
  const rows=ref=>analyse(header+`2026-06-01,A,,1,1,${ref}\n2026-06-02,B,,1,2,${ref}`,'0');
  for (const ref of ['0','000000000000','-','NA','4.12346E+11']) assert.equal(summary(rows(ref)).issues,0);
  for (const ref of ['10','A0','UTR9']) assert.equal(summary(rows(ref)).issues,2);
});

test('dates are read day first and keep their text on screen',()=>{
  for (const date of ['1/6/2026','01.06.2026','1-Jun-26','01 June 2026','01/06/2026 10:45:00','2026-06-01T10:45']) {
    const rows=analyse(header+date+',A,,1,1,','0');
    assert.equal(rows[0].date,date);
    assert.match(exportRows(rows),/2,"2026-06-01"/);
  }
  for (const date of ['06/13/2026','31/06/2026','1/6-2026','2026/6/1x','Jun 2026'])
    assert.throws(()=>analyse(header+date+',A,,1,1,','0'),/valid transaction date/);
});

test('choosing a file shows its columns, order and printed opening balance before loading',async()=>{
  const {ids}=page();
  assert.equal(ids.columns.hidden,true);
  ids.file.files=[new Blob([layouts['printed opening and closing lines']])];
  await ids.file.onchange();
  assert.equal(ids.columns.hidden,false);
  assert.match(ids.mapping.textContent,/Debit from “DR”/);
  assert.match(ids.mapping.textContent,/2 records were left out/);
  assert.equal(ids.opening.value,'10000.00');
  assert.match(ids.error.textContent,/record 2/);
  assert.equal(ids.mode.textContent,'Example data');
  await ids.load.onclick();
  assert.equal(ids.mode.textContent,'Local data');
  assert.equal(ids.body.children.length,3);
  assert.equal(ids.columns.hidden,false);
  const lines=layouts['printed opening and closing lines'].split('\n');
  ids.file.files=[new Blob([[lines[0],lines[4],lines[3],lines[2]].join('\n')])];
  await ids.file.onchange();
  assert.equal(ids.order.value,'newest');
  assert.equal(ids.opening.value,'');
  ids.reset.click();
  assert.equal(ids.columns.hidden,true);
  assert.equal(ids.order.value,'oldest');
});

test('unknown column names can be assigned by hand, then corrected after loading',async()=>{
  const {ids}=page();
  ids.file.files=[new Blob(['When,What,Out,In,Left\n01/06/2026,Deposit,,50,150\n02/06/2026,Fare,20,,130'])];
  await ids.file.onchange();
  ids.opening.value='100';
  await ids.load.onclick();
  assert.match(ids.error.textContent,/Choose a column for: date, description, balance/);
  const pick=i=>ids.picks.children[i].children[0];
  [0,1,2,3,-1,-1,4].forEach((column,i)=>{pick(i).value=String(column);});
  await ids.load.onclick();
  assert.equal(ids.body.children.length,2);
  assert.match(ids.signal.textContent,/Each row reconciles/);
  pick(2).value='3'; pick(3).value='2'; ids.apply.click();
  assert.match(ids.signal.textContent,/2 balance gaps/);
  pick(3).value='3'; ids.apply.click();
  assert.match(ids.error.textContent,/one purpose/);
});

test('a slow preview cannot change a newer choice',async()=>{
  const {ids}=page();
  let finish;
  ids.file.files=[{size:20,arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})}];
  const slow=ids.file.onchange();
  ids.reset.click();
  finish(await new Blob([layouts['tabs and month names']]).arrayBuffer());
  await slow;
  assert.equal(ids.columns.hidden,true);
  assert.equal(ids.opening.value,'10000.00');
});
