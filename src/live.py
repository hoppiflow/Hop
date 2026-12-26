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
  function tick(){
    let sum=0;
    for(let i=0;i<buf.length;i+=4096)sum+=buf[i];
    document.title=total()+' '+(++counter);
    function total(){return (sum===14336 && buf.length===8388608 && document.getElementsByTagName("p").length===1200?'Ready ':'Bad ')+location.pathname}
  }
  let counter=0;tick();setInterval(tick,1200);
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
if '--preview' in sys.argv:exe=P('work/preview/firefox.exe').resolve()
if '--full' in sys.argv:exe=P('obj/dist/bin/firefox.exe').resolve()
if '--v3' in sys.argv:exe=P('work/v3/native/firefox.exe').resolve()
if '--package' in sys.argv:exe=P('obj/dist/firefox/firefox.exe').resolve()
if '--reuse' in sys.argv:
 profile=P('work','live-'+('v3' if '--v3' in sys.argv else name)).resolve()
 profile.mkdir(exist_ok=True)
else:profile=P(tempfile.mkdtemp(dir='work')).resolve()
with socket.socket() as sock:
 sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
smoke='--ui' in sys.argv
(profile/'user.js').write_text(f'user_pref("marionette.port",{port});\nuser_pref("browser.shell.checkDefaultBrowser",false);\nuser_pref("browser.aboutwelcome.enabled",false);\n')
import os
with (profile/'user.js').open('a') as f:
 f.write('user_pref("hop.keepLoaded",true);\nuser_pref("hop.minutes",0);\nuser_pref("hop.cap",0);\nuser_pref("hop.deferBatch",false);\n')
 if '--prefs' in sys.argv:
  for k,v in json.loads(P(sys.argv[sys.argv.index('--prefs')+1]).read_text()).items():
   f.write('user_pref('+json.dumps(k)+','+json.dumps(v)+');\n')
if '--single' in sys.argv:
 with (profile/'user.js').open('a') as f:f.write('user_pref("dom.ipc.processCount.webIsolated",1);\n')
if smoke:
 with (profile/'user.js').open('a') as f:f.write('user_pref("remote.prefs.recommended",false);\n')
proc=subprocess.Popen([exe,'-no-remote','-profile',profile,*([] if smoke else ['-headless']),'-marionette','-remote-allow-system-access','about:blank'],env=dict(os.environ,MOZ_REMOTE_ALLOW_SYSTEM_ACCESS="1"),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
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
  print('build',js("return [Services.appinfo.appBuildID,Services.prefs.getIntPref('gfx.webrender.picture-tile-width'),Services.prefs.getBoolPref('hop.keepLoaded',false)]"))
  measure('start')
  js('b.selectedBrowser.loadURI(Services.io.newURI("'+url+'1"),{triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()})')
  for n in [5,10,20]:
   js('const urls='+json.dumps(urls)+';while(b.tabs.length<'+str(n)+') b.addTrustedTab(urls[b.tabs.length%urls.length]+(b.tabs.length+1));')
   for _ in range(100):
    if js('return Array.from(b.tabs).every(t=>t.label.startsWith("Ready"))'):break
    time.sleep(.3)
   else:raise Exception(js('return Array.from(b.tabs,t=>t.label)'))
   measure(n)
  print("processes",js("return [Services.appinfo.fissionAutostart,Services.prefs.getIntPref('dom.ipc.processCount.webIsolated',-1),Array.from(new Set(Array.from(b.tabs,t=>t.linkedBrowser.browsingContext.currentWindowGlobal.osPid))).length]"))
  def ticks():
   state=js("return Array.from(b.tabs,t=>[t.label,t.hasAttribute('pending'),t.linkedBrowser.browsingContext?.currentWindowGlobal?.innerWindowId])")
   assert len(state)==20 and all(t.startswith('Ready ') and not pending and win for t,pending,win in state),state
   return [(t.split()[1],int(t.split()[2]),win) for t,_,win in state]
  first=ticks()
  if '--gc' in sys.argv:js("Cc['@mozilla.org/memory-reporter-manager;1'].getService(Ci.nsIMemoryReporterManager).minimizeMemoryUsage(()=>{})")
  time.sleep(90 if "--long" in sys.argv else 20)
  measure("live")
  last=ticks()
  assert all(a==b and d>c and e==f for (a,c,e),(b,d,f) in zip(first,last)),(first,last)
  print("live check",len(last),min(b[1]-a[1] for a,b in zip(first,last)))
  if '--report' in sys.argv:
   js(r"""window.hopMem={};window.hopDone=false;
   Cc['@mozilla.org/memory-reporter-manager;1'].getService(Ci.nsIMemoryReporterManager).getReports((proc,path,kind,units,amount)=>{
     if(units!==0)return;
     let label=path.split('/');let k=label[0]==='explicit'?label.slice(0,2).join('/'):label[0];
     if(['explicit/gfx','explicit/js-non-window'].includes(k))k=label.slice(0,4).join('/');if(k.includes('zones/zone')) k='zone/'+(label[4]||'other').split('(')[0];
     let r=window.hopMem; r[k]=(r[k]||0)+amount
   },null,()=>window.hopDone=true,null,false)""")
   for _ in range(120):
    if js('return window.hopDone'):break
    time.sleep(.25)
   print("report",json.dumps({k:round(v/1048576,2) for k,v in js("return window.hopMem").items() if v>1048576}))
 finally:call('Marionette:Quit',flags=['eForceQuit'])
run()



