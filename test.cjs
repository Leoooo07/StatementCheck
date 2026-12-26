'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname,'StatementCheck.html'),'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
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
