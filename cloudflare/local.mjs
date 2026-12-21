// Build a hosted local preview with real Worker routes and a persistent local D1.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
function run(command,args){const result=spawnSync(command,args,{cwd:root,stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
run('npm',['run','build']);
const local=path.join(root,'.wrangler/local-short-links'),assets=path.join(local,'assets');mkdirSync(local,{recursive:true});rmSync(assets,{recursive:true,force:true});cpSync(path.join(root,'dist'),assets,{recursive:true});
const original=readFileSync(path.join(assets,'index.html'),'utf8'),hosted=original.replace(/<meta\s+name=["']?cymatics-online["']?[^>]*>/i,'<meta name="cymatics-online" content="enabled">');
if(original===hosted)throw new Error('The online-share marker is missing.');
for(const name of ['index.html','Cymatics.art.html'])writeFileSync(path.join(assets,name),hosted);
const worker=readFileSync(path.join(assets,'service-worker.js'),'utf8'),revision=createHash('sha256').update(worker).update(hosted).digest('hex');writeFileSync(path.join(assets,'service-worker.js'),worker.replace(/(const cacheName = `\$\{cachePrefix\})[a-f0-9]{64}/,(_,prefix)=>prefix+revision));
const production=JSON.parse(readFileSync(path.join(root,'wrangler.jsonc'),'utf8'));
const config=path.join(local,'wrangler.jsonc');writeFileSync(config,JSON.stringify({name:'cymatics-art-local',main:path.join(root,'cloudflare/worker.mjs'),compatibility_date:production.compatibility_date,assets:{...production.assets,directory:assets},d1_databases:production.d1_databases.map(db=>({...db,migrations_dir:path.join(root,'cloudflare/migrations')}))},null,2));
run('npx',['wrangler','d1','migrations','apply','cymatics-art','--local','--config',config]);
const child=spawn('npx',['wrangler','dev','--config',config],{cwd:root,stdio:'inherit'});child.on('exit',code=>process.exit(code||0));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
