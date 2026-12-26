const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const wasm=fs.readFileSync(path.resolve(__dirname,'../work/policy.wasm'));
const rust=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
const {execFileSync}=require('node:child_process');
const generated=execFileSync(process.execPath,[path.resolve(__dirname,'../work/node_modules/binaryen/bin/wasm2js'),path.resolve(__dirname,'../work/policy.wasm'),'-O'],{encoding:'utf8'});
const translated=require('node:vm').runInNewContext(generated.split('export var')[0]+';retasmFunc');
let checks=0;
for(const p of [rust,translated]){
 for(const [loaded,cap,minutes,want] of [[20,8,20,12],[5,4,20,1],[9,0,20,0],[22,4,0,0],[4,8,5,0],[60,8,20,20],[12,12,5,0],[20,12,20,8]]){
   assert.equal(p.excess(loaded,cap,minutes),want);
   assert.equal(p.grace(cap),cap<=4?60:90);
   checks+=2;
 }
 for(const [tabs,seconds] of [[1,0],[3,0],[4,1200],[9,1200],[10,900],[19,900],[20,600],[29,600],[30,400],[100,400]]){
   assert.equal(p.delay(20,tabs),seconds);
   assert.equal(p.delay(0,tabs),0);
   assert.equal(p.budget(tabs,true),tabs-1);
   assert.equal(p.budget(tabs,false),Math.max(0,Math.min(tabs-3,tabs>=20?5:3)));
   assert.equal(p.eligible(0,seconds,20,tabs,false),Number(seconds>0));
   assert.equal(p.eligible(0,Math.max(0,seconds-1),20,tabs,false),0);
   assert.equal(p.eligible(0,99999,0,tabs,false),0);
   assert.equal(p.eligible(1,99999,20,tabs,true),0);
   assert.equal(p.eligible(0,0,0,tabs,true),1);
   checks+=9;
 }
}
console.log(checks,'checks passed');
