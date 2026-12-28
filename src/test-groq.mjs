import assert from "node:assert/strict";
globalThis.JSWindowActorParent=class {};
let encrypted="",fake="gsk_"+"X".repeat(34),calls=[],code=200;
globalThis.Services={
  prefs:{
    getStringPref:p=>p==='hop.groq.encryptedKey'?encrypted:'',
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
encrypted="encrypted";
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
const conf={style:"chat",url:"https://ai.example/v1/chat/completions",auth:"bearer",model:"m",token:"other-1234"};
const request=over=>m.requestFor({...conf,...over},[],'test "value"');
const body=over=>JSON.parse(request(over).body);
assert.equal(request({}).headers.Authorization,"Bearer other-1234");
assert.equal(body({style:"responses"}).input[0].role,"user");
assert.equal(m.answerFor({style:"responses"},{output:[{type:"message",content:[{text:"ok"}]}]}),"ok");
assert.equal(request({style:"anthropic",auth:"x-api-key"}).headers["x-api-key"],conf.token);
assert.equal(m.answerFor({style:"anthropic"},{content:[{type:"text",text:"A"}]}),"A");
assert.equal(request({style:"gemini",url:"https://ai.example/models/{model}:generateContent"}).endpoint,"https://ai.example/models/m:generateContent");
assert.equal(m.answerFor({style:"gemini"},{candidates:[{content:{parts:[{thought:true,text:"ignore"},{text:"B"}]}}]}),"B");
assert.equal(request({url:"http://localhost:11434/api/chat",style:"ollama",auth:"none"}).headers.Authorization,undefined);
assert.equal(body({style:"ollama"}).stream,false);
const custom={style:"custom",auth:"custom",header:"X-Token",path:"result.0.text",body:'{"q":"$prompt","m":"$model","history":"$turns"}'};
assert.equal(body(custom).q,'test "value"');
assert.equal(request(custom).headers["X-Token"],conf.token);
assert.equal(m.answerFor(custom,{result:[{text:"value"}]}),"value");
for(const url of ["https://host.example?a=1&key=b","http://host.example/","file:///tmp/","https://user:pass@host/","http://localhost.example/"]){
 assert.throws(()=>request({url}));
}
assert.throws(()=>request({auth:"custom",header:"Cookie"}));
assert.throws(()=>request({token:"a\\nb".replace("\\n","\n")}));
console.log("Provider tests passed");
