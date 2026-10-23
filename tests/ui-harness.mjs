import path from 'node:path';
import fs from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const bundled=require('next/dist/compiled/webpack/webpack');
const {webpack}=bundled;
const root=process.cwd(); const output=path.join(root,'test-results','ui-harness');
await new Promise((resolve,reject)=>webpack({mode:'development',devtool:false,entry:path.join(root,'tests/ui-entry.tsx'),output:{path:output,filename:'ui.js'},resolve:{extensions:['.tsx','.ts','.js','.mjs'],alias:{'@':root,'next/navigation':path.join(root,'tests/ui-navigation.mjs'),'next/link':path.join(root,'tests/ui-navigation.mjs')}},module:{rules:[{test:/\.tsx?$/,exclude:/node_modules/,use:path.join(root,'tests/ui-harness-loader.mjs')}]},performance:{hints:false}},(err,stats)=>{if(err||stats.hasErrors())reject(err||new Error(stats.toString({all:false,errors:true})));else resolve();}));
const server=http.createServer(async(req,res)=>{
  try {
    const pathname=new URL(req.url,'http://127.0.0.1').pathname;
    if(pathname.startsWith('/api/')) {res.writeHead(501,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'UI harness requires explicit browser fixtures; no backend is simulated by this server.'}));return;}
    if(pathname==='/ui.js'){res.setHeader('Content-Type','text/javascript');res.end(await fs.readFile(path.join(output,'ui.js')));return;}
    if(pathname==='/style.css'){res.setHeader('Content-Type','text/css');res.end(await fs.readFile(path.join(root,'app/globals.css')));return;}
    if(pathname.startsWith('/branding/')){const file=path.resolve(root,'public','.'+pathname);if(!file.startsWith(path.join(root,'public')+path.sep))throw new Error('Invalid path');res.end(await fs.readFile(file));return;}
    res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/ui.js"></script></body></html>');
  }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(Number(process.env.UI_TEST_PORT||3102),'127.0.0.1',()=>console.log('Isolated UI harness http://127.0.0.1:3102 (no application authentication or backend).'));


