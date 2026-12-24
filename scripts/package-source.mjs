import { spawnSync } from "node:child_process";
const py=spawnSync("python3",["-c",`import zipfile
from pathlib import Path
files=[Path('README.md'),Path('package.json'),Path('package-lock.json'),Path('.gitignore'),*Path('.github').rglob('*.yml'),*[p for p in Path('supabase').rglob('*') if p.is_file() and p.suffix in ('.sql','.ts','.toml') and not p.name.startswith('.env')],*Path('tests').glob('*.js'),*Path('scripts').glob('*.mjs'),*Path('scripts').glob('*.sh'),*Path('scripts').glob('*.ps1'),*[p for p in Path('android').rglob('*') if p.is_file() and not any(part in ('build','.gradle') for part in p.parts) and p.name!='local.properties' and p.suffix in ('.gradle','.properties','.xml','.java','.png')],*[p for p in Path('dist').rglob('*') if p.is_file() and p.suffix not in ('.zip','.apk','.p12','.jks','.keystore') and 'updates' not in p.parts]]
with zipfile.ZipFile('dist/SoSuKien-v3.11-source.zip','w',zipfile.ZIP_DEFLATED) as z:
 for p in sorted(files): z.write(p,p.as_posix())
with zipfile.ZipFile('dist/SoSuKien-v3.11-source.zip') as z:
 assert z.testzip() is None
 print('Validated ZIP:',len(z.namelist()),'files')
`],{stdio:"inherit"});
if(py.status!==0)process.exit(py.status??1);
