import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createApp,openWishes} from '../server.mjs';

async function site(t,path=':memory:'){
  const db=openWishes(path),server=createApp(db);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/api/wishes';
  let closed=false;
  async function close(){
    if(closed)return;
    await new Promise(resolve=>server.close(resolve));
    db.close();
    closed=true;
  }
  t.after(close);
  async function visit(){
    const response=await fetch(url);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const cookie=response.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly; SameSite=Strict/);
    return cookie.split(';')[0];
  }
  async function request(cookie,data,expected=200,headers={}){
    const res=await fetch(url,{method:data===undefined?'GET':'POST',body:JSON.stringify(data),
      headers:{cookie,'content-type':'application/json','x-mimi':'wish',...headers}});
    assert.equal(res.status,expected);
    return res.json();
  }
  return {db,visit,request,close};
}

test('voting is idempotent, per browser, reversible, and survives a restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mimi-')),path=join(dir,'test.sqlite');
  const first=await site(t,path);
  const a=await first.visit(),b=await first.visit();
  const vote={id:2,active:true};
  const outcomes=await Promise.all([first.request(a,vote),first.request(a,vote)]);
  assert.equal(outcomes.filter(r=>r.changed).length,1);
  const other=(await first.request(b)).wishes[0];
  assert.equal(other.votes,1);
  assert.equal(other.voted,false);
  assert.equal((await first.request(b,vote)).wishes[0].votes,2);
  await first.close();
  const second=await site(t,path);
  assert.equal((await second.request(a)).wishes[0].voted,true);
  const undo=await second.request(a,{...vote,active:false});
  assert.equal(undo.wishes[0].votes,1);
  assert.equal(undo.wishes[0].voted,false);
  await second.close();
  rmSync(dir,{recursive:true});
});

test('a nomination is private until reviewed, and equivalent submissions merge',async t=>{
  const {db,visit,request}=await site(t);
  const a=await visit(),b=await visit();
  const nomination={animal:'  狗狗 ',breed:'金毛'};
  const {id,wishes}=await request(a,nomination);
  assert.ok(wishes.some(row=>row.id===id&&row.pending));
  assert.ok(!(await request(b)).wishes.some(row=>row.id===id));
  await request(b,{id,active:true},404);
  const duplicate=await request(a,{animal:'狗',breed:'金毛'});
  assert.equal(duplicate.id,id);
  assert.equal(duplicate.changed,false);
  db.prepare("UPDATE wishes SET state='public' WHERE id=?").run(id);
  assert.ok((await request(b)).wishes.some(row=>row.id===id&&!row.pending&&!row.voted));
  assert.equal((await request(b,nomination)).wishes[0].votes,2);
  const extra=await request(a,{animal:'羊驼'});
  assert.ok(!(await request(a,{id:extra.id,active:false})).wishes.some(row=>row.id===extra.id));
});

test('invalid submissions, cross-site writes and excessive nominations are rejected',async t=>{
  const {request,visit}=await site(t);
  const key=await visit(),vote={id:1,active:true};
  await request('',vote,403);
  await request(key,vote,403,{'sec-fetch-site':'cross-site'});
  await request(key,vote,403,{'x-mimi':''});
  await request(key,{animal:'鼠'.repeat(1000)},413);
  for(const data of [null,{},[],{id:1,active:1},{animal:'  '},{animal:'猫',breed:'<img>'},
    {animal:'dog',breed:'1234567890'},{animal:'https://example.org'},{animal:'兔'.repeat(13)}])
    await request(key,data,400);
  for(const animal of ['企鹅','兔狲','仓鼠','狐狸','羊驼'])await request(key,{animal});
  await request(key,{animal:'海豹'},429);
  assert.equal((await request(key,vote)).changed,true);
});
