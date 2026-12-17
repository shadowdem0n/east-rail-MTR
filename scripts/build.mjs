import fs from 'node:fs/promises';
const ext={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',webmanifest:'application/manifest+json',png:'image/png'};
await fs.rm('dist',{recursive:true,force:true});
await fs.mkdir('dist/server',{recursive:true});
await fs.mkdir('dist/.openai',{recursive:true});
try {
  await fs.copyFile('.openai/hosting.json','dist/.openai/hosting.json');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
  await fs.copyFile('.openai/hosting.example.json','dist/.openai/hosting.json');
}
await fs.cp('drizzle','dist/drizzle',{recursive:true});
const assets={};
for(const f of await fs.readdir('web')){
 const suffix=f.split('.').at(-1);
 if(!(suffix in ext))continue;
 const binary=suffix==='png';
 assets['/'+f]=[ext[suffix],await fs.readFile('web/'+f,binary?'base64':'utf8'),binary];
}
// Produce one self-contained Worker module, including all static assets.
const model=await fs.readFile('worker/model.mjs','utf8');
const main=await fs.readFile('worker/main.mjs','utf8');
await fs.writeFile('dist/server/index.js','const assets = '+JSON.stringify(assets)+';\n'+model.replace(/^export /gm,'')+main.replace(/^import .*\n/gm,''));
