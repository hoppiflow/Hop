from pathlib import Path
import difflib,re

def apply(tree:Path,src:Path,js:str):
    """Apply once to a clean Firefox release source tree. Leave the original archive intact."""
    browser=tree/'browser'
    if (browser/'config/version_display.txt').read_text().strip()!='162.0.2':
        raise ValueError("Unsupported Firefox source version")
    edits={
        'base/content/browser-init.js':js,
        'branding/unofficial/content/aboutDialog.css':(src/'start.css').read_text(encoding='utf8'),
        'themes/linux/browser.css':(src/'hop.css').read_text(encoding='utf8'),
        'themes/windows/browser.css':(src/'hop.css').read_text(encoding='utf8'),
        'app/profile/firefox.js':(src/'prefs.js').read_text(encoding='utf8'),
        'branding/unofficial/locales/en-US/brand.ftl':None,
    }
    changes={}
    patch=[]
    for rel,addition in edits.items():
        path=browser/rel
        before=path.read_text(encoding='utf8')
        if 'Hop desktop' in before:
            raise ValueError('Already patched')
        if addition is None:
            after=re.sub(r'^(-brand-(?:shorter-name|short-name|shortcut-name|full-name|product-name)\s*=).*',r'\1 Hop',before,flags=re.M)
        else:
            after=before+'\n/* Hop desktop */\n'+addition+'\n'
        if after==before:
            raise ValueError(rel)
        changes[path]=after
        patch.extend(difflib.unified_diff(before.splitlines(True),after.splitlines(True),'a/browser/'+rel,'b/browser/'+rel))
    def change(rel, *substitutions):
        rel=rel if rel.startswith("gfx/") else "browser/"+rel
        path=tree/rel
        before=after=path.read_text(encoding="utf8")
        for a,b in substitutions:
            if after.count(a)!=1: raise ValueError((rel,a))
            after=after.replace(a,b)
        changes[path]=after
        patch.extend(difflib.unified_diff(before.splitlines(True),after.splitlines(True),'a/'+rel,'b/'+rel))
    change("branding/unofficial/locales/en-US/brand.properties",*((key+"=Nightly",key+"=Hop") for key in ["brandShorterName","brandShortName","brandFullName"]))
    entry="  content/branding/aboutDialog.css"
    icons="search private settings download bookmarks history sleep offline wave".split()
    extra=["hop-groq-parent.sys.mjs","hop-groq-child.sys.mjs","hop-pages.css","hop-assistant.png","hop-assistant.js"]+["hop-"+name+".png" for name in icons]
    extra+=sorted(p.name for p in (src/"icons").glob("hop-*.svg"))
    change("branding/unofficial/content/jar.mn",(entry,entry+"".join("\n  content/branding/"+f for f in extra)))
    change("base/content/blanktab.html",
        ("style-src chrome:;", "style-src chrome:; img-src chrome://branding; script-src chrome://branding/content/hop-assistant.js; form-action 'none';"),
        ("  </head>",'    <link rel="stylesheet" href="chrome://branding/content/aboutDialog.css" />\n  </head>'),
        ("</html>",(src/'start.html').read_text(encoding="utf8")+"</html>"))
    change("gfx/webrender_bindings/src/bindings.rs",("""    let texture_cache_config = if is_main_window {
        TextureCacheConfig::DEFAULT""","""    let texture_cache_config = if is_main_window && cfg!(target_os = "windows") {
        // Allocate smaller atlases on demand, retaining standalone large images.
        TextureCacheConfig {
            color8_linear_texture_size: 1024,
            color8_glyph_texture_size: 1024,
            alpha8_glyph_texture_size: 1024,
            ..TextureCacheConfig::DEFAULT
        }
    } else if is_main_window {
        TextureCacheConfig::DEFAULT"""))
    change("branding/unofficial/configure.sh",("MOZ_APP_DISPLAYNAME=Nightly","MOZ_APP_DISPLAYNAME=Hop"))
    change("branding/unofficial/branding.nsi",('BrandFullNameInternal "Mozilla Developer Preview"','BrandFullNameInternal "Hop"'),('BrandFullName         "Mozilla Developer Preview"','BrandFullName         "Hop"'))
    change("components/tabbrowser/TabUnloader.sys.mjs",
        ("  isDiscardable(tab) {","""  // Recheck streams and private state after async session preparation.
  hopCanDiscard(tab) {
    return determineTabBaseWeight({ tab }, DefaultTabUnloaderMethods) === 0;
  },

  isDiscardable(tab) {"""),
        ("    tabMethods = DefaultTabUnloaderMethods\n  ) {\n    let tabs = [];","    tabMethods = DefaultTabUnloaderMethods,\n    hopOwner = null\n  ) {\n    let tabs = [];"),
        ("    for (let tab of tabMethods.iterateTabs()) {","""    for (let tab of tabMethods.iterateTabs()) {
      if (hopOwner && tab.gBrowser !== hopOwner) {
        continue;
      }"""))
    change("components/tabbrowser/Tabbrowser.sys.mjs",
        ("      let tab = this.addTab(aURIs[i], params);","""      // A bookmark batch can keep unopened GETs in SessionStore.
      if (
        !Services.prefs.getBoolPref("hop.keepLoaded", false) &&
        Services.prefs.getBoolPref("hop.deferBatch", true) &&
        triggeringPrincipal?.isSystemPrincipal &&
        !params.postData && !policyContainer && !fromExternal &&
        !allowInheritPrincipal && !tabGroup &&
        !lazy.PrivateBrowsingUtils.isWindowPrivate(this.documentGlobal) &&
        /^https?:\\/\\//i.test(aURIs[i])
      ) {
        try {
          const address = Services.io.newURI(aURIs[i]);
          if (address.host && !address.userPass) {
            params.createLazyBrowser = true;
            params.lazyTabTitle = address.displayHost;
          }
        } catch {
          // Leave malformed input to the normal fixup path.
        }
      }
      let tab = this.addTab(aURIs[i], params);"""))
    for path,after in changes.items():
        path.write_text(after,encoding='utf8',newline='\n')
    (src.parent/'Hop.patch').write_text(''.join(patch),encoding='utf8',newline='\n')
