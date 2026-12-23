import { spawnSync } from "node:child_process";
const py=spawnSync("python3",["-c",`import zipfile
from pathlib import Path
files=[Path('README.md'),Path('package.json'),Path('package-lock.json'),Path('.gitignore'),*Path('.github').rglob('*.yml'),*Path('supabase').glob('*.sql'),*Path('tests').glob('*.js'),*Path('scripts').glob('*.mjs'),*[p for p in Path('dist').rglob('*') if p.is_file() and p.suffix!='.zip']]
with zipfile.ZipFile('dist/SoSuKien-v3.2-source.zip','w',zipfile.ZIP_DEFLATED) as z:
 for p in sorted(files): z.write(p,p.as_posix())
with zipfile.ZipFile('dist/SoSuKien-v3.2-source.zip') as z:
 assert z.testzip() is None
 print('Validated ZIP:',len(z.namelist()),'files')
`],{stdio:"inherit"});
if(py.status!==0)process.exit(py.status??1);
