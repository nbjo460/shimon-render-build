'use strict';
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const {join}=require('node:path');
const crypto=require('node:crypto');
const nodeTest=require('node:test');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const cfg={method:'GET'};
function req(port,path,method=cfg.method) {
  return new Promise((resolve,reject)=>{
    const r=http.request({hostname:'127.0.0.1',port,path,method},s=>{let data=[];s.on('data',x=>data.push(x));s.on('end',()=>resolve({status:s.statusCode,headers:s.headers,data:Buffer.concat(data)}));});
    r.on('error',reject);r.end();
  });
}
nodeTest('case-sensitive mount serves every supplied file; all other traffic stays with the original callback', async()=>{
  const s=http.createServer({keepAliveTimeout:100},function(req,res){assert.equal(this,s);res.setHeader('X-Original','true');res.end(`BASELINE ${req.method} ${req.url}`);});
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  try {
    const port=s.address().port;
    for(const path of ['/','/health','/webhook','/shimon','/SHIMONX','/SHIMON%2Findex.html','/other?q=/SHIMON']) {
      const a=await req(port,path);assert.equal(a.headers['x-original'],'true');assert.equal(a.data.toString(),`BASELINE GET ${path}`);
    }
    assert.equal((await req(port,'/webhook','POST')).data.toString(),'BASELINE POST /webhook');
    const site=join(__dirname,'site');
    const files=fs.readdirSync(site,{recursive:true,withFileTypes:true}).filter(x=>x.isFile());
    for(let n=0;n<files.length;n+=10) await Promise.all(files.slice(n,n+10).map(async f=>{
      const abs=join(f.parentPath,f.name),rel=abs.slice(site.length);
      const url='/SHIMON'+rel.split('/').map(encodeURIComponent).join('/');
      const a=await req(port,url);
      assert.equal(a.status,200,rel);assert.ok(a.headers['content-type'],rel);assert.equal(a.headers['x-original'],undefined,rel);
      assert.equal(hash(a.data),hash(fs.readFileSync(abs)),rel);
      if(rel.includes('\u05d7\u05ea\u05d5\u05e0\u05d5\u05ea')) assert.ok(url.includes('%D7%97'),url);
    }));
    for(const path of ['/SHIMON','/SHIMON?test=1']) {
      const a=await req(port,path);assert.equal(a.status,308,path);assert.equal(a.headers.location,'/SHIMON/'+(path.includes('?')?'?test=1':''));
    }
    for(const path of ['/SHIMON/','/SHIMON/?x=1','/SHIMON/index.html']) {
      const a=await req(port,path);assert.equal(a.status,200);assert.equal(hash(a.data),hash(fs.readFileSync(join(site,'index.html'))));
      assert.equal((await req(port,path,'HEAD')).data.length,0);
    }
    assert.equal((await req(port,'/SHIMON','POST')).status,405);
    for (const path of ['/SHIMON/not-found','/SHIMON/../%2e%2e/etc/passwd','/SHIMON/%2e%2e%2f/etc/passwd','/SHIMON//index.html','/SHIMON/%2e%2e%2f%2e%2e%2fetc%2fpasswd']) assert.equal((await req(port,path)).status,404,path);
    assert.equal((await req(port,'/SHIMON/%zz')).status,400);
    console.log(`Verified ${files.length} static asset responses byte-for-byte`);
  } finally { s.closeAllConnections(); await new Promise(resolve=>s.close(resolve)); }
});
