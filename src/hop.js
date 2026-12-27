delayedStartupPromise.then(() => {
  const prefs=Services.prefs;
  // Migrate old standard profiles once. Respect later choices and enterprise locks.
  const category="browser.contentblocking.category";
  if(!prefs.getBoolPref("hop.strictInitialized",false) && !prefs.prefIsLocked(category)){
    if(prefs.getStringPref(category,"standard")==="standard"){
      prefs.setStringPref(category,"strict");
    }
    prefs.setBoolPref("hop.strictInitialized",true);
  }
  const x=(tag,parent,label)=>{
    const node=document.createXULElement(tag);
    if(label) node.setAttribute(tag==="label"?"value":"label",label);
    parent?.append(node);
    return node;
  };
  const button=x("toolbarbutton",null,"Hop");
  button.id="hop-control";
  button.setAttribute("tooltiptext","Настройки Hop");
  button.setAttribute("aria-haspopup","true");
  function place(){
    const tabs=document.getElementById("TabsToolbar-customization-target");
    const vertical=gBrowser.tabContainer.verticalMode; document.documentElement.toggleAttribute("hop-vertical",vertical);
    (vertical||!tabs?document.getElementById("PanelUI-button"):tabs).before(button);
  }
  place();
  const placement=new MutationObserver(place);
  placement.observe(gBrowser.tabContainer,{attributes:true,attributeFilter:["orient"]});
  window.addEventListener("unload",()=>placement.disconnect(),{once:true});
  // Hop rolling releases. Only the installed helper can select a release and install it.
  function setupHopReleases(){
    const windows=Services.appinfo.OS==="WINNT";
    if(!windows && Services.appinfo.OS!=="Linux")return;
    if(PrivateBrowsingUtils.isWindowPrivate(window))return;
    const topic="hop-release-state-v1";
    const versionPattern=/^v?\d+\.\d+\.\d+(?:-\d+)?$/;
    let state="idle", version="", control, caption, security, warning="";
    const badge=x("toolbarbutton",null,"Доступно новое обновление");
    badge.id="hop-update-badge";
    badge.hidden=true;
    const paint=()=>{
      badge.hidden=!["available","loading","ready"].includes(state);
      const texts={
        idle:"Обновления Hop",checking:"Проверяем GitHub…",current:"Установлена актуальная версия",
        available:"Доступно новое обновление",loading:"Загрузка и проверка…",
        ready:windows?"Установка после выхода из Hop":"Обновлено · перезапусти Hop",
        error:"Не удалось проверить GitHub",failed:"Обновление не установлено"
      };
      badge.setAttribute("label",texts[state]);
      if(!control)return;
      caption.value=texts[state];
      security.hidden=!warning;
      security.value=warning;
      control.disabled=["checking","loading","ready"].includes(state);
      control.setAttribute("label",state==="available"?"Скачать и установить "+version:
        state==="ready"?"Закрой все окна Hop":state==="loading"?"Дождись завершения":
        state==="checking"?"Проверка…":"Проверить обновления");
    };
    const observer={observe(subject,name,data){
      [state,version=""]=data.split(" ");
      paint();
    }};
    Services.obs.addObserver(observer,topic);
    const send=(mode,v="")=>Services.obs.notifyObservers(null,topic,mode+" "+v);
    async function run(automatic=false){
      if(["checking","loading","ready"].includes(state))return;
      const install=!automatic&&state==="available";
      const target=version;
      if(install&&!Services.prompt.confirm(window,"Обновление Hop",
        "Скачать и установить Hop "+target+" из GitHub Releases?\n\n"+
        (windows?"Установка начнётся после выхода из Hop.":"Для установки через pacman потребуется подтверждение системы. После обновления перезапусти Hop.")))return;
      send(install?"loading":"checking");
      try{
        const {Subprocess}=ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
        const helper=PathUtils.join(Services.dirsvc.get("GreD",Ci.nsIFile).path,windows?"HopUpdate.exe":"hop-update.fish");
        const args=install?["--update",target,String(Services.appinfo.processID)]:["--probe"];
        const proc=await Subprocess.call({
          command:windows?helper:"/usr/bin/fish",
          arguments:windows?args:["-N",helper,...args],
          stderr:"stdout"
        });
        let output="",chunk;
        while((chunk=await proc.stdout.readString()))output=(output+chunk).slice(-4096);
        const {exitCode}=await proc.wait();
        if(windows&&!install){
          warning=output.includes("GECKO_OLD")?"Есть новая версия Gecko · обнови Hop":
            output.includes("GECKO_UNKNOWN")?"Не удалось сверить версию Gecko":"";
        }
        if(exitCode!==0)throw new Error();
        const [result,v]=output.trim().split(/\r?\n/).pop().split(" ");
        if(result==="CURRENT")send("current");
        else if(!install&&result==="AVAILABLE"&&versionPattern.test(v))send("available",v);
        else if(install&&result==="STAGED"&&v===target)send("ready",v);
        else throw new Error();
      }catch{
        send(install?"failed":"error");
        if(!automatic)Services.prompt.alert(window,"Hop","Проверь сеть и доступ к hoppiflow/Hop через "+
          (windows?"GitHub CLI или Git Credential Manager.":"gh auth login. Для установки нужен агент Polkit."));
      }
    }
    const show=()=>button.doCommand();
    badge.addEventListener("command",show);
    const follow=()=>{if(button.parentNode&&badge.nextSibling!==button)button.before(badge);};
    follow();
    const watcher=new MutationObserver(follow);
    watcher.observe(gBrowser.tabContainer,{attributes:true,attributeFilter:["orient"]});
    const addControls=box=>{
      caption=x("label",box,"Обновления Hop");
      caption.id="hop-update-label";
      security=x("label",box);
      security.id="hop-gecko-status";
      control=x("button",box,"Проверить обновления");
      control.id="hop-update";
      control.addEventListener("command",()=>run());
      paint();
    };
    const auto=()=>{
      if(Services.wm.getMostRecentWindow("navigator:browser")===window)run(true);
    };
    const first=window.setTimeout(auto,15000);
    const timer=window.setInterval(auto,6*60*60*1000);
    window.addEventListener("unload",()=>{
      window.clearTimeout(first);window.clearInterval(timer);
      watcher.disconnect();Services.obs.removeObserver(observer,topic);
    },{once:true});
    return addControls;
  }
  const addHopReleases=setupHopReleases();
  const groq=ChromeUtils.importESModule("chrome://branding/content/hop-groq-parent.sys.mjs");
  groq.registerHopGroq();

  let panel, status, detail, meter, interval, policy, busy=false;
  const keep=()=>prefs.getBoolPref("hop.keepLoaded",false);
  const minutes=()=>keep()?0:prefs.getIntPref("hop.minutes",20);
  const cap=()=>Math.max(0,prefs.getIntPref("hop.cap",4));
  const theme=()=>prefs.getStringPref("hop.theme","auto");
  const styles=Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
  const pages=Services.io.newURI("chrome://branding/content/hop-pages.css");
  if(!styles.sheetRegistered(pages,styles.USER_SHEET))styles.loadAndRegisterSheet(pages,styles.USER_SHEET);
  const syncTheme=()=>{
    document.documentElement.setAttribute("hop-theme",theme());
    for(const mode of ["light","dark"]){
      const rules='@-moz-document url-prefix("about:preferences"),url-prefix("about:privatebrowsing"),url-prefix("about:newtab"),url-prefix("about:addons"),url-prefix("about:downloads"),url-prefix("about:logins"),url-prefix("about:protections"),url-prefix("chrome://browser/"){ :root {color-scheme:'+mode+' !important} }';
      const sheet=Services.io.newURI("data:text/css;charset=utf-8,"+encodeURIComponent(rules));
      const active=styles.sheetRegistered(sheet,styles.USER_SHEET);
      if(mode===theme()&&!active)styles.loadAndRegisterSheet(sheet,styles.USER_SHEET);
      if(mode!==theme()&&active)styles.unregisterSheet(sheet,styles.USER_SHEET);
    }
  };
  syncTheme();
  const live=()=>Array.from(gBrowser.tabs).filter(t=>!t.hasAttribute("pending")&&!t.closing);
  function refresh(){
    if(!panel)return;
    const n=live().length,total=gBrowser.tabs.length;
    status.value=n+" из "+total+" в памяти";
    detail.value="Выгружено  ·  "+(total-n);
    meter.style.width=(100*n/Math.max(1,total))+"%";
    panel.querySelector("#hop-left").checked=prefs.getBoolPref("sidebar.verticalTabs",false) &&
      prefs.getBoolPref("sidebar.position_start",true)!==document.dir.startsWith("rtl");
    panel.querySelector("#hop-keep").checked=keep();
    panel.querySelector("#hop-defer").disabled=keep();
    panel.querySelector("#hop-defer").checked=!keep()&&prefs.getBoolPref("hop.deferBatch",true);
    panel.querySelector("#hop-note").value=keep()?"Автовыгрузка Hop отключена":"Сверх лимита — после 60–90 с простоя";
    for(const node of panel.querySelectorAll("[data-pref]")){
      const active=node.dataset.value===String(node.dataset.pref==="minutes"?minutes():node.dataset.pref==="cap"?cap():theme());
      node.setAttribute("aria-pressed",active);
      if(node.dataset.pref!=="theme")node.disabled=keep();
    }
  }
  const safe=t=>t.isConnected && !t.selected && !t.pinned && !t.closing && !t.undiscardable &&
    !t.soundPlaying && !t.pictureinpicture && !["pending","busy","sharing","multiselected","attention"].some(k=>t.hasAttribute(k)) &&
    ["http","https"].includes(t.linkedBrowser?.currentURI?.scheme);
  // Per-tab overrides live in SessionStore, never in global site preferences.
  const key="hop-background";
  const store=ChromeUtils.importESModule("moz-src:///browser/components/sessionstore/SessionStore.sys.mjs").SessionStore;
  const mode=t=>store.getCustomTabValue(t,key);
  const menu=document.getElementById("tabContextMenu");
  const item=x("menuitem",menu,"Загружать в фоне");
  item.id="hop-background";
  item.setAttribute("type","checkbox");
  item.setAttribute("autocheck","false");
  item.setAttribute("tooltiptext","При отключении Hop выгрузит неактивную страницу. Несохранённые данные могут потеряться.");
  const anchor=document.getElementById("context_closeTab");
  if(anchor?.parentNode===menu)anchor.before(item);
  const pending=new WeakSet();
  async function pause(t){
    if(!t?.isConnected || t.ownerDocument!==document || pending.has(t) || mode(t)!=="off" || !safe(t))return;
    pending.add(t);
    try{
      const {TabUnloader:u}=ChromeUtils.importESModule("moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs");
      if(!u.hopCanDiscard(t))return;
      await gBrowser.prepareDiscardBrowser(t);
      if(t.isConnected && t.ownerDocument===document && mode(t)==="off" && safe(t) && u.hopCanDiscard(t)){
        gBrowser.discardBrowser(t);
        refresh();
      }
    }finally{pending.delete(t)}
  }
  menu.addEventListener("popupshowing",e=>{
    if(e.target!==menu)return;
    const t=TabContextMenu.contextTab;
    item.hidden=!t || !["http","https"].includes(t.linkedBrowser?.currentURI?.scheme);
    if(!item.hidden)item.setAttribute("checked",mode(t)!=="off");
  });
  item.addEventListener("command",()=>{
    const t=TabContextMenu.contextTab;
    if(!t?.isConnected || t.ownerDocument!==document)return;
    const on=mode(t)==="off";
    store.setCustomTabValue(t,key,on?"on":"off");
    item.setAttribute("checked",on);
    if(!on)pause(t).catch(console.error);
    else if(t.hasAttribute("pending"))t.linkedBrowser.reload();
  });
  const watch=e=>{
    const t=e.target;
    if(e.type==="TabAttrModified" && !e.detail.changed.some(k=>["busy","soundplaying","sharing","pinned","pictureinpicture"].includes(k)))return;
    if(t.isConnected && mode(t)==="off")window.setTimeout(()=>pause(t).catch(console.error),0);
  };
  let previous=gBrowser.selectedTab;
  gBrowser.tabContainer.addEventListener("TabSelect",()=>{
    const old=previous;
    previous=gBrowser.selectedTab;
    if(old?.isConnected && mode(old)==="off")window.setTimeout(()=>pause(old).catch(console.error),0);
  });
  for(const name of ["TabAttrModified","SSTabRestored","TabUnpinned"])
    gBrowser.tabContainer.addEventListener(name,watch);
  const age=t=>Math.max(0,Math.floor((Date.now()-t.lastAccessed)/1000));
  async function run(manual=false){
    if(busy || window.closed)return 0;
    busy=true;
    try {
      const tabs=live(),n=tabs.length,m=minutes();
      if(n<=1 || (!manual && (!m || n<=3)))return 0;
      policy??=(()=>{
@POLICY@
return retasmFunc;})();
      const target=cap();
      const excess=manual?0:policy.excess(n,target,m);
      const grace=policy.grace(target);
      const candidates=excess?new Set(tabs.filter(t=>safe(t)&&mode(t)!=="on").sort((a,b)=>a.lastAccessed-b.lastAccessed).slice(0,excess)):null;
      const eligible=t=>safe(t)&&(manual||mode(t)!=="on")&&(policy.eligible(0,age(t),m,n,manual) ||
        (candidates?.has(t) && age(t)>=grace));
      // Avoid cross-window process accounting until a tab is actually due.
      if(!tabs.some(eligible))return 0;
      const {TabUnloader:u}=ChromeUtils.importESModule("moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs");
      const cutoff=manual?0:Math.min(policy.delay(m,n),excess?grace:Infinity)*1000;
      const limit=excess||policy.budget(n,manual);
      let count=0;
      for(const row of await u.getSortedTabs(cutoff,undefined,gBrowser)){
        if(count>=limit || window.closed || (!manual && (minutes()!==m || cap()!==target || live().length<=Math.max(3,excess?target:3))))break;
        const t=row.tab;
        if(row.gBrowser!==gBrowser || !u.isDiscardable(row) || !eligible(t))continue;
        await gBrowser.prepareDiscardBrowser(t);
        if(!manual && (cap()!==target || minutes()!==m || live().length<=(excess?target:3)))break;
        if(!eligible(t) || !u.hopCanDiscard(t) || !gBrowser.discardBrowser(t))continue;
        count++;
        if(count && count%3===0)await new Promise(resolve=>window.setTimeout(resolve,0));
      }
      return count;
    }finally{busy=false;refresh()}
  }
  window.Hop={run};
  function schedule(){
    window.clearInterval(interval);
    if(minutes()>0)interval=window.setInterval(()=>{
      if(gBrowser.tabs.length>3)window.requestIdleCallback(()=>run().catch(console.error),{timeout:10000});
    },30000);
  }
  schedule();
  prefs.addObserver("hop.minutes",schedule);
  prefs.addObserver("hop.keepLoaded",schedule);
  prefs.addObserver("hop.theme",syncTheme);
  window.addEventListener("unload",()=>{
    prefs.removeObserver("hop.minutes",schedule);
    prefs.removeObserver("hop.keepLoaded",schedule);
    prefs.removeObserver("hop.theme",syncTheme);
  },{once:true});
  // Only accept literal values from a small set of UI preferences.
  function firefoxChanges(text) {
    const rules=new Map();
    for(const key of [
      "browser.tabs.warnOnClose","browser.tabs.warnOnOpen","browser.tabs.loadInBackground",
      "browser.tabs.closeWindowWithLastTab","browser.tabs.insertAfterCurrent",
      "browser.ctrlTab.sortByRecentlyUsed","browser.bookmarks.showMobileBookmarks",
      "browser.download.useDownloadDir","browser.download.alwaysOpenPanel",
      "browser.urlbar.suggest.history","browser.urlbar.suggest.bookmark",
      "browser.urlbar.suggest.openpage","browser.urlbar.suggest.topsites",
      "browser.search.openintab","browser.search.context.loadInBackground",
      "general.smoothScroll","general.autoScroll","sidebar.position_start",
      "sidebar.verticalTabs","browser.zoom.siteSpecific","zoom.full"
    ]) rules.set(key,v=>typeof v==="boolean");
    rules.set("sidebar.visibility",v=>["always-show","hide-on-close","expand-on-hover"].includes(v));
    rules.set("browser.toolbars.bookmarks.visibility",v=>["always","never","newtab"].includes(v));
    rules.set("browser.uidensity",v=>[0,1,2].includes(v));
    rules.set("browser.startup.page",v=>[0,1,3].includes(v));
    rules.set("layout.css.prefers-color-scheme.content-override",v=>[0,1,2].includes(v));
    const changes=new Map();
    for(const line of text.split(/\r?\n/)){
      const match=/^user_pref\("([a-zA-Z0-9._-]+)", (.+)\);$/.exec(line);
      if(!match)continue;
      const key=match[1];
      const check=rules.get(key) || (/^font\.(?:size\.(?:fixed|variable)|minimum-size)\.[a-z-]+$/.test(key)
        ? v=>Number.isInteger(v)&&v>=0&&v<=72 : null);
      if(!check||prefs.prefIsLocked(key))continue;
      let v;
      try{v=JSON.parse(match[2]);}catch{continue;}
      if(!check(v))continue;
      const type=typeof v==="string"?"String":typeof v==="boolean"?"Bool":"Int";
      const before=prefs["get"+type+"Pref"](key,v);
      if(before!==v)changes.set(key,{key,type,before,v});
    }
    return [...changes.values()];
  }
  async function importFirefox(){
    const title="Перенос из Firefox";
    const message=t=>Services.prompt.alert(window,title,t);
    const choose=(t,options)=>{
      const result={value:0};
      return Services.prompt.select(window,title,t,options,result)?result.value:-1;
    };
    const base=PathUtils.join(Services.dirsvc.get("AppData",Ci.nsIFile).path,"Mozilla","Firefox","Profiles");
    const profiles=[];
    if(await IOUtils.exists(base)){
      for(const path of await IOUtils.getChildren(base)){
        const file=PathUtils.join(path,"prefs.js");
        if(path!==PathUtils.profileDir && await IOUtils.exists(file)){
          profiles.push({path,file,time:(await IOUtils.stat(file)).lastModified});
        }
      }
    }
    profiles.sort((a,b)=>b.time-a.time);
    if(!profiles.length)return message("Профили Firefox в стандартной папке Windows не найдены.");
    const profile=profiles[choose("Выбери профиль Firefox. Сначала показаны недавно изменённые.",
      profiles.map(p=>PathUtils.filename(p.path)+" · "+new Date(p.time).toLocaleDateString()))];
    if(!profile)return;
    const mode=choose("Что перенести?",["Настройки вкладок, страниц и интерфейса","Закладки из последней копии Firefox"]);
    if(mode===0){
      const changes=firefoxChanges(await IOUtils.readUTF8(profile.file));
      if(!changes.length)return message("Среди явно заданных в Firefox настроек нет отличий, которые можно перенести.");
      const list=changes.map(c=>c.key+"   "+c.before+" → "+c.v).join("\n");
      if(!Services.prompt.confirm(window,title,"Применить изменения в Hop?\n\n"+list))return;
      for(const c of changes)prefs["set"+c.type+"Pref"](c.key,c.v);
      prefs.savePrefFile(null);
      message("Изменено настроек: "+changes.length+". Часть изменений появится после перезапуска Hop.");
    }else if(mode===1){
      const dir=PathUtils.join(profile.path,"bookmarkbackups");
      const files=await IOUtils.exists(dir)?await IOUtils.getChildren(dir):[];
      const file=files.filter(f=>/^bookmarks-\d{4}-\d\d-\d\d_.*\.jsonlz4$/.test(PathUtils.filename(f))).sort().pop();
      if(!file)return message("Firefox пока не создал резервную копию закладок в этом профиле.");
      const name=PathUtils.filename(file);
      if(!Services.prompt.confirm(window,title,"Добавить закладки из копии от "+name.slice(10,20)+"? Текущие закладки сохранятся. Возможны дубликаты."))return;
      const {BookmarkJSONUtils}=ChromeUtils.importESModule("resource://gre/modules/BookmarkJSONUtils.sys.mjs");
      await BookmarkJSONUtils.importFromFile(file,{replace:false});
      message("Импорт закладок завершён. Открыть библиотеку можно через Ctrl + Shift + O.");
    }
  }
  function createPanel(){
    panel=x("panel",document.getElementById("mainPopupSet"));
    panel.id="hop-panel";
    const box=x("vbox",panel);
    box.id="hop-body";
    addHopReleases?.(box);
    if(!PrivateBrowsingUtils.isWindowPrivate(window)){
      const change=x("button",box,"Хоппи-чан · Ключ Groq");
      change.id="hop-key";
      const remove=x("button",box,"Удалить ключ Groq");
      remove.id="hop-key-delete";
      panel.addEventListener("popupshown",()=>{
        remove.hidden=!groq.configured();
        change.label=remove.hidden?"Хоппи-чан · Добавить ключ Groq":"Хоппи-чан · Изменить ключ Groq";
      });
      change.addEventListener("command",()=>{panel.hidePopup();groq.settings(window)});
      remove.addEventListener("command",()=>{panel.hidePopup();groq.settings(window,true)});
    }
    const head=x("hbox",box);
    head.id="hop-summary";
    const summary=x("vbox",head);
    summary.setAttribute("flex","1");
    x("label",summary,"ПАМЯТЬ").id="hop-eyebrow";
    status=x("label",summary);
    x("image",head).id="hop-sleeper";
    status.id="hop-status";
    detail=x("label",summary);
    const track=x("hbox",box);
    track.id="hop-track";
    meter=x("spacer",track);
    const action=x("button",box,"Выгрузить фоновые вкладки");
    action.id="hop-sleep";
    action.addEventListener("command",async()=>{
      action.disabled=true;
      try{detail.value="Сейчас выгружено  ·  "+await run(true)}
      catch(e){detail.value="Не удалось выгрузить вкладки";console.error(e)}
      finally{action.disabled=false}
    });
    function group(title,key,items){
      x("label",box,title).className="hop-caption";
      const row=x("hbox",box);
      row.className="hop-segments";
      for(const [value,name] of items){
        const node=x("button",row,name);
        node.dataset.pref=key;
        node.dataset.value=value;
        node.addEventListener("command",()=>{
          if(key!=="theme")prefs.setIntPref("hop."+key,value);
          else prefs.setStringPref("hop.theme",value);
          refresh();
        });
      }
    }
    group("Время до выгрузки","minutes",[[0,"Выкл."],[5,"5 мин"],[20,"20 мин"],[60,"1 ч"]]);
    group("Оформление","theme",[["auto","Система"],["light","Светлое"],["dark","Тёмное"]]);
    group("Вкладок в памяти","cap",[[4,"4"],[8,"8"],[12,"12"],[0,"Без лим."]]);
    const note=x("label",box,"Сверх лимита — после 60–90 с простоя");
    note.id="hop-note";
    note.style.fontSize="12px";
    const left=x("checkbox",box,"Вкладки слева");
    left.id="hop-left";
    left.disabled=["sidebar.verticalTabs","sidebar.position_start","sidebar.revamp"].some(k=>prefs.prefIsLocked(k));
    left.addEventListener("command",()=>{
      const on=left.checked;
      if(on){
        prefs.setBoolPref("sidebar.revamp",true);
        prefs.setBoolPref("sidebar.position_start",document.dir!=="rtl");
      }
      prefs.setBoolPref("sidebar.verticalTabs",on);
      panel.hidePopup();
    });
    const resume=x("checkbox",box,"Восстанавливать окна и вкладки");
    resume.id="hop-resume";
    const startup="browser.startup.page";
    resume.addEventListener("command",()=>{
      prefs.setIntPref(startup,resume.checked?3:1);
    });
    // Flush only explicit settings changes, never tab activity.
    box.addEventListener("command",event=>{
      if(event.target.localName==="checkbox"||event.target.hasAttribute("aria-pressed")){
        prefs.savePrefFile(null);
      }
    });
    const defer=x("checkbox",box,"Загружать ссылки из группы по выбору");
    defer.id="hop-defer";
    const retain=x("checkbox",box,"Держать вкладки загруженными");
    retain.id="hop-keep";
    retain.addEventListener("command",()=>{
      prefs.setBoolPref("hop.keepLoaded",retain.checked);
      refresh();
    });
    defer.style.marginTop="10px";
    defer.addEventListener("command",()=>prefs.setBoolPref("hop.deferBatch",defer.checked));
    const transfer=x("button",box,"Перенести из Firefox…");
    transfer.id="hop-import";
    transfer.addEventListener("command",()=>{
      panel.hidePopup();
      importFirefox().catch(error=>{
        console.error(error);
        Services.prompt.alert(window,"Hop","Не удалось завершить импорт. Проверь доступ к профилю Firefox.");
      });
    });
    const passwords=x("button",box,"Перенести пароли из файла…");
    passwords.id="hop-passwords";
    passwords.addEventListener("command",async()=>{
      panel.hidePopup();
      const title="Перенос паролей";
      const warn="В Firefox открой about:logins → меню ⋯ → «Экспортировать пароли». Выбери полученный CSV или TSV.\n\nФайл содержит пароли в открытом виде. Храни его локально и удали после проверки импорта. Совпадающие записи могут обновиться.";
      if(!Services.prompt.confirm(window,title,warn))return;
      try{
        const picker=Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
        picker.init(window.browsingContext,title,Ci.nsIFilePicker.modeOpen);
        picker.appendFilter("CSV / TSV","*.csv;*.tsv");
        picker.addToRecentDocs=false;
        if(await new Promise(resolve=>picker.open(resolve))!==Ci.nsIFilePicker.returnOK)return;
        if(!/\.(csv|tsv)$/i.test(picker.file.leafName))throw new Error();
        const {LoginCSVImport}=ChromeUtils.importESModule("resource://gre/modules/LoginCSVImport.sys.mjs");
        const rows=await LoginCSVImport.importFromCSV(picker.file.path);
        const added=rows.filter(r=>r.result==="added").length;
        const updated=rows.filter(r=>r.result==="modified").length;
        Services.prompt.alert(window,title,"Добавлено: "+added+"\nОбновлено: "+updated+"\nБез изменений или пропущено: "+(rows.length-added-updated)+"\n\nПроверь записи в about:logins и удали файл экспорта.");
      }catch{
        Services.prompt.alert(window,title,"Не удалось завершить импорт. Проверь формат файла и доступ к менеджеру паролей.");
      }
    });
    const wizard=x("button",box,"Другие браузеры и файлы…");
    wizard.id="hop-migrate";
    wizard.addEventListener("command",()=>{
      panel.hidePopup();
      const {MigrationUtils}=ChromeUtils.importESModule("moz-src:///browser/components/migration/MigrationUtils.sys.mjs");
      MigrationUtils.showMigrationWizard(window,{});
    });
    const settings=x("button",box,"Все настройки Hop");
    settings.id="hop-settings";
    settings.addEventListener("command",()=>{panel.hidePopup();window.openPreferences();});
    panel.addEventListener("popupshown",()=>{
      resume.disabled=prefs.prefIsLocked(startup)||prefs.getBoolPref("browser.privatebrowsing.autostart",false);
      resume.checked=prefs.getIntPref(startup)===3&&!prefs.getBoolPref("browser.privatebrowsing.autostart",false);
      defer.checked=prefs.getBoolPref("hop.deferBatch",true);
      refresh();
    });
  }
  button.addEventListener("command",()=>{
    if(!panel)createPanel();
    refresh();
    panel.openPopup(button,"after_start");
  });
});
