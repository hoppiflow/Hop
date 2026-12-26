"""Install Hop art at Gecko's existing internal illustration URLs."""
from pathlib import Path
import base64,sys,shutil,zipfile
mapping={}
def group(folder,items):
 for item in items.split():
  name,pose=item.split("=")
  mapping[folder+"/"+name+".svg"]=pose
group("toolkit/themes/shared/illustrations","kit-concerned=heart kit-confetti=party kit-happy=check kit-holding-lock=lock kit-in-circle=wave kit-sympathetic=sad")
group("toolkit/themes/shared/extensions","kit-addons=laptop kit-themes=paint")
group("browser/themes/shared/sidebar","kit-history-import=history kit-page-history=history kit-pinned-tabs-promo=bookmarks kit-tabs-devices-error=offline kit-tabs-devices=sync")
group("browser/themes/shared/privatebrowsing","kit-pbw=private")
group("browser/themes/shared/preferences","fox-ai=laptop")
group("browser/components/profiles/content/assets","kit-profiles-dark=wave kit-profiles-light=wave")
group("browser/components/asrouter/content/assets","fox-with-box-on-cloud=download fox-with-devices=sync fox-with-mobile=sync fox-with-locked-box=lock fox-with-profiles=wave smiling-fox-icon=wave kit-checkmark=check kit-checkmark-flipped=check kit-peek=wave kit-peek-bottom=wave")
group("browser/components/aboutwelcome/assets","br-amo-fox-paint=paint br-backup-fox-in-box=download br-backup-fox-outside-box=download br-fxa-fox-mirror=sync br-gratitude-fox-rock=party br-import-fox-house=bookmarks br-migration-fox-juggle=download br-set-default-fox-heart=heart fox-doodle-backup-restore=download kit-sit-look-up=plant")
group("browser/base/content","kit-signed-out=wave")
group("browser/components/aiwindow/ui/content/assets","kit-meditating=laptop")
group("toolkit/components/satchel/megalist/content/icons","cpm-fox-illustration=lock")
group("browser/components/controlcenter/content/assets","fox-concern=sad")
if __name__=="__main__":
 tree=Path(sys.argv[1])
 root=Path(__file__).resolve().parents[1]
 for path,name in mapping.items():
  file=tree/path
  if not file.is_file():raise FileNotFoundError(file)
  png=root/"work/poses"/(name+".png")
  if not png.exists():png=tree/"browser/branding/unofficial/content"/("hop-"+name+".png")
  data=base64.b64encode(png.read_bytes()).decode()
  file.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 192 192"><image href="data:image/png;base64,{data}" x="8" y="8" width="176" height="176"/></svg>',encoding='ascii')
 if "--stage" in sys.argv:
  files={Path(x).name:x for x in mapping}
  for pref in ("browser/",""):
   with zipfile.ZipFile(root/"native"/pref/"omni.ja") as z:
    for n in z.namelist():
     name=Path(n).name
     if name in files and n.startswith("chrome/"):
      dst=root/"obj/dist/bin"/pref/n
      if dst.is_file() and not dst.samefile(tree/files[name]):shutil.copyfile(tree/files[name],dst)
 print("Hop artwork",len(mapping))
