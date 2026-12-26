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
  function createPanel(){
    panel=x("panel",document.getElementById("mainPopupSet"));
    panel.id="hop-panel";
    const box=x("vbox",panel);
    box.id="hop-body";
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
    const settings=x("button",box,"Все настройки Hop");
    settings.id="hop-settings";
    settings.addEventListener("command",()=>{panel.hidePopup();window.openPreferences();});
    panel.addEventListener("popupshown",()=>{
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
