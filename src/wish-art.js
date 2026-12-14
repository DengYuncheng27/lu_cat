import {nameOf} from './wish-catalog.js';

// One small portrait per candidate. The short line is a detail to look forward to.
const portraits=new Map(Object.entries({
  萨摩耶:['fluff','fffdf1','笑起来像朵云','smile'],
  布偶猫:['cat','ae9080','蓝眼睛，白手套','blaze'],
  垂耳兔:['lop','fff4e1','耳朵垂到脸颊'],
  柴犬:['dog','ed9e51','一对小三角耳','brows'],
  水豚:['capy','cb9262','头顶一颗小橘子'],
  小熊猫:['panda','dc7748','毛茸茸的环纹尾巴'],
  玄凤鹦鹉:['parrot','ffe483','头上一撮呆毛','crest'],
  海獭:['otter','a67957','睡觉也要牵着手'],
  奶牛猫:['cat','514c4d','黑白花的小捣蛋','blaze'],
  柯基:['dog','f0a952','小短腿，大耳朵','blaze'],
  缅因猫:['cat','a78a75','有一圈大围脖','tabby'],
  金丝熊:['mouse','eab367','藏满零食的腮帮子'],
  金毛:['floppy','f4c575','摇个不停的大尾巴','smile'],
  赤狐:['fox','ed8848','尖尖嘴，白尾巴尖'],
  银喉长尾山雀:['bird','fffdf5','会飞的小汤圆'],
  海豹:['seal','dfdedb','圆滚滚的小肚皮'],
  狸花猫:['cat','b0987d','额头有个 M','tabby'],
  哈士奇:['dog','8793a1','一脸机灵的二哈','blaze'],
  龙猫:['mouse','9fa9b5','摸摸圆耳朵'],
  英国短毛猫:['cat','9ca6b8','圆脸的英短'],
  边境牧羊犬:['floppy','514c4d','能接住飞盘的边牧','blaze'],
  大熊猫:['panda','fffdf6','抱着竹子慢慢啃'],
  虎皮鹦鹉:['parrot','a9da8a','黄绿相间的小翅膀','green'],
  水獭:['otter','c08e65','游泳时翘起小鼻子'],
  三花猫:['cat','fffbef','三种颜色的小花脸','patch'],
  博美:['fluff','eeb577','蓬松的小毛球','smile'],
  侏儒兔:['bunny','fff9f7','圆脸配短耳朵'],
  拉布拉多:['floppy','f4dda8','叼着球跑过来','smile'],
  暹罗猫:['cat','edd4b1','挖煤回来啦','mask'],
  羊驼:['alpaca','f5dcaf','卷卷的刘海'],
  企鹅:['penguin','595765','走路摇摇摆摆'],
  白鲸:['dolphin','fffdf7','圆圆的脑门'],
  比熊:['fluff','fffdf8','一团小棉花'],
  美国短毛猫:['cat','b8bbc2','银色小虎斑','tabby'],
  豚鼠:['mouse','fddeb0','咕咕叫的荷兰猪','patch'],
  金渐层:['cat','efb771','像裹了一层蜂蜜','tabby'],
  中华田园犬:['dog','d9a161','村口的大黄','smile'],
  浣熊:['panda','9d9693','黑眼罩，小巧手'],
  猫头鹰:['owl','bc9377','夜里的圆眼睛'],
  海龟:['turtle','9ecd9e','慢悠悠划动前鳍'],
  挪威森林猫:['cat','b39882','蓬松的大尾巴','blaze'],
  贵宾犬:['fluff','bf8667','泰迪的小卷毛'],
  三线仓鼠:['mouse','aaa19c','背上三道小条纹','tabby'],
  黑猫:['cat','625a63','夜里亮亮的眼睛','dark'],
  阿拉斯加:['dog','888183','大个子雪橇犬','brows'],
  雪豹:['cat','c6c8cc','悄悄咬住尾巴','spots'],
  柯尔鸭:['duck','ffe78c','小小的扁嘴巴'],
  海豚:['dolphin','8abdda','跃出水面打个招呼'],
  西高地白梗:['dog','fffef3','一对小尖耳朵'],
  波斯猫:['cat','fffdf6','圆眼睛，蓬蓬毛'],
  刺猬:['hedgehog','a67759','把自己卷成一颗球'],
  银渐层:['cat','dcdfe1','毛尖像落了一层雪','tabby'],
  腊肠犬:['floppy','b8754f','长身子，短短腿','brows'],
  兔狲:['cat','b9afa4','一脸严肃的毛球','tabby'],
  牡丹鹦鹉:['parrot','ffa67a','喜欢贴贴的爱情鸟'],
  六角恐龙:['axolotl','ffcfce','粉色的小腮像花瓣'],
  白猫:['cat','fffef7','粉耳朵，粉鼻头'],
  德国牧羊犬:['dog','c38e5a','威风凛凛的大耳朵','mask'],
  蜜袋鼯:['mouse','a5a7a9','张开小斗篷滑翔','blaze'],
  玳瑁猫:['cat','685352','黑糖色的小花脸','patch'],
  伯恩山犬:['floppy','554847','胸前一条白围巾','blaze'],
  梅花鹿:['deer','da9d66','背上落了白色小花'],
  文鸟:['bird','9ea5b3','一张红红的小嘴','red'],
  狮子猫:['cat','faf2d8','颈边有圈小鬃毛']
}));
const kinds=new Map(Object.entries({
  猫:'cat',狗:'dog',兔子:'bunny',仓鼠:'mouse',鹦鹉:'parrot',狐狸:'fox',鸭子:'duck',鸟:'bird'
}));
const cream='#fff9ec',ink='#53392f',rose='#f5aaa2';
const path=(d,c='none',stroke='none')=>`<path d="${d}" fill="${c}" stroke="${stroke}"/>`;
const oval=(x,y,w,h,c,stroke='none')=>`<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${c}" stroke="${stroke}"/>`;
const pair=shape=>shape+'<g transform="translate(64 0) scale(-1 1)">'+shape+'</g>';
const line=d=>path(d,'none',ink);
const eye=(x,y,r=2.65,c='#402c28')=>oval(x,y,r,r*1.16,c)+oval(x-.64,y-1,.8,.87,'white');
const blush=pair(oval(17.5,40.5,3.8,2,'#ee8f887d'));
const ears={
  cat:'M12 31Q9 8 13 8Q16 7 27 19',
  dog:'M11 30Q8 6 14 6Q19 6 27 19',
  fox:'M10 31Q5 4 10 5Q15 5 26 20',
  floppy:'M24 18C7 10 0 35 7 43Q12 48 17 36',
  lop:'M28 21C14 10 4 20 4 41Q7 54 16 43L22 30',
  bunny:'M19 26C6 -1 22 -7 28 20',
  alpaca:'M19 26C7 6 14 1 23 13L26 22',
  deer:'M20 30C3 26 1 10 15 17L23 23'
};
function mammal(kind,coat,pattern){
  const patternInk='#59433c',panda=kind==='panda',mouse=kind==='mouse';
  const rabbit=kind==='bunny'||kind==='lop';
  let back='',mark='',top='',face='M10 38C10 25 18 15 32 15S54 25 54 38C54 59 10 59 10 38Z';
  if(ears[kind]){
    let ear=path(ears[kind],kind==='floppy'?patternInk:coat,ink);
    if(['cat','dog','fox'].includes(kind))ear+=path('M14 25L14 12L23 20Z',rose);
    if(kind==='bunny')ear+=oval(20,14,3,8,rose);
    if(kind==='deer')ear+=line('M23 20Q17 12 20 6M19 12L14 9');
    back=pair(ear);
  }else if(kind==='axolotl'){
    back=pair(path('M16 23Q2 10 6 24L12 30Q-2 23 4 35L12 37Q3 39 7 45L18 42','#fd959c',ink));
  }else if(kind!=='seal'){
    const radius=mouse||panda?9:6;
    back=pair(oval(16,21,radius,radius,panda&&coat==='#fffdf6'?'#544b48':coat,ink)+oval(16,21,radius*.64,radius*.64,mouse?rose:'#94664c'));
  }
  if(kind==='fluff'||kind==='alpaca'){
    const puff='M14 30Q7 20 17 19Q17 9 26 12Q32 4 38 12Q49 9 48 19Q58 21 51 30';
    top=path(puff,coat,ink)+line('M24 22Q28 26 31 21M36 18Q40 22 43 18');
  }
  if(kind==='hedgehog'){
    face='M10 40L4 34L10 30L6 23L14 23L13 14L21 17L24 9L31 13L38 8L42 16L52 14L50 22L58 24L54 31L60 36L54 40C54 59 10 59 10 40Z';
  }
  if(panda||kind==='fox'||mouse||kind==='dog'||kind==='hedgehog'){
    mark=path('M11 38Q18 42 24 34Q32 27 40 34Q46 42 53 38C53 57 11 57 11 38Z',cream);
  }
  if(kind==='capy')top=oval(32,14,8,7,'#f9a237',ink)+path('M31 8Q30 1 41 5Q38 10 31 8','#8fb76c',ink);
  if(pattern==='blaze'||pattern==='brows'||kind==='fox'){
    mark+=pattern==='blaze'?path('M32 16Q34 28 45 39Q36 50 19 39Q28 33 32 16',cream):pair(oval(21,27,4,2.4,cream));
    mark+=oval(32,42,14,9,cream);
  }
  if(pattern==='tabby')mark+=path('M22 18L26 24L27 17M29 16L32 26L35 16M37 17L38 24L42 18M11 35L17 37L11 39M53 35L47 37L53 39','#534239a6');
  if(pattern==='patch')mark+=path('M12 30Q16 17 30 16Q27 31 12 30',patternInk)+path('M34 16Q48 17 52 29Q40 30 34 16','#ee9c50');
  if(pattern==='mask')mark+=oval(32,35,16,13,'#785341');
  if(pattern==='spots'||kind==='deer')mark+=pair(oval(23,24,2,2,kind==='deer'?cream:patternInk)+oval(28,21,1.6,1.6,kind==='deer'?cream:patternInk));
  if(panda){
    mark+=pair(oval(21,34,7.3,7.4,coat==='#dc7748'?cream:'#665552')+oval(22,23,5,2.4,cream));
    mark+=oval(32,42,9,7,cream);
  }
  const isCat=kind==='cat',roundNose=kind==='capy';
  if(kind==='otter'||kind==='seal'||roundNose)mark+=oval(32,41,12,9,roundNose?'#a47450':cream);
  if(isCat||kind==='otter'||kind==='seal'||mouse)top+=pair(line('M15 39L6 37M15 42L7 44'));
  const squint=roundNose||pattern==='smile';
  const eyes=pair(squint?line('M18 35Q21 30 24 35'):eye(21,34,mouse?3.15:2.75,pattern==='dark'||pattern==='mask'?'#edb555':'#382622'));
  let smile=path('M29 38Q32 36 35 38Q32 43 29 38',isCat||rabbit?rose:ink,ink)+line('M32 40Q29 45 26 42M32 40Q35 45 38 42');
  if(pattern==='smile')smile=path('M27 42Q32 46 37 42Q32 54 27 42',rose,ink)+oval(32,38,3.5,2.4,ink);
  if(roundNose)smile=pair(line('M28 39L29 40'))+line('M30 44H34');
  if(kind==='axolotl')smile=line('M28 39Q32 44 36 39');
  return back+path(face,coat,ink)+mark+blush+eyes+smile+top;
}

function bird(kind,coat,pattern){
  let features='';
  if(kind==='penguin')features=path('M13 42Q13 14 32 27Q51 14 51 42C48 57 16 57 13 42',cream);
  if(kind==='owl')features=pair(oval(22,32,9,10,cream)+line('M14 19L11 11L25 16'));
  if(kind==='parrot'&&pattern==='crest')features=path('M26 16Q26 9 21 6Q28 5 33 11Q36 5 40 6L37 16',coat,ink);
  if(pattern==='green')features=oval(32,32,17,16,'#ffea86')+pair(line('M15 24L19 25M13 28L17 29'));
  const bill=kind==='duck'?'M22 37Q32 31 42 37Q42 45 32 43Q22 45 22 37Z':'M27 36Q32 31 37 36L32 42Z';
  return path('M11 37Q11 14 32 14Q53 14 53 37C53 61 11 61 11 37Z',coat,ink)+features+
    pair(eye(22,32,kind==='owl'?5:2.55)+oval(17,39,4,kind==='parrot'?4:2,kind==='parrot'?'#f49165':rose))+
    path(bill,pattern==='red'?'#fa8077':'#ffaf49',ink);
}

function swimmer(kind,coat){
  const fins=kind==='turtle'?pair(oval(12,42,8,5,coat,ink)):
    path('M16 26Q16 10 7 11Q22 3 28 19',coat,ink)+pair(oval(11,42,7,4,coat,ink));
  return fins+oval(32,34,21,19,coat,ink)+oval(32,43,15,8,cream)+blush+
    pair(eye(21,34))+line('M25 40Q32 47 39 40');
}

// All SVG data below comes from the fixed palette and paths above. User text
// only selects a portrait and is always rendered separately with textContent.
export function portrait(wish){
  const [kind,color,line,pattern]=portraits.get(nameOf(wish))??[kinds.get(wish.animal),'eed1a1'];
  const coat='#'+color;
  const feathers=['penguin','parrot','duck','bird','owl'].includes(kind);
  let drawing,bg;
  if(feathers){drawing=bird(kind,coat,pattern);bg='#e0f0dc'}
  else if(['turtle','dolphin'].includes(kind)){drawing=swimmer(kind,coat);bg='#d9eff2'}
  else if(kind){
    drawing=mammal(kind,coat,pattern);
    bg=['seal','otter','capy','axolotl'].includes(kind)?'#dcefeb':
      ['cat','bunny','lop','mouse'].includes(kind)?'#f8e6df':'#f9edcc';
  }else{
    drawing='<use href="#paw" x="14" y="14" width="36" height="36" color="#bd7742"/>';bg='#f8e8d6';
  }
  const svg=`<svg class="portrait" aria-hidden="true" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${bg}" stroke="none"/>${drawing}</svg>`;
  return {svg,line};
}
