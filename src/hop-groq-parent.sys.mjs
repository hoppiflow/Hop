const pref="hop.groq.encryptedKey";
const endpoint="https://api.groq.com/openai/v1/chat/completions";
const model="openai/gpt-oss-120b";
const keyStore=()=>ChromeUtils.importESModule("resource://gre/modules/OSKeyStore.sys.mjs").OSKeyStore;
const secret=()=>Services.prefs.getStringPref(pref,"");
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

export function configured(){return Boolean(secret())}
export async function settings(win,remove=false){
  const title="Хоппи-чан · Groq";
  const prompt=Services.prompt;
  try{
    if(remove){
      if(!prompt.confirm(win,title,"Удалить ключ Groq из Hop и перейти в офлайн-режим?"))return;
      Services.prefs.clearUserPref(pref);
    }else{
      const value={value:""};
      if(!prompt.promptPassword(win,title,
        "Введи свой API-ключ с console.groq.com/keys. После сохранения Groq будет получать вопросы и до четырёх предыдущих пар реплик этого чата. В приватных окнах Хоппи-чан работает офлайн.",value))return;
      const key=value.value.trim();
      value.value="";
      if(!/^gsk_[A-Za-z0-9_-]{20,200}$/.test(key)){
        prompt.alert(win,title,"Проверь ключ. Он должен начинаться с gsk_.");return;
      }
      const encrypted=await keyStore().encrypt(key);
      Services.prefs.setStringPref(pref,encrypted);
    }
    Services.prefs.savePrefFile(null);
    generation++;
    retryAt=0;
    for(const request of requests)request.abort();
    const browser=win.gBrowser.selectedBrowser;
    if(["about:home","about:newtab","chrome://browser/content/blanktab.html"].includes(browser.currentURI.spec)){
      try{browser.browsingContext.currentWindowGlobal.getActor("HopGroq").sendAsyncMessage("changed",configured())}catch{}
    }
    prompt.alert(win,title,remove?"Ключ удалён. Теперь отвечаю офлайн.":"Ключ сохранён. Проверю его при первом вопросе.");
  }catch{prompt.alert(win,title,"Не удалось изменить ключ. Проверь доступ к системному хранилищу секретов.")}
}

export class HopGroqParent extends JSWindowActorParent {
  history=[];
  epoch=-1;
  didDestroy(){this.active?.abort();this.history=[]}
  async receiveMessage({name,data}){
    const bc=this.browsingContext;
    if(bc!==bc.top||bc.currentWindowGlobal!==this.manager||
      !["about:newtab","about:home","chrome://browser/content/blanktab.html"].includes(this.manager.documentURI.spec))
      return {state:"blocked"};
    if(this.manager.documentPrincipal.originAttributes.privateBrowsingId||bc.usePrivateBrowsing)return {state:"private"};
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
      let token;
      try{token=await keyStore().decrypt(secret(),"hop-groq")}
      catch{return {state:"locked"}}
      if(controller.signal.aborted||epoch!==generation)return {state:"offline"};
      const user={role:"user",content:data};
      const response=await fetch(endpoint,{
        method:"POST",credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",
        signal:controller.signal,
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
        body:JSON.stringify({model,reasoning_effort:"low",max_completion_tokens:1200,
          messages:[{role:"system",content:"Ты Хоппи-чан, доброжелательная помощница браузера Hop на Gecko. Отвечай кратко на языке пользователя. Ты не видишь сайты, историю и настройки. Не проси секреты или ключи. Для вкладок слева есть меню медведя Hop."},...this.history,user]})
      });
      if(response.status===429||response.status===402){
        const seconds=Number(response.headers.get("retry-after"))||60;
        retryAt=Date.now()+1000*Math.max(1,Math.min(seconds,86400));
        return {state:"limit"};
      }
      if(response.status===401||response.status===403)return {state:"denied"};
      if(!response.ok)return {state:"error"};
      const text=(await response.json()).choices?.[0]?.message?.content;
      if(typeof text!=="string"||!text.trim()||controller.signal.aborted||epoch!==generation)return {state:"error"};
      this.history.push(user,{role:"assistant",content:text.slice(0,2000)});
      this.history=this.history.slice(-8);
      return {state:"online",answer:text.trim().slice(0,12000)};
    }catch{return {state:"error"}}
    finally{timers.clearTimeout(timeout);requests.delete(controller);this.active=null}
  }
}
