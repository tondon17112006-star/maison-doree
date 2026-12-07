import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../server/src/',import.meta.url)),issues=[];let files=0,relativeImports=0;
function exactCase(file){let current=path.parse(file).root;for(const part of file.slice(current.length).split(path.sep)){if(!fs.readdirSync(current).includes(part))return false;current=path.join(current,part);}return true;}
function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory()){if(e.name!=='generated')walk(f);continue;}if(!f.endsWith('.ts')||f.endsWith('.test.ts'))continue;files++;const source=fs.readFileSync(f,'utf8');
  for(const m of source.matchAll(/(?:from\s*|import\s*\()(['"])(\.[^'"\r\n]+)\1/g)){
    relativeImports++;const base=path.resolve(path.dirname(f),m[2]);const candidates=base.endsWith('.js')?[base.slice(0,-3)+'.ts',base]:[base,base+'.ts',path.join(base,'index.ts')];const found=candidates.find(c=>fs.existsSync(c));if(!found||!exactCase(found))issues.push({file:path.relative(root,f),import:m[2]});
  }
  if(/(?:spawn|execFile|execSync)\([^\n]*(?:powershell|cmd\.exe|\.exe)/i.test(source))issues.push({file:path.relative(root,f),problem:'Windows-specific runtime subprocess'});
}}
walk(root);console.log(JSON.stringify({sourceFiles:files,relativeImports,caseOrWindowsRuntimeIssues:issues,actualLinuxExecution:'NOT_RUN: Docker/WSL unavailable; this checks source portability only'}));if(issues.length)process.exitCode=1;
