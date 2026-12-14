import {createServer} from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {createReadStream, mkdirSync,statSync} from 'node:fs';
import {basename,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

const production=process.env.NODE_ENV==='production';
const cookie=production?'__Host-mimi':'mimi-local';
const candidates=[
  ['狗','萨摩耶'],['猫','布偶猫'],['兔子','垂耳兔'],
  ['狗','柴犬'],['水豚',''],['小熊猫','']
];
function fail(status,message){throw Object.assign(new Error(message),{status})}

export function openWishes(path){
  const db=new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON;');
  db.exec(
    'CREATE TABLE IF NOT EXISTS wishes ('+
    'id INTEGER PRIMARY KEY, animal TEXT NOT NULL COLLATE NOCASE, breed TEXT NOT NULL COLLATE NOCASE,'+
    "state TEXT NOT NULL DEFAULT 'pending', UNIQUE(animal,breed));"+
    'CREATE TABLE IF NOT EXISTS votes ('+
    'wish INTEGER REFERENCES wishes(id) ON DELETE CASCADE, voter TEXT NOT NULL,'+
    'PRIMARY KEY(wish,voter)) WITHOUT ROWID;'+
    'CREATE INDEX IF NOT EXISTS mine ON votes(voter);'
  );
  const seed=db.prepare("INSERT OR IGNORE INTO wishes(animal,breed,state) VALUES (?,?,'public')");
  for(const row of candidates)seed.run(...row);
  return db;
}

const rank=where=>"SELECT w.id,w.animal,w.breed,w.state,count(v.voter) AS votes FROM wishes w "+
  'LEFT JOIN votes v ON v.wish=w.id '+where+' GROUP BY w.id ORDER BY votes DESC,w.id';
function board(db,voter){
  const mine=new Set(db.prepare('SELECT wish FROM votes WHERE voter=?').all(voter).map(row=>row.wish));
  return db.prepare(rank("WHERE w.state='public' OR (w.state='pending' AND w.id IN (SELECT wish FROM votes WHERE voter=?))")).all(voter)
    .map(({id,animal,breed,state,votes})=>({id,animal,breed,pending:state==='pending',voted:mine.has(id),votes}));
}

function label(value,max,required){
  if(typeof value!=='string')fail(400,'请填写动物和品种。');
  const name=value.normalize('NFKC').trim().replace(/ +/g,' ');
  if(!name&&!required)return '';
  if(name.length>max||!/^[\p{Script=Han}a-zA-Z]+(?:[ ·-][\p{Script=Han}a-zA-Z]+)*$/u.test(name))
    fail(400,'只填写动物或品种名称，请勿填写数字、链接或联系方式。');
  return name;
}
function change(db,voter,data){
  if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'请检查提交的内容。');
  let wish;
  if('id' in data){
    if(!Number.isSafeInteger(data.id)||typeof data.active!=='boolean')fail(400,'请选择一个愿望。');
    wish=db.prepare("SELECT id,state FROM wishes WHERE id=? AND (state='public' OR (state='pending' AND EXISTS (SELECT 1 FROM votes WHERE wish=wishes.id AND voter=?)))").get(data.id,voter);
  }else{
    const animal=label(data.animal,12,true).replace(/^猫咪$/,'猫').replace(/^狗狗$/,'狗');
    const breed=label(data.breed??'',20,false);
    wish=db.prepare('SELECT id,state FROM wishes WHERE animal=? AND breed=?').get(animal,breed);
    if(!wish||wish.state==='pending'){
      const {n}=db.prepare("SELECT count(*) AS n FROM votes v JOIN wishes w ON v.wish=w.id WHERE v.voter=? AND w.state='pending'").get(voter);
      if(n>=5)fail(429,'还有 5 个愿望在等确认，先给喜欢的动物投票吧。');
      if(!wish){
        const {lastInsertRowid:id}=db.prepare('INSERT INTO wishes(animal,breed) VALUES (?,?)').run(animal,breed);
        wish={id,state:'pending'};
      }
    }
  }
  if(!wish||wish.state==='hidden')fail(404,'这个愿望暂时不可用。');
  const active=!('id' in data)||data.active;
  const sql=active?'INSERT OR IGNORE INTO votes(wish,voter) VALUES (?,?)':'DELETE FROM votes WHERE wish=? AND voter=?';
  const {changes}=db.prepare(sql).run(wish.id,voter);
  if(!active&&wish.state==='pending')
    db.prepare('DELETE FROM wishes WHERE id=? AND NOT EXISTS (SELECT 1 FROM votes WHERE wish=?)').run(wish.id,wish.id);
  return {id:wish.id,changed:!!changes};
}

async function readJson(req){
  if(req.headers['content-type']?.split(';')[0]!=='application/json'||req.headers['x-mimi']!=='wish')
    fail(403,'请从许愿池提交。');
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>2048)fail(413,'提交的内容太长了。');
    chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail(400,'提交内容无法识别。')}
}
const types={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',webp:'image/webp',glb:'model/gltf-binary',hdr:'application/octet-stream',jpg:'image/jpeg'};
function serveLocal(url,res){
  const file=url==='/'?'/index.html':url;
  if(!/^\/(?:index\.html|app\.js|style\.css|media\/[\w-]+\.(?:webp|jpg|hdr|glb))$/.test(file))
    fail(404,'找不到文件。');
  const path=join('dist',file);
  const stat=statSync(path,{throwIfNoEntry:false});
  if(!stat?.isFile())fail(404,'请先执行 npm run build。');
  res.writeHead(200,{'Content-Type':types[file.split('.').pop()],'Content-Length':stat.size});
  createReadStream(path).on('error',()=>res.destroy()).pipe(res);
}

export function createApp(db){
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const url=req.url.split('?')[0];
    if(url==='/api/health')return res.end(basename(process.cwd()));
    res.setHeader('Content-Type','application/json; charset=utf-8');
    try{
      if(url!=='/api/wishes'){
        if(!production&&req.method==='GET')return serveLocal(url,res);
        fail(404,'找不到页面。');
      }
      const write=req.method==='POST';
      if(!write&&req.method!=='GET')fail(405,'不支持此操作。');
      if(req.headers['sec-fetch-site']==='cross-site'||(write&&production&&req.headers.origin!=='https://mimi.su7.space'))
        fail(403,'请在本站提交。');
      let token=req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1);
      if(!token||!/^[a-f0-9]{48}$/.test(token)){
        if(write)fail(403,'请允许本站使用 Cookie，再重新打开许愿池。');
        token=randomBytes(24).toString('hex');
        res.setHeader('Set-Cookie',cookie+'='+token+'; Max-Age=31536000; Path=/; HttpOnly; SameSite=Strict'+(production?'; Secure':''));
      }
      const voter=createHash('sha256').update(token).digest('hex');
      let result;
      if(write){
        const data=await readJson(req);
        db.exec('BEGIN IMMEDIATE');
        try{
          result=change(db,voter,data);
          db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error}
      }
      res.end(JSON.stringify({wishes:board(db,voter),...result}));
    }catch(error){
      res.statusCode=error.status??500;
      res.end(JSON.stringify({error:error.status?error.message:'许愿池暂时不可用，请稍后再试。'}));
    }
  });
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const dir=process.env.STATE_DIRECTORY||'output';
  mkdirSync(dir,{recursive:true});
  const db=openWishes(join(dir,'wishes.sqlite'));
  const [command,id]=process.argv.slice(2);
  if(!command){
    const port=Number(process.env.PORT||18782);
    createApp(db).listen(port,'127.0.0.1',()=>console.log('Listening on http://127.0.0.1:'+port));
  }else{
    if(['publish','hide'].includes(command)&&/^\d+$/.test(id)){
      const result=db.prepare('UPDATE wishes SET state=? WHERE id=?').run(command==='publish'?'public':'hidden',Number(id));
      if(!result.changes)throw new Error('Unknown wish');
    }else if(command!=='list')throw new Error('Expected list, publish ID or hide ID');
    console.table(db.prepare(rank('')).all());
    db.close();
  }
}
