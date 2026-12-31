'use strict';
const http = require('node:http');
const { readdirSync, statSync, createReadStream } = require('node:fs');
const { join, extname } = require('node:path');
const { syncBuiltinESMExports } = require('node:module');
const mount = '/SHIMON';
const root = join(__dirname, 'site');
const assets = new Map();
const types = new Map(Object.entries({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml','.glb':'model/gltf-binary'}));
function load(dir, base='') {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const name = entry.name;
    if (name === '.' || name === '..' || /[\\/\u0000-\u001f]/.test(name)) throw new Error('Unexpected portfolio filename');
    const full = join(dir,name), relative = `${base}/${name}`;
    if (entry.isDirectory()) load(full,relative);
    else {
      const mime=types.get(extname(name).toLowerCase());
      if (!entry.isFile() || !mime) throw new Error('Unexpected portfolio file type');
      assets.set(mount+relative,{full,mime,size:statSync(full).size});
    }
  }
}
load(root);
const index=assets.get(`${mount}/index.html`);
if (!index) throw new Error('Portfolio index missing');
assets.set(mount,index);
assets.set(`${mount}/`,index);
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
function handle(req,res,next,ctx) {
  const raw = (req.url || '').split('?',1)[0];
  if (raw !== mount && !raw.startsWith(`${mount}/`)) return next.call(ctx,req,res);
  let path;
  try { path = decodeURIComponent(raw); } catch { res.writeHead(400).end(); return; }
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',csp);
  if (req.method!=='GET' && req.method!=='HEAD') {
    res.setHeader('Allow','GET, HEAD');
    res.writeHead(405).end();
    return;
  }
  if (path === mount) {
    const query = (req.url || '').split('?').slice(1).join('?');
    res.writeHead(308,{Location:`${mount}/${query ? `?${query}` : ''}`}).end();
    return;
  }
  const asset=assets.get(path);
  if (!asset) {res.writeHead(404).end(); return;}
  res.setHeader('Content-Type',asset.mime);
  res.setHeader('Content-Length',asset.size);
  res.setHeader('Cache-Control',asset===index?'no-cache':'public, max-age=3600');
  if (req.method==='HEAD') {res.writeHead(200).end(); return;}
  const stream=createReadStream(asset.full);
  stream.on('error', err=>{if (!res.headersSent) {res.removeHeader('Content-Length');res.writeHead(500).end();} else res.destroy(err);});
  stream.pipe(res);
}
const original=http.createServer;
http.createServer=function (...args) {
  const listenerIndex=typeof args[0]==='function'?0:typeof args[1]==='function'?1:-1;
  if (listenerIndex===-1) return Reflect.apply(original,this,args);
  const next=args[listenerIndex];
  args[listenerIndex]=function portfolioScope(req,res) {return handle(req,res,next,this);};
  return Reflect.apply(original,this,args);
};
syncBuiltinESMExports();
