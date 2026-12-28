const legacy="hop.groq.encryptedKey",pref="hop.ai.encryptedConnection";
const keyStore=()=>ChromeUtils.importESModule("resource://gre/modules/OSKeyStore.sys.mjs").OSKeyStore;
const read=p=>Services.prefs.getStringPref(p,"");
const promptText="Ты Хоппи-чан, доброжелательная помощница браузера Hop на Gecko. Отвечай кратко на языке пользователя. Ты не видишь сайты, историю и настройки. Не проси секреты или ключи. Для вкладок слева есть меню медведя Hop.";
const presets=[
 ["Groq","chat","https://api.groq.com/openai/v1/chat/completions","openai/gpt-oss-120b","bearer"],
 ["OpenAI","responses","https://api.openai.com/v1/responses","","bearer"],
 ["OpenRouter","chat","https://openrouter.ai/api/v1/chat/completions","openrouter/free","bearer"],
 ["DeepSeek","chat","https://api.deepseek.com/chat/completions","","bearer"],
 ["Anthropic Claude","anthropic","https://api.anthropic.com/v1/messages","","x-api-key"],
 ["Google Gemini","gemini","https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent","","x-goog-api-key"],
 ["Ollama","ollama","http://127.0.0.1:11434/api/chat","","none"],
 ["LM Studio","chat","http://127.0.0.1:1234/v1/chat/completions","","none"],
 ["Другой провайдер","chat","","","bearer"]
];
const styles={chat:"OpenAI Chat Completions",responses:"OpenAI Responses",anthropic:"Anthropic Messages",gemini:"Gemini generateContent",ollama:"Ollama Chat",custom:"Свой JSON · POST"};
const auths={bearer:"Bearer","x-api-key":"x-api-key","x-goog-api-key":"x-goog-api-key","api-key":"api-key",custom:"Свой заголовок",none:"Без ключа"};
const defaults={body:'{"model":"$model","messages":"$messages"}',path:"choices.0.message.content",header:""};
function preset(i){
  const [name,style,url,model,auth]=presets[i];
  return {...defaults,name,style,url,model,auth,token:""};
}
export function configured(){return !!(read(pref)||read(legacy))}
async function connection(){
  if(read(pref))return JSON.parse(await keyStore().decrypt(read(pref),"hop-ai"));
  if(read(legacy))return {...preset(0),token:await keyStore().decrypt(read(legacy),"hop-groq")};
  return null;
}
function ensure(ok,msg){if(!ok)throw new Error(msg)}
export function requestFor(c,history,q){
  ensure(Object.hasOwn(styles,c.style)&&Object.hasOwn(auths,c.auth),"Выбери формат API и авторизацию.");
  ensure((c.model||c.style==="custom")&&c.model.length<=256,"Введи идентификатор модели.");
  ensure(!/[\r\n]/.test(c.url)&&/^https?:\/\//i.test(c.url),"Нужен полный URL запроса.");
  const marker="{model}";
  ensure(!c.url.includes(marker)||(!c.url.split("/").slice(0,3).join("/").includes(marker)&&/^[\w.-]+$/.test(c.model)&&![".",".."].includes(c.model)),"Проверь имя модели в URL.");
  const url=new URL(c.url.replaceAll(marker,encodeURIComponent(c.model)));
  const local=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
  ensure(url.protocol==="https:"||(local&&url.protocol==="http:"),"Для удалённого API нужен HTTPS.");
  ensure(!url.username&&!url.password&&!url.hash&&![...url.searchParams.keys()].some(k=>/key|token|secret|auth/i.test(k)),"Удали секреты из адреса. Введи их в поле ключа.");
  const headers={"Content-Type":"application/json"};
  if(c.auth!=="none"){
    ensure(/^[\x20-\x7e]{1,4096}$/.test(c.token)&&c.token.trim(),"Введи ключ для этого адреса.");
    const header=c.auth==="bearer"?"Authorization":c.auth==="custom"?c.header:c.auth;
    ensure(/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(header)&&!/^(?:cookie|host|origin|referer|connection|transfer-encoding|content-.*|sec-.*|proxy-.*|user-agent|anthropic-version)$/i.test(header),"Неверное имя заголовка.");
    headers[header]=(c.auth==="bearer"?"Bearer ":"")+c.token;
  }
  const turns=[...history,{role:"user",content:q}],model=c.model;
  const messages=[{role:"system",content:promptText},...turns];
  let body={model,messages};
  switch(c.style){
    case "chat":
      if(url.hostname==="api.groq.com"&&model==="openai/gpt-oss-120b")Object.assign(body,{reasoning_effort:"low",max_completion_tokens:1200});
      break;
    case "responses":body={model,instructions:promptText,input:turns,store:false};break;
    case "anthropic":
      headers["anthropic-version"]="2023-06-01";
      body={model,system:promptText,max_tokens:1200,messages:turns};break;
    case "gemini":
      body={systemInstruction:{parts:[{text:promptText}]},contents:turns.map(t=>({role:t.role==="assistant"?"model":"user",parts:[{text:t.content}]}))};break;
    case "ollama":body={model,messages,stream:false};break;
    case "custom":{
      ensure(/^[\w-]+(?:\.[\w-]+)*$/.test(c.path),"Укажи путь до текста ответа.");
      const vars={$model:model,$messages:messages,$prompt:q,$system:promptText,$turns:turns};
      body=JSON.parse(c.body,(_,v)=>typeof v==="string"&&Object.hasOwn(vars,v)?vars[v]:v);
      ensure(body&&typeof body==="object"&&/"\$(messages|turns|prompt)"/.test(c.body),"Добавь в JSON значение \"$prompt\" или \"$messages\".");
    }
  }
  return {endpoint:url.href,headers,body:JSON.stringify(body)};
}
export function answerFor(c,data){
  const join=list=>list?.map(p=>p?.text).filter(t=>typeof t==="string").join("\n");
  switch(c.style){
    case "chat":{
      const text=data.choices?.[0]?.message?.content;
      return Array.isArray(text)?join(text):text;
    }
    case "responses":return data.output_text||join(data.output?.flatMap(o=>o.type==="message"?o.content:[]));
    case "anthropic":return join(data.content?.filter(p=>p.type==="text"));
    case "gemini":return join(data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought));
    case "ollama":return data.message?.content;
    case "custom":return c.path.split(".").reduce((o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined,data);
  }
}

let registered=false, generation=0, retryAt=0;
const requests=new Set();

export function registerHopGroq(){
  if(registered)return;
  ChromeUtils.registerWindowActor("HopGroq",{
    matches:["about:newtab","about:home","chrome://browser/content/blanktab.html"],
    allFrames:false,
    parent:{esModuleURI:"chrome://branding/content/hop-groq-parent.sys.mjs"},
    child:{esModuleURI:"chrome://branding/content/hop-groq-child.sys.mjs",
      events:{HopQuestion:{capture:true,wantUntrusted:true},click:{capture:true}}}
  });
  registered=true;
}

function edit(win,old){
  const doc=win.document;
  if(doc.getElementById("hop-ai-dialog"))return null;
  const make=(tag,parent,text)=>{
    const node=doc.createElementNS("http://www.w3.org/1999/xhtml",tag);
    if(text)node.textContent=text;
    parent.append(node);return node;
  };
  const dialog=make("dialog",doc.documentElement);
  dialog.id="hop-ai-dialog";
  dialog.setAttribute("aria-label","Настройки Хоппи-чан");
  make("h2",dialog,"Хоппи-чан · Подключение ИИ");
  const field=(id,title,items,tag="input")=>{
    const wrap=make("label",dialog,title);
    const el=make(items?"select":tag,wrap);el.id="hop-ai-"+id;
    el.setAttribute("autocomplete","off");el.spellcheck=false;
    if(items)for(const [k,v] of Object.entries(items))make("option",el,v).value=k;
    return el;
  };
  const provider=field("provider","Провайдер",presets.map(p=>p[0]));
  const style=field("style","Формат API",styles);
  const url=field("url","Полный URL запроса");
  const model=field("model","Модель");
  model.placeholder="ID модели из кабинета провайдера";
  const auth=field("auth","Авторизация",auths);
  const header=field("header","Имя заголовка");
  const token=field("token","API-ключ");token.type="password";
  token.maxLength=4096;
  const body=field("body",'Тело JSON · "$model", "$prompt", "$messages", "$turns", "$system"',null,"textarea");
  body.rows=4;
  const path=field("path","Путь к тексту ответа");
  const note=make("p",dialog,"Провайдер получит вопрос и до четырёх предыдущих пар реплик. При смене подключения старый ключ будет заменён. В приватных окнах работает только офлайн-режим.");
  const error=make("p",dialog);error.setAttribute("role","alert");
  const row=make("div",dialog);
  const cancel=make("button",row,"Отмена"),save=make("button",row,"Сохранить");
  save.id="hop-ai-save";
  const fields={style,url,model,auth,header,body,path};
  const reuse=()=>old&&old.url===url.value.trim()&&old.auth===auth.value&&old.header===header.value.trim()&&old.token;
  function refresh(){
    header.parentElement.hidden=auth.value!=="custom";
    token.parentElement.hidden=auth.value==="none";
    token.placeholder=reuse()?"Оставь пустым, чтобы сохранить ключ":"Введи ключ этого провайдера";
    body.parentElement.hidden=path.parentElement.hidden=style.value!=="custom";
  }
  function load(p){
    for(const [k,f] of Object.entries(fields))f.value=p[k]||"";
    token.value="";error.textContent="";refresh();
  }
  provider.value=String(old?Math.max(0,presets.findIndex(p=>p[0]===old.name)):0);
  load(old||preset(0));
  provider.onchange=()=>load(preset(Number(provider.value)));
  for(const field of [style,auth,url,header])field.addEventListener("input",()=>{
    if(field!==style)token.value="";
    refresh();
  });
  return new Promise(resolve=>{
    let result=null;
    dialog.addEventListener("close",()=>{token.value="";dialog.remove();resolve(result)},{once:true});
    cancel.onclick=()=>dialog.close();
    save.onclick=()=>{
      const c={name:presets[Number(provider.value)][0]};
      for(const [k,f] of Object.entries(fields))c[k]=f.value.trim();
      c.token=c.auth==="none"?"":token.value.trim()||reuse()||"";
      try{
        requestFor(c,[],"test");
        result=c;dialog.close();
      }catch(e){error.textContent=e instanceof SyntaxError?"Проверь синтаксис JSON.":e.message}
    };
    dialog.showModal();
  });
}
export async function settings(win,remove=false){
  const title="Хоппи-чан · ИИ";
  try{
    if(remove){
      if(!Services.prompt.confirm(win,title,"Удалить подключение и сохранённый ключ?"))return;
      Services.prefs.clearUserPref(pref);
    }else{
      const config=await edit(win,await connection());
      if(!config)return;
      const cipher=await keyStore().encrypt(JSON.stringify(config));
      Services.prefs.setStringPref(pref,cipher);
    }
    Services.prefs.clearUserPref(legacy);
    Services.prefs.savePrefFile(null);
    generation++;
    retryAt=0;
    for(const request of requests)request.abort();
    for(const actor of sessions){
      actor.history=[];
      try{actor.sendAsyncMessage("changed",configured())}catch{}
    }
  }catch{Services.prompt.alert(win,title,"Не удалось открыть настройки или сохранить подключение. Проверь системное хранилище секретов.")}
}
const sessions=new Set();

export class HopGroqParent extends JSWindowActorParent {
  history=[];
  epoch=-1;
  didDestroy(){sessions.delete(this);this.active?.abort();this.history=[]}
  async receiveMessage({name,data}){
    const bc=this.browsingContext;
    if(bc!==bc.top||bc.currentWindowGlobal!==this.manager||
      !["about:newtab","about:home","chrome://browser/content/blanktab.html"].includes(this.manager.documentURI.spec))
      return {state:"blocked"};
    if(this.manager.documentPrincipal.originAttributes.privateBrowsingId||bc.usePrivateBrowsing)return {state:"private"};
    sessions.add(this);
    if(this.epoch!==generation){this.history=[];this.epoch=generation}
    if(name==="reset"){this.active?.abort();this.history=[];return {state:"reset"}}
    if(name==="settings"&&bc.embedderElement?.ownerGlobal.gBrowser.selectedBrowser===bc.embedderElement)
      await settings(bc.embedderElement.ownerGlobal);
    if(!configured())return {state:"offline"};
    if(Date.now()<retryAt)return {state:"limit"};
    if(name!=="ask")return {state:"online"};
    if(this.active||requests.size>=3)return {state:"busy"};
    if(typeof data!=="string"||!data.trim()||data.length>2000)return {state:"invalid"};
    if(/gsk_[\w-]{20,}/.test(data))return {state:"secret"};
    const controller=new AbortController();
    const epoch=generation;
    this.active=controller;
    requests.add(controller);
    const timers=ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
    const timeout=timers.setTimeout(()=>controller.abort(),35000);
    try{
      let config;
      try{config=await connection()}
      catch{return {state:"locked"}}
      if(!config||controller.signal.aborted||epoch!==generation)return {state:"offline"};
      if(config.token&&data.includes(config.token))return {state:"secret"};
      const user={role:"user",content:data};
      const {endpoint,headers,body}=requestFor(config,this.history,data);
      const response=await fetch(endpoint,{
        method:"POST",credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",
        signal:controller.signal,headers,body
      });
      if(epoch!==generation||controller.signal.aborted)return {state:"offline"};
      if(response.status===429||response.status===402){
        const seconds=Number(response.headers.get("retry-after"))||60;
        retryAt=Date.now()+1000*Math.max(1,Math.min(seconds,86400));
        return {state:"limit"};
      }
      if(response.status===401||response.status===403)return {state:"denied"};
      if(!response.ok)return {state:"error"};
      const text=answerFor(config,await response.json());
      if(typeof text!=="string"||!text.trim()||controller.signal.aborted||epoch!==generation)return {state:"error"};
      this.history.push(user,{role:"assistant",content:text.slice(0,2000)});
      this.history=this.history.slice(-8);
      return {state:"online",answer:text.trim().slice(0,12000),provider:config.name};
    }catch{return {state:"error"}}
    finally{timers.clearTimeout(timeout);requests.delete(controller);this.active=null}
  }
}
