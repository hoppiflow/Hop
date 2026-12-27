import socketserver
import sys,pathlib,tempfile,subprocess,socket,time,json,threading,http.server,statistics
P=pathlib.Path
sys.path.insert(0,'work/lib')
import psutil
requests=[]
class LocalServer(http.server.ThreadingHTTPServer):
 def server_bind(self):
  socketserver.TCPServer.server_bind(self)
  self.server_name,self.server_port=self.server_address
class Page(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path.startswith("/batch"):requests.append(self.path)
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers()
  self.wfile.write(b"""<input id="note"><script>
  window.buf=new Uint8Array(8*1024*1024);buf.fill(7);
  for(let i=0;i<1200;i++){let p=document.createElement('p');p.textContent='Hop memory test '+i;document.body.append(p)}
  document.title='Ready '+location.pathname
  </script>""")
 def log_message(self,*a): pass
server=LocalServer(('127.0.0.1',0),Page)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/'%server.server_port
urls=[url]
if '--mixed' in sys.argv:
 for i in range(2,6):
  host='127.0.0.'+str(i)
  extra=LocalServer((host,0),Page)
  threading.Thread(target=extra.serve_forever,daemon=True).start()
  urls.append('http://%s:%s/'%(host,extra.server_port))
name=sys.argv[1]
exe=P('native/firefox.exe').resolve() if name=='Hop' else P(r'C:\Program Files\Mozilla Firefox\firefox.exe')
if '--baseline' in sys.argv:exe=P('work/pre-sec-native/firefox.exe').resolve()
if '--preview' in sys.argv:exe=P('work/preview/firefox.exe').resolve()
if '--full' in sys.argv:exe=P('obj/dist/bin/firefox.exe').resolve()
if '--v2' in sys.argv:exe=P('work/v2/native/firefox.exe').resolve()
if '--package' in sys.argv:exe=P('obj/dist/firefox/firefox.exe').resolve()
profile=P(tempfile.mkdtemp(dir='work')).resolve()
with socket.socket() as sock:
 sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
smoke='--ui' in sys.argv
(profile/'user.js').write_text(f'user_pref("marionette.port",{port});\nuser_pref("browser.shell.checkDefaultBrowser",false);\nuser_pref("browser.aboutwelcome.enabled",false);\n')
import os
if '--private-ui' in sys.argv:
 with (profile/'user.js').open('a') as f:f.write('user_pref("browser.privatebrowsing.autostart",true);\n')
if '--loaded' in sys.argv:
 with (profile/'user.js').open('a') as f:f.write('user_pref("hop.keepLoaded",true);\nuser_pref("remote.prefs.recommended",false);\n')
if '--single' in sys.argv:
 with (profile/'user.js').open('a') as f:f.write('user_pref("dom.ipc.processCount.webIsolated",1);\n')
if smoke:
 with (profile/'user.js').open('a') as f:f.write('user_pref("remote.prefs.recommended",false);\n')
proc=subprocess.Popen([exe,*(['-private'] if '--private-ui' in sys.argv else []),'-no-remote','-profile',profile,*([] if smoke else ['-headless']),'-marionette','-remote-allow-system-access','about:blank'],env=dict(os.environ,MOZ_REMOTE_ALLOW_SYSTEM_ACCESS="1"),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def run():
 for _ in range(120):
  try: s=socket.create_connection(('127.0.0.1',port),.5);break
  except OSError:time.sleep(.5)
 s.settimeout(60);f=s.makefile('rb')
 def read():
  n=b''
  while (c:=f.read(1))!=b':':
   if not c:raise EOFError
   n+=c
  return json.loads(f.read(int(n)))
 print(read())
 def call(method,**kw):
  b=json.dumps([0,1,method,kw]).encode();s.sendall(str(len(b)).encode()+b':'+b)
  _,_,err,res=read()
  if err:raise Exception(err)
  return res
 pid=call('WebDriver:NewSession',capabilities={'alwaysMatch':{}})['capabilities']['moz:processID']
 root=psutil.Process(pid)
 call('Marionette:SetContext',value='chrome')
 def js(code):
  return call('WebDriver:ExecuteScript',script='const b=window.gBrowser;'+code,args=[],newSandbox=True)['value']
 def measure(label):
  time.sleep(4);rows=[]
  for i in range(5):
   group=[root]+root.children(recursive=True)
   uss=rss=0
   for p in group:
    try:
     rss+=p.memory_info().rss;uss+=p.memory_full_info().uss
    except psutil.NoSuchProcess:pass
   rows.append([len(group),round(uss/2**20,1),round(rss/2**20,1)])
   time.sleep(.4)
  print(label, list(map(statistics.median,zip(*rows))),js('return [b.tabs.length,Array.from(b.tabs).filter(t=>t.hasAttribute("pending")).length,typeof window.Hop]'))
 try:
  if smoke:
   time.sleep(2)
   print(js("""return {sandbox:Services.prefs.getIntPref('security.sandbox.content.level',-1),phishing:Services.prefs.getBoolPref('browser.safebrowsing.phishing.enabled',false),malware:Services.prefs.getBoolPref('browser.safebrowsing.malware.enabled',false),fission:Services.appinfo.fissionAutostart,hopCheck:typeof ChromeUtils.importESModule("moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs").TabUnloader.hopCanDiscard}"""))
   if "--security" in sys.argv:
    state=js("""const p=Services.prefs;
     const keys=['dom.security.https_only_mode','dom.security.https_only_mode_pbm','privacy.trackingprotection.enabled','privacy.trackingprotection.pbmode.enabled','browser.safebrowsing.phishing.enabled','browser.safebrowsing.malware.enabled','browser.safebrowsing.downloads.enabled','xpinstall.signatures.required'];
     return [p.getStringPref('browser.contentblocking.category'),Services.appinfo.fissionAutostart,p.getIntPref('security.sandbox.content.level'),keys.filter(k=>!p.getBoolPref(k,false))]""")
    print("category, fission, sandbox, disabled",state)
    time.sleep(6)
    print("update request",js("""const lm=Components.classes["@mozilla.org/url-classifier/listmanager;1"].getService(Components.interfaces.nsIUrlListManager);
     const tables=["phish","malware"].map(k=>Services.prefs.getStringPref("urlclassifier."+k+"Table","")).join(",").split(",").filter(t=>t.startsWith("goog"));
     return [tables,lm.isRegistered(),tables.length>0 && lm.forceUpdates(tables.join(","))]"""))
    for _ in range(14):
     time.sleep(5)
     updates=js("""return ["mozilla","google4"].map(provider=>Number(Services.prefs.getStringPref("browser.safebrowsing.provider."+provider+".lastupdatetime","0"))>0)""")
     if all(updates):break
    print("Mozilla and Google last update recorded",updates)
    files=[f.name for f in (profile/"safebrowsing/google4").glob("*") if f.stat().st_size>0]
    print("google4",files,"other tables",len(list((profile/"safebrowsing").glob("*.sbstore"))))
    assert state[:2]==["strict",True] and state[2]>=9 and not state[3]
    if not updates[1] or not files:raise RuntimeError("No verified Google list download")
    return
   print(js("""const c=document.getElementById('hop-control');c.doCommand();
   return [document.title,c.getBoundingClientRect().width,window.getComputedStyle(c).backgroundColor,Services.prefs.getIntPref('hop.minutes'),Services.prefs.getBoolPref('datareporting.healthreport.uploadEnabled')]"""))
   time.sleep(1)
   print(js("""const p=document.getElementById('hop-panel');let buttons=p.querySelectorAll('button');buttons[7].doCommand();
   return [p.state,p.getBoundingClientRect().height,document.documentElement.getAttribute('hop-theme'),Array.from(buttons,b=>[b.label,b.clientWidth,b.scrollWidth])]"""))
   if "--look" in sys.argv:
    import base64
    def screenshot(dest):
     try:
      shot=call("WebDriver:TakeScreenshot",full=False)
      (P("work")/(dest+".png")).write_bytes(base64.b64decode(shot["value"]))
     except Exception as e: print("screenshot",str(e)[:100])
    print("memory",js("""const p=document.querySelector('#hop-body'),s=document.querySelector('#hop-sleeper');
     return [p.clientWidth,p.scrollWidth,p.clientHeight,p.scrollHeight,window.getComputedStyle(s).listStyleImage]"""))
    js("document.getElementById('hop-panel').hidePopup()")
    if '--light-ui' in sys.argv: js('Services.prefs.setStringPref("hop.theme","light")')
    targets=['about:privatebrowsing'] if '--private-ui' in sys.argv else ['about:newtab','about:preferences','about:downloads','about:addons','about:privatebrowsing']
    if "--settings-only" in sys.argv:targets=['about:preferences','about:downloads']
    for target in targets:
     js("b.selectedTab=b.addTrustedTab("+json.dumps(target)+")")
     time.sleep(18 if target in ('about:preferences','about:privatebrowsing') else 4)
     screenshot('ui-'+target[6:]+('-private' if '--private-ui' in sys.argv else ''))
     call("Marionette:SetContext",value="content")
     handles=call("WebDriver:GetWindowHandles")
     call("WebDriver:SwitchToWindow",handle=handles[-1])
     info=call("WebDriver:ExecuteScript",script="""const root=document.documentElement,cs=window.getComputedStyle(root);
      const el=document.querySelector('#search-container,#about-private-browsing-logo,#downloadsListEmptyDescription,#downloadsEmptyDescription');
      return [document.documentURI,cs.colorScheme,cs.getPropertyValue('--hop-paper'),cs.backgroundColor,window.getComputedStyle(document.body||root).backgroundColor,el?.id,
        el?window.getComputedStyle(el,el.id.includes('logo')?null:'::before').backgroundImage:null,document.querySelector('#hop-start img')?.naturalWidth,document.readyState,document.body?.innerText?.slice(0,55),document.querySelector('moz-page-nav')?.id]""",args=[],newSandbox=True)["value"]
     print("page",info)
     call("Marionette:SetContext",value="chrome")
    return
   if '--tabs' in sys.argv:
    js("document.getElementById('hop-left').click()")
    time.sleep(2)
    left=js("return [b.tabContainer.verticalMode,b.selectedTab.getBoundingClientRect().x,b.selectedBrowser.getBoundingClientRect().x]")
    print('left',left)
    assert left[0] and left[1]<left[2]
    js("document.getElementById('hop-control').doCommand()")
    time.sleep(.6)
    js("document.getElementById('hop-left').click()")
    time.sleep(1)
    assert not js("return b.tabContainer.verticalMode")
    js('b.selectedTab=b.addTrustedTab('+json.dumps(url+'batch-check')+')')
    time.sleep(3)
    def toggle(index):
     result=js("""const t=b.tabs[INDEX],menu=document.getElementById('tabContextMenu'),item=document.getElementById('hop-background');
     let result=[];
     menu.addEventListener("popupshowing",function onOpen(e){
       if(e.target!==menu)return;
       menu.removeEventListener("popupshowing",onOpen);
       result=[Array.from(b.tabs).indexOf(window.TabContextMenu.contextTab),item.hidden,item.getAttribute('checked')];
       item.dispatchEvent(new window.Event('command',{bubbles:true}));
       result.push(item.getAttribute('checked'), t.ownerDocument===document, t.isConnected);
     });
     t.addEventListener('hopTest',e=>menu.openPopup(t,'after_start',0,0,true,false,e),{once:true});
     t.dispatchEvent(new window.MouseEvent('hopTest',{button:2}));
     menu.hidePopup();return result""".replace("INDEX",str(index)))
     print('context',result)
     assert result[:2]==[index,False]
    toggle(1)
    js("b.selectedTab=b.tabs[0]")
    time.sleep(3)
    print("paused",js("return [b.tabs[1].hasAttribute('pending'),b.tabs[1].label]"))
    assert js("return b.tabs[1].hasAttribute('pending')")
    toggle(1)
    time.sleep(4)
    print("resumed",js("return [b.tabs[1].hasAttribute('pending'),b.tabs[1].label,Array.from(b.tabs).indexOf(b.selectedTab)]"))
    assert js("return !b.tabs[1].hasAttribute('pending') && b.tabs[1].label.startsWith('Ready') && b.selectedTab===b.tabs[0]")
    return
   if '--assistant' in sys.argv:
    import base64
    js('document.getElementById("hop-panel").hidePopup(); window.BrowserCommands.openTab()')
    time.sleep(3)
    call("Marionette:SetContext",value="content")
    call("WebDriver:SwitchToWindow",handle=call("WebDriver:GetWindowHandles")[-1])
    def runchat(code):
     return call("WebDriver:ExecuteScript",script="const id=x=>document.getElementById(x);"+code,args=[],newSandbox=True)["value"]
    print("open",runchat("id('ask-hop').click();return [document.documentURI,!id('hop-chat').hidden,id('hop-chat-title').textContent,id('hop-eyes').childElementCount]"))
    time.sleep(2)
    print("image",runchat("return [id('hop-figure').naturalWidth,id('hop-figure').naturalHeight]"))
    P('work/hop-chat.png').write_bytes(base64.b64decode(call("WebDriver:TakeScreenshot",full=False)["value"]))
    for q,part in [('Как тебя зовут?', 'Хоппи-чан'),('Сколько будет 7 * 8?', '56'),('Вкладки слева','Вкладки слева'),('1/0','ноль')]:
     a=runchat("id('hop-query').value="+json.dumps(q)+";id('hop-question').requestSubmit();return id('hop-log').lastElementChild.textContent")
     print('answer',a)
     assert part in a
    eye="return Array.from(document.querySelectorAll('.iris'),e=>e.getAttribute('transform'))"
    before=runchat(eye)
    time.sleep(2)
    assert len(before)==18 and before!=runchat(eye)
    assert runchat("id('hop-close').click();return id('hop-chat').hidden")
    print("assistant passed")
    return
   if '--design' in sys.argv:
    state=js("""const c=document.getElementById('hop-control'),p=document.getElementById('hop-panel');
    const icon=c.querySelector('.toolbarbutton-icon');
    return [c.getBoundingClientRect().x,c.getBoundingClientRect().width,icon?.getBoundingClientRect().width,
     window.getComputedStyle(c).listStyleImage,p.state,p.getBoundingClientRect().width,
     window.getComputedStyle(b.selectedTab.querySelector('.tab-background')).backgroundColor]""")
    print("header",state)
    js('document.getElementById("hop-panel").hidePopup(); window.BrowserCommands.openTab()')
    time.sleep(2)
    print("newtab",js("return [b.selectedBrowser.currentURI.spec,b.tabs.length]"))
    call("Marionette:SetContext",value="content")
    handles=call("WebDriver:GetWindowHandles")
    call("WebDriver:SwitchToWindow",handle=handles[-1])
    panel=call("WebDriver:ExecuteScript",script="""return [document.documentURI,document.body.id,
      document.querySelector('img')?.naturalWidth,window.getComputedStyle(document.body).display,document.body.innerText.slice(0,100)]""",args=[],newSandbox=True)["value"]
    print("start",panel)
    assert state[1]>40 and state[2]>20 and state[4]=="open"
    assert panel[1]=='hop-start' and panel[2]>=128 and panel[3]=='grid'
    return
   if '--keep' in sys.argv:
    state=js("""const toggle=document.getElementById("hop-keep");toggle.click();
    return [toggle.checked,Services.prefs.getBoolPref("hop.keepLoaded"),document.getElementById("hop-defer").disabled]""")
    print("keep",state)
    assert state==[True,True,True]
    items=[url+'batch'+str(i) for i in range(8)]
    js('document.getElementById("hop-panel").hidePopup();b.loadTabs('+json.dumps(items)+',{replace:true,inBackground:false,triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()})')
    for _ in range(80):
     if js('return b.tabs.length===8 && Array.from(b.tabs).every(t=>t.label.startsWith("Ready"))'):break
     time.sleep(.25)
    assert len(set(requests))==8
    js("""for(const t of b.tabs)if(!t.selected)Object.defineProperty(t,'lastAccessed',{configurable:true,value:Date.now()-3600000});
    window.Hop.run(false).then(n=>window.n=n).catch(e=>window.n=String(e))""")
    time.sleep(2)
    result=js("return [window.n,b.tabs.length,Array.from(b.tabs).filter(t=>t.hasAttribute('pending')).length]")
    print('automatic unload',result)
    assert result==[0,8,0]
    call('Marionette:SetContext',value='content')
    result=call('WebDriver:ExecuteScript',script="""const c=document.createElement('canvas');c.width=2049;c.height=1050;
    const g=c.getContext('2d');g.fillStyle='rgb(12,34,56)';g.fillRect(0,0,c.width,c.height);document.body.prepend(c);window.scrollTo(0,300);
    return Array.from(g.getImageData(2048,1049,1,1).data);""",args=[],newSandbox=True)['value']
    print("canvas",result)
    assert result==[12,34,56,255]
    return
   js('document.getElementById("hop-panel").hidePopup();for(let i=0;i<5;i++)b.addTrustedTab("'+url+'"+i)')
   time.sleep(5)
   js("""b.pinTab(b.tabs[1]);Services.prefs.setIntPref('hop.minutes',1);
   for(const t of b.tabs)if(!t.selected)Object.defineProperty(t,'lastAccessed',{configurable:true,value:Date.now()-120000});
   window.Hop.run(false).then(n=>window.n=n).catch(e=>window.n=String(e))""")
   time.sleep(3)
   print(js("return [window.n,b.pinnedTabCount,Array.from(b.tabs,t=>[t.pinned,t.selected,t.hasAttribute('pending')])]"))
   target=js("const t=Array.from(b.tabs).find(t=>t.hasAttribute('pending'));const url=t.linkedBrowser.currentURI.spec;b.selectedTab=t;return [url,Array.from(b.tabs).indexOf(t)]")
   time.sleep(3)
   call("Marionette:SetContext",value="content")
   target,index=target
   handles=call("WebDriver:GetWindowHandles")
   print("handles",index,handles)
   call("WebDriver:SwitchToWindow",handle=handles[index])
   state=call("WebDriver:ExecuteScript",script="return [location.href,document.title,document.querySelectorAll('p').length,document.readyState]",args=[],newSandbox=True)["value"]
   print("restore",target,state)
   assert state[0]==target and state[2:]==[1200,"complete"]
   return
  measure('start')
  if '--batch' in sys.argv:
   total=60 if '--large' in sys.argv else 20
   batch=[urls[i%len(urls)]+'batch'+str(i) for i in range(total)]
   js('b.loadTabs('+json.dumps(batch)+',{replace:true,inBackground:false,triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()})')
   for _ in range(120):
    if js('return b.tabs.length==='+str(total)+' && Array.from(b.tabs).every(t=>t.hasAttribute("pending")||t.label.startsWith("Ready"))'):break
    time.sleep(.25)
   measure('batch')
   print('requests',len(set(requests)))
   if name=='Hop' and '--v2' not in sys.argv:assert set(requests)=={'/batch0'},requests
   else:assert len(set(requests))==total,requests
   js('b.selectedTab=b.tabs[12]')
   time.sleep(3)
   print('opened',js('return [b.selectedBrowser.currentURI.spec,b.selectedTab.label]'))
   assert '/batch12' in requests and js('return b.selectedTab.label')=='Ready /batch12'
   return
  js('b.selectedBrowser.loadURI(Services.io.newURI("'+url+'1"),{triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()})')
  for n in [5,10,20]:
   js('const urls='+json.dumps(urls)+';while(b.tabs.length<'+str(n)+') b.addTrustedTab(urls[b.tabs.length%urls.length]+(b.tabs.length+1));')
   for _ in range(100):
    if js('return Array.from(b.tabs).every(t=>t.label.startsWith("Ready"))'):break
    time.sleep(.3)
   else:raise Exception(js('return Array.from(b.tabs,t=>t.label)'))
   measure(n)
  print("processes",js("return [Services.appinfo.fissionAutostart,Services.prefs.getIntPref('dom.ipc.processCount.webIsolated',-1),Array.from(new Set(Array.from(b.tabs,t=>t.linkedBrowser.browsingContext.currentWindowGlobal.osPid))).length]"))
  if '--idle' in sys.argv:
   time.sleep(130)
   measure('idle130')
   if name=='Hop' and '--v2' not in sys.argv:
    pending=js('return Array.from(b.tabs).filter(t=>t.hasAttribute("pending")).length')
    assert pending==16,pending
    js('Services.prefs.setIntPref("hop.cap",8);window.Hop.run(false).catch(e=>window.hopError=String(e))')
    time.sleep(3)
    measure('cap8-after')
    assert js('return Array.from(b.tabs).filter(t=>t.hasAttribute("pending")).length')==16
    js('Services.prefs.setIntPref("hop.minutes",0)')
  if '--quick' in sys.argv:return
  for cycle in range(4):
   if name=='Hop': js('window.Hop.run(true).catch(e=>window.hopError=String(e))')
   else:js('(async()=>{for(const t of Array.from(b.tabs).slice(1)){await b.prepareDiscardBrowser(t);b.discardBrowser(t)}})()')
   time.sleep(2)
   print('error',js('return window.hopError || null'))
   measure('sleep'+str(cycle))
   if cycle<3:
    for i in list(range(1,20))+[0]:
     js('b.selectedTab=b.tabs['+str(i)+']')
     time.sleep(.18)
    time.sleep(3)
    print('restored',js('return Array.from(b.tabs).filter(t=>!t.hasAttribute("pending") && t.label.startsWith("Ready") && !t.hasAttribute("busy")).length'))
 finally:call('Marionette:Quit',flags=['eForceQuit'])
run()


