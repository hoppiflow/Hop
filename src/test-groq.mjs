import assert from "node:assert/strict";
globalThis.JSWindowActorParent=class {};
let encrypted="",fake="gsk_"+"X".repeat(34),calls=[],code=200;
globalThis.Services={
  prefs:{
    getStringPref:()=>encrypted,
    setStringPref:(_,v)=>{encrypted=v},
    clearUserPref:()=>{encrypted=""},
    savePrefFile(){}
  },
  prompt:{
    promptPassword(w,t,s,box){box.value=fake;return true},
    confirm:()=>true,alert(){}
  }
};
globalThis.ChromeUtils={importESModule(){return {setTimeout,clearTimeout,OSKeyStore:{
  encrypt:async k=>k===fake?"encrypted":"",decrypt:async v=>{assert.equal(v,"encrypted");return fake}
}}}};
globalThis.fetch=async (url,options)=>{
  assert.equal(url,"https://api.groq.com/openai/v1/chat/completions");
  assert.equal(options.headers.Authorization,"Bearer "+fake);
  assert.equal(options.credentials,"omit");
  assert.equal(options.redirect,"error");
  assert(!options.body.includes(fake));
  const body=JSON.parse(options.body);
  assert.equal(body.model,"openai/gpt-oss-120b");
  assert(body.messages.length<=10);
  calls.push(body.messages);
  return new Response(JSON.stringify({choices:[{message:{content:"Ответ"}}]}),{status:code});
};
const m=await import("./hop-groq-parent.sys.mjs");
const a=new m.HopGroqParent();
const attrs={privateBrowsingId:0};
a.manager={documentURI:{spec:"about:newtab"},documentPrincipal:{originAttributes:attrs}};
a.browsingContext={currentWindowGlobal:a.manager};
a.browsingContext.top=a.browsingContext;
const ask=(data="Привет")=>a.receiveMessage({name:"ask",data});
assert.equal((await ask()).state,"offline");
await m.settings({});
assert.equal(encrypted,"encrypted");
assert.equal((await ask(fake)).state,"secret");
attrs.privateBrowsingId=1;
assert.equal((await ask()).state,"private");
attrs.privateBrowsingId=0;
a.manager.documentURI.spec="https://example.org";
assert.equal((await ask()).state,"blocked");
a.manager.documentURI.spec="about:newtab";
assert.equal(calls.length,0);
for(let i=0;i<7;i++)assert.equal((await ask()).answer,"Ответ");
assert.equal(calls[1].length,4);
await a.receiveMessage({name:"reset"});
await ask();
assert.equal(calls.at(-1).length,2);
for(const [status,state] of [[401,"denied"],[503,"error"],[429,"limit"]]){
  code=status;assert.equal((await ask()).state,state);
}
const before=calls.length;
assert.equal((await ask()).state,"limit");
assert.equal(calls.length,before);
await m.settings({},true);
assert.equal((await ask()).state,"offline");
console.log("Groq mock tests passed");
