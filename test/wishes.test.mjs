import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createApp,openWishes} from '../server.mjs';
import {categories,existingWish,groupOf,initialFields,matches,nameOf} from '../src/wish-catalog.js';
import {portrait} from '../src/wish-art.js';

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
  async function visit(query=''){
    const response=await fetch(url+query);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const cookie=response.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly; SameSite=Strict/);
    return cookie.split(';')[0];
  }
  async function request(cookie,data,expected=200,headers={},query=''){
    const res=await fetch(url+query,{method:data===undefined?'GET':'POST',body:JSON.stringify(data),
      headers:{cookie,'content-type':'application/json','x-mimi':'wish',...headers}});
    assert.equal(res.status,expected);
    assert.equal(res.headers.get('cache-control'),'no-store');
    return res.json();
  }
  const likes=(cookie,data,expected,headers)=>request(cookie,data,expected,{'x-mimi':'like',...headers},'?scope=likes');
  return {db,visit,request,likes,close};
}

test('project likes persist separately from wish votes and count each browser once',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mimi-')),path=join(dir,'likes.sqlite');
  const first=await site(t,path);
  const a=await first.visit('?scope=likes'),b=await first.visit();
  const on={active:true},off={active:false};
  assert.deepEqual(await first.likes(a),{initial:15,count:15,liked:false});
  assert.equal(first.db.prepare('SELECT count(*) AS n FROM project_likes').get().n,0);
  await first.request(a,{id:2,active:true});
  await first.request(a,{animal:'斑马'});
  const pair=await Promise.all([first.likes(a,on),first.likes(a,on)]);
  for(const result of pair)assert.deepEqual(result,{initial:15,count:16,liked:true});
  assert.deepEqual(await first.likes(b),{initial:15,count:16,liked:false});
  assert.deepEqual(await first.likes(b,on),{initial:15,count:17,liked:true});
  await first.close();
  const second=await site(t,path);
  assert.deepEqual(await second.likes(a),{initial:15,count:17,liked:true});
  assert.deepEqual(await second.likes(a,off),{initial:15,count:16,liked:false});
  assert.deepEqual(await second.likes(a,off),{initial:15,count:16,liked:false});
  assert.deepEqual(await second.likes(b),{initial:15,count:16,liked:true});
  assert.deepEqual(await second.likes(b,off),{initial:15,count:15,liked:false});
  const mine=(await second.request(a)).wishes.filter(w=>w.voted);
  assert.equal(mine.length,2);
  assert.ok(mine.some(w=>w.id===2&&w.votes===1));
  assert.ok(mine.some(w=>w.pending&&w.animal==='斑马'));
  await second.close();
  rmSync(dir,{recursive:true});
});

test('only same-site requests with a browser cookie may change project likes',async t=>{
  const {visit,likes,request}=await site(t);
  const key=await visit(),on={active:true};
  await likes('',on,403);
  await likes(key,on,403,{'sec-fetch-site':'cross-site'});
  await likes(key,on,403,{'x-mimi':'wish'});
  await request(key,{id:1,active:true},403,{'x-mimi':'like'});
  for(const data of [null,[],{},{active:1},{active:'false'}])await likes(key,data,400);
  assert.deepEqual(await likes(key),{initial:15,count:15,liked:false});
});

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
  const nomination={animal:'  狗狗 ',breed:'喜乐蒂'};
  const {id,wishes}=await request(a,nomination);
  assert.ok(wishes.some(row=>row.id===id&&row.pending));
  assert.ok(!(await request(b)).wishes.some(row=>row.id===id));
  await request(b,{id,active:true},404);
  const duplicate=await request(a,{animal:'狗',breed:'喜乐蒂'});
  assert.equal(duplicate.id,id);
  assert.equal(duplicate.changed,false);
  db.prepare("UPDATE wishes SET state='public' WHERE id=?").run(id);
  assert.ok((await request(b)).wishes.some(row=>row.id===id&&!row.pending&&!row.voted));
  assert.equal((await request(b,nomination)).wishes[0].votes,2);
  const extra=await request(a,{animal:'斑马'});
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
  for(const animal of ['袋鼠','考拉','水牛','斑马','河马'])await request(key,{animal});
  assert.equal((await request(key,{animal:'考拉'})).changed,false);
  await request(key,{animal:'獾'},429);
  assert.equal((await request(key,vote)).changed,true);
});

test('all presets have a portrait, a category and zero initial votes',async t=>{
  const {request,visit}=await site(t);
  const {wishes}=await request(await visit());
  assert.equal(wishes.length,64);
  assert.deepEqual(wishes.slice(0,6).map(nameOf),['萨摩耶','布偶猫','垂耳兔','柴犬','水豚','小熊猫']);
  assert.deepEqual(categories.map(c=>wishes.filter(w=>matches(w,c,'')).length),[16,16,8,8,8,8]);
  for(const w of wishes){
    assert.ok(!w.pending&&!w.voted&&!w.votes);
    assert.ok(portrait(w).line,nameOf(w));
    assert.ok(matches(w,groupOf(w),nameOf(w)));
    assert.equal(existingWish(wishes,w.animal,w.breed)?.id,w.id);
    for(const alias of w.aliases.split(' '))assert.equal(existingWish(wishes,alias,'')?.id,w.id,alias);
  }
  assert.equal(wishes.filter(w=>matches(w,'全部','猫')).length,16);
  assert.deepEqual(wishes.filter(w=>matches(w,'全部',' 二哈 '.trim())).map(nameOf),['哈士奇']);
  assert.deepEqual(wishes.filter(w=>matches(w,'全部','ＭＡＩＮＥ COON')).map(nameOf),['缅因猫']);
  assert.deepEqual(initialFields('曼基康猫','全部'),{animal:'猫',breed:'曼基康猫'});
  assert.deepEqual(initialFields('狗狗 喜乐蒂','全部'),{animal:'狗',breed:'喜乐蒂'});
  assert.deepEqual(initialFields('刺豚','全部'),{animal:'刺豚',breed:''});
});

test('submitting a common nickname votes for the existing candidate',async t=>{
  const {request,visit}=await site(t);
  const key=await visit();
  const {wishes,id}=await request(key,{animal:'边牧'});
  const existing=existingWish(wishes,'狗狗','边境牧羊犬');
  assert.equal(existing.id,id);
  assert.equal(existing.pending,false);
  assert.equal(existing.votes,1);
  assert.equal((await request(key,{animal:'狗狗',breed:'边牧'})).changed,false);
  assert.equal((await request(key,{animal:'狗',breed:'Border Collie'})).id,id);
  assert.equal((await request(key,{animal:'猫',breed:'边牧'})).wishes.find(w=>w.pending).animal,'猫');
});

test('upgrading a six-candidate board preserves votes, hidden entries and pending reviews',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mimi-')),path=join(dir,'upgrade.sqlite');
  const first=await site(t,path);
  const key=await first.visit();
  first.db.exec("DELETE FROM wishes WHERE id>6; UPDATE wishes SET state='hidden' WHERE id=3");
  await first.request(key,{id:1,active:true});
  const old=await first.request(key,{animal:'狗',breed:'哈士奇'});
  await first.close();
  const second=await site(t,path);
  const {wishes}=await second.request(key);
  assert.equal(wishes.find(w=>w.id===1).votes,1);
  assert.ok(!wishes.some(w=>w.id===3));
  const pending=wishes.find(w=>w.id===old.id);
  assert.equal(pending.pending,true);
  assert.equal(matches(pending,'全部',''),false);
  assert.equal(matches(pending,'我的',''),true);
  assert.ok(!(await second.request(await second.visit())).wishes.some(w=>w.id===pending.id));
  await second.close();
  rmSync(dir,{recursive:true});
});
