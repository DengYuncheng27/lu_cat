// Newly reviewed breeds inherit their animal's group automatically.
const groups=[
  ['猫咪','猫','猫 猫猫 喵 喵星人 cat'],
  ['狗狗','狗','狗 狗子 汪 汪星人 dog'],
  ['小宠','兔子 仓鼠 龙猫 豚鼠 刺猬 蜜袋鼯 松鼠 花栗鼠 雪貂','小动物 萌宠'],
  ['鸟类','鹦鹉 长尾山雀 文鸟 鸭子 企鹅 猫头鹰 鸟 麻雀 鸽子 乌鸦 鸡 天鹅','小鸟 鸟儿 飞鸟 bird'],
  ['山野','小熊猫 大熊猫 兔狲 狐狸 浣熊 羊驼 雪豹 梅花鹿 老虎 狮子 豹子 熊 狼 马 鹿','野生动物 森林'],
  ['水边','水豚 水獭 海獭 海豹 海豚 白鲸 蝾螈 海龟 海狮 鱼 海象 鲸鱼 鲨鱼 水母 乌龟','水生 海洋 水族']
];
export const categories=groups.map(([name])=>name);
const byAnimal=new Map(),groupQueries=new Map();
for(const [name,animals,aliases] of groups){
  for(const animal of animals.split(' '))byAnimal.set(animal,name);
  for(const alias of [name,...aliases.split(' ')])groupQueries.set(alias,name);
}
const compact=value=>value.normalize('NFKC').toLowerCase().replace(/[ ·-]/g,'');
export const groupOf=wish=>byAnimal.get(wish.animal)??'其他';
export const nameOf=wish=>wish.breed||wish.animal;

export function matches(wish,category,query){
  if(category==='我的'&&!wish.voted)return false;
  if(wish.pending&&(!wish.voted||category!=='我的'&&!query))return false;
  if(category!=='我的'&&category!=='全部'&&groupOf(wish)!==category)return false;
  const q=compact(query);
  if(!q)return true;
  if(groupQueries.has(q))return groupOf(wish)===groupQueries.get(q);
  const {animal,breed,aliases=''}=wish;
  return [animal+breed,breed+animal,groupOf(wish)+breed,...aliases.split(' ')].some(term=>compact(term).includes(q));
}

export function existingWish(wishes,animal,breed){
  const q=compact(breed||animal);
  if(!q)return;
  const kind=groupQueries.get(compact(animal));
  const canonical=kind==='猫咪'?'猫':kind==='狗狗'?'狗':compact(animal);
  return wishes.find(wish=>(!breed||compact(wish.animal)===canonical)&&
    [nameOf(wish),...(wish.aliases??'').split(' ')].some(term=>compact(term)===q));
}

export function initialFields(query,category){
  const name=query.normalize('NFKC').trim();
  const kind=category==='猫咪'?'猫':category==='狗狗'?'狗':'';
  if(!name)return {animal:kind,breed:''};
  const pair=name.match(/^(猫咪?|狗狗?|仓鼠|兔子|鹦鹉)\s+(.+)$/u);
  if(pair)return {animal:pair[1].replace(/^猫咪$/,'猫').replace(/^狗狗$/,'狗'),breed:pair[2]};
  const suffix=name.match(/^.+(猫|犬|兔|鹦鹉)$/u)?.[1];
  const animal=kind||({猫:'猫',犬:'狗',兔:'兔子',鹦鹉:'鹦鹉'})[suffix];
  return animal&&name!==animal?{animal,breed:name}:{animal:name,breed:''};
}
