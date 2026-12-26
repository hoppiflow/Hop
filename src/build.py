from pathlib import Path
import subprocess,sys
src=Path(__file__).resolve().parent
root=src.parent
source_mode=sys.argv[1:2]==['--source']
if not source_mode or len(sys.argv)!=3: sys.exit("Usage: python src/build.py --source TREE")
wasm=root/'work/policy.wasm'
wasm.parent.mkdir(exist_ok=True)
subprocess.run(['rustc','--crate-type=cdylib','--target','wasm32-unknown-unknown','-Copt-level=z','-Cpanic=abort','-Cstrip=symbols','-Clink-arg=-zstack-size=16384',src/'policy.rs','-o',wasm],check=True)
tool=root/'work/node_modules/binaryen/bin/wasm2js'
if not tool.exists():
 subprocess.run(['npm.cmd','install','--prefix',root/'work','--cache',root/'work/npm','--ignore-scripts','--no-audit','--no-fund','binaryen@123.0'],check=True)
generated=subprocess.check_output(['node',tool,wasm,'-O'],text=True).split('export var')[0]
assert 'var retasmFunc' in generated
js=(src/'hop.js').read_text(encoding='utf8').replace('@POLICY@',generated)
if source_mode:
 from patch import apply
 apply(Path(sys.argv[2]),src,js)
 sys.exit(0)
