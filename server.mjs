import {createServer} from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {createReadStream, mkdirSync,statSync} from 'node:fs';
import {basename,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

const production=process.env.NODE_ENV==='production';
const cookie=production?'__Host-mimi':'mimi-local';
const initialHearts=15;
// The first six pairs keep their original names and IDs. Never reset votes or review state.
const candidates=[
  ['狗','萨摩耶','萨摩 微笑天使 samoyed'],['猫','布偶猫','布偶 仙女猫 ragdoll'],
  ['兔子','垂耳兔','荷兰垂耳兔'],['狗','柴犬','柴柴 阿柴 shiba'],
  ['水豚','','卡皮巴拉 capybara'],['小熊猫','','红熊猫 redpanda'],
  ['鹦鹉','玄凤鹦鹉','玄凤 鸡尾鹦鹉'],['海獭','','seaotter'],

  ['猫','奶牛猫','黑白猫 芝麻'],['狗','柯基','柯基犬 威尔士柯基犬 corgi'],
  ['猫','缅因猫','缅因 缅因库恩猫 mainecoon'],['仓鼠','金丝熊','黄金仓鼠 金色仓鼠'],
  ['狗','金毛','金毛犬 金毛寻回犬 goldenretriever'],['狐狸','赤狐','红狐狸 火狐 fox'],
  ['长尾山雀','银喉长尾山雀','肥啾 雪团子'],['海豹','','seal'],

  ['猫','狸花猫','狸花'],['狗','哈士奇','二哈 西伯利亚雪橇犬 husky'],
  ['龙猫','','毛丝鼠 栗鼠'],['猫','英国短毛猫','英短 英短蓝猫'],
  ['狗','边境牧羊犬','边牧 bordercollie'],['大熊猫','','熊猫 国宝 panda'],
  ['鹦鹉','虎皮鹦鹉','虎皮 虎皮鹦哥'],['水獭','','otter'],

  ['猫','三花猫','三花 花猫'],['狗','博美','博美犬 pomeranian'],
  ['兔子','侏儒兔','荷兰侏儒兔'],['狗','拉布拉多','拉拉 拉布拉多犬 labrador'],
  ['猫','暹罗猫','暹罗 挖煤猫 siamese'],['羊驼','','alpaca'],
  ['企鹅','','小企鹅 penguin'],['白鲸','','beluga'],

  ['狗','比熊','比熊犬'],['猫','美国短毛猫','美短 美短虎斑 虎斑猫'],
  ['豚鼠','','天竺鼠 荷兰猪'],['猫','金渐层','英短金渐层'],
  ['狗','中华田园犬','田园犬 土狗 小土狗'],['浣熊','','小浣熊 干脆面'],
  ['猫头鹰','','鸮 owl'],['海龟','','小海龟 turtle'],

  ['猫','挪威森林猫','挪森 森林猫'],['狗','贵宾犬','泰迪 泰迪犬 贵宾 poodle'],
  ['仓鼠','三线仓鼠','三线 加卡利亚仓鼠'],['猫','黑猫','玄猫 小黑猫'],
  ['狗','阿拉斯加','阿拉 阿拉斯加雪橇犬'],['雪豹','','snowleopard'],
  ['鸭子','柯尔鸭','科尔鸭'],['海豚','','dolphin'],

  ['狗','西高地白梗','西高地 西高地犬'],['猫','波斯猫','波斯 persian'],
  ['刺猬','','小刺猬 hedgehog'],['猫','银渐层','英短银渐层'],
  ['狗','腊肠犬','腊肠 dachshund'],['兔狲','','帕拉斯猫'],
  ['鹦鹉','牡丹鹦鹉','牡丹 爱情鸟 情侣鹦鹉'],['蝾螈','六角恐龙','美西螈 墨西哥钝口螈 axolotl'],

  ['猫','白猫','小白猫 大白猫'],['狗','德国牧羊犬','德牧 黑背 德国黑背'],
  ['蜜袋鼯','','小蜜 sugar-glider'],['猫','玳瑁猫','玳瑁'],
  ['狗','伯恩山犬','伯恩山'],['梅花鹿','','小鹿 鹿'],
  ['文鸟','','白文鸟 灰文鸟'],['猫','狮子猫','山东狮子猫 临清狮子猫']
];
const animalNames=new Map([
  ['猫咪','猫'],['猫猫','猫'],['喵星人','猫'],['狗狗','狗'],['狗子','狗'],['狗儿','狗'],
  ['汪星人','狗'],['兔','兔子'],['兔兔','兔子'],['小兔子','兔子'],['小仓鼠','仓鼠']
]);
const profileKey=(animal,breed)=>animal+'/'+breed;
const aliases=new Map(candidates.map(([a,b,names])=>[profileKey(a,b),names]));
const candidateNames=new Map();
for(const [animal,breed,names] of candidates){
  for(const name of [breed||animal,...names.split(' ')]){
    candidateNames.set(name.toLowerCase(),{animal,breed});
  }
}
function nomination(data){
  const raw=label(data.animal,12,true),animal=animalNames.get(raw)??raw;
  const breed=label(data.breed??'',20,false);
  const match=candidateNames.get((breed||animal).replaceAll(' ','').toLowerCase());
  if(match&&(!breed||match.animal===animal))return match;
  return {animal,breed};
}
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
    'CREATE INDEX IF NOT EXISTS mine ON votes(voter);'+
    'CREATE TABLE IF NOT EXISTS project_likes (voter TEXT PRIMARY KEY) WITHOUT ROWID;'
  );
  const seed=db.prepare("INSERT OR IGNORE INTO wishes(animal,breed,state) VALUES (?,?,'public')");
  db.exec('BEGIN IMMEDIATE');
  try{
    for(const [animal,breed] of candidates)seed.run(animal,breed);
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
  return db;
}

const rank=where=>"SELECT w.id,w.animal,w.breed,w.state,count(v.voter) AS votes FROM wishes w "+
  'LEFT JOIN votes v ON v.wish=w.id '+where+' GROUP BY w.id ORDER BY votes DESC,w.id';
function board(db,voter){
  const mine=new Set(db.prepare('SELECT wish FROM votes WHERE voter=?').all(voter).map(row=>row.wish));
  return db.prepare(rank("WHERE w.state='public' OR (w.state='pending' AND w.id IN (SELECT wish FROM votes WHERE voter=?))")).all(voter)
    .map(({id,animal,breed,state,votes})=>({
      id,animal,breed,aliases:aliases.get(profileKey(animal,breed))??'',
      pending:state==='pending',voted:mine.has(id),votes
    }));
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
    const {animal,breed}=nomination(data);
    wish=db.prepare('SELECT id,state FROM wishes WHERE animal=? AND breed=?').get(animal,breed);
    if(!wish||wish.state==='pending'){
      const {n}=db.prepare("SELECT count(*) AS n FROM votes v JOIN wishes w ON v.wish=w.id WHERE v.voter=? AND w.state='pending'").get(voter);
      if(n>=5&&(!wish||!db.prepare('SELECT 1 FROM votes WHERE wish=? AND voter=?').get(wish.id,voter)))
        fail(429,'还有 5 个愿望在等确认，先给喜欢的动物投票吧。');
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

function projectLikes(db,voter){
  const {count,liked}=db.prepare('SELECT (SELECT count(*) FROM project_likes) AS count, '+
    'EXISTS(SELECT 1 FROM project_likes WHERE voter=?) AS liked').get(voter);
  return {count:initialHearts+count,initial:initialHearts,liked:!!liked};
}
function setProjectLike(db,voter,data){
  if(typeof data?.active!=='boolean')fail(400,'请选择喜欢或取消喜欢。');
  db.prepare(data.active?'INSERT OR IGNORE INTO project_likes(voter) VALUES (?)':
    'DELETE FROM project_likes WHERE voter=?').run(voter);
}

async function readJson(req,action){
  if(req.headers['content-type']?.split(';')[0]!=='application/json'||req.headers['x-mimi']!==action)
    fail(403,'请在本站提交。');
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
    const [url,query]=req.url.split('?');
    if(url==='/api/health')return res.end(basename(process.cwd()));
    res.setHeader('Content-Type','application/json; charset=utf-8');
    try{
      if(url!=='/api/wishes'){
        if(!production&&req.method==='GET')return serveLocal(url,res);
        fail(404,'找不到页面。');
      }
      // The production proxy exposes only this endpoint. Keep project likes
      // separate from the wish board, including its private nominations.
      const likes=new URLSearchParams(query).get('scope')==='likes';
      const write=req.method==='POST';
      if(!write&&req.method!=='GET')fail(405,'不支持此操作。');
      if(req.headers['sec-fetch-site']==='cross-site'||(write&&production&&req.headers.origin!=='https://mimi.su7.space'))
        fail(403,'请在本站提交。');
      let token=req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1);
      if(!token||!/^[a-f0-9]{48}$/.test(token)){
        if(write)fail(403,'请允许本站使用 Cookie，再刷新页面。');
        token=randomBytes(24).toString('hex');
        res.setHeader('Set-Cookie',cookie+'='+token+'; Max-Age=31536000; Path=/; HttpOnly; SameSite=Strict'+(production?'; Secure':''));
      }
      const voter=createHash('sha256').update(likes?'project:'+token:token).digest('hex');
      let result;
      if(write){
        const data=await readJson(req,likes?'like':'wish');
        db.exec('BEGIN IMMEDIATE');
        try{
          if(likes)setProjectLike(db,voter,data);
          else result=change(db,voter,data);
          db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error}
      }
      res.end(JSON.stringify(likes?projectLikes(db,voter):{wishes:board(db,voter),...result}));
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
