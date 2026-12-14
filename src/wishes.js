import {categories,existingWish,groupOf,initialFields,matches,nameOf} from './wish-catalog.js';
import {portrait} from './wish-art.js';

const pageSize=8;
const hint='喜欢几只就投几只，再点一次就能撤回。';
const nominateHint='选一个常见动物，或直接写下它的名字。';
const title='下一只，想摸谁？';
const validName=/^[\p{Script=Han}a-zA-Z]+(?:[ ·-][\p{Script=Han}a-zA-Z]+)*$/u;

async function request(data){
  const options=data?{method:'POST',headers:{'Content-Type':'application/json','X-Mimi':'wish'},body:JSON.stringify(data)}:{};
  const res=await fetch('/api/wishes',{...options,cache:'no-store',signal:AbortSignal.timeout(10000)});
  const result=await res.json().catch(()=>null);
  if(!res.ok||!Array.isArray(result?.wishes)){
    const error=result?.error||(res.status===429?'操作得有点快，歇一会儿再试试。':'暂时连不上许愿池。');
    throw Object.assign(new Error(error),{status:res.status});
  }
  return result;
}

function card(wish,preview=false){
  const {svg,line}=portrait(wish);
  const row=document.createElement(preview?'div':'button');
  row.className='wish-row';
  row.innerHTML=svg+'<span class="wish-label"><strong></strong><small></small></span>';
  row.querySelector('strong').textContent=nameOf(wish);
  const detail=wish.pending?'待确认 · 尚未公开':line||(wish.breed?wish.animal:'大家的新愿望');
  row.querySelector('small').textContent=detail;
  if(preview)return row;
  row.type='button';
  row.dataset.id=wish.id;
  row.dataset.pending=String(wish.pending);
  const badge=document.createElement('span');
  badge.className='vote';
  badge.innerHTML='<span></span><svg aria-hidden="true"><use href="#heart"/></svg>';
  row.append(badge);
  return row;
}

export function setupWishes(dialog){
  const $=id=>dialog.querySelector('#'+id);
  const board=$('wish-board'),form=$('wish-form'),list=$('wish-list'),mine=$('wish-mine'),empty=$('wish-empty');
  const query=$('wish-query'),order=$('wish-order'),groups=$('wish-groups'),pages=$('wish-pages');
  const feedback=$('wish-message'),retry=$('retry-wishes'),undo=$('undo-wish');
  const submit=form.querySelector('.submit'),{animal,breed}=form.elements;
  let wishes=[],category='全部',page=0,rank=new Map(),match,seed,loading=false,relatedPage=0;
  const pending=new Map();
  let saving=false;

  function message(text,error=false){
    feedback.textContent=text;
    feedback.classList.toggle('error',error);
    retry.hidden=undo.hidden=true;
  }
  function failed(error){
    message(location.protocol==='file:'?'请在在线版打开许愿池。':error.status?error.message:'暂时连不上许愿池，请重新加载确认。',true);
    retry.hidden=error.status===400||error.status===429;
  }
  // Freeze each page's order while the user is voting. Refresh the ranking on
  // the next visit, search, group change, or deliberate change of sort.
  function sort(){
    const sorted=[...wishes];
    if(order.value==='recent')sorted.sort((a,b)=>b.id-a.id);
    else if(order.value==='shuffle'){
      for(let i=sorted.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [sorted[i],sorted[j]]=[sorted[j],sorted[i]];
      }
    }
    rank=new Map(sorted.map((wish,i)=>[wish.id,i]));
  }
  function showEmpty(){
    const search=query.value.trim();
    const myVotes=category==='我的';
    const heading=search?'还没有找到「'+search+'」':myVotes?'还没有点亮爱心':'这里还在等第一只';
    empty.querySelector('h3').textContent=heading;
    empty.querySelector('p').textContent=search?'换个名字试试，或者把它写进许愿池。':
      myVotes?'去挑几只喜欢的，投过的和自己许的都会出现在这里。':'写下想摸的动物，邀请大家一起投票。';
    const button=empty.querySelector('button');
    button.textContent=myVotes&&!search?'去挑一只':search?'用这个名字许愿':'自己许愿';
    button.onclick=()=>myVotes&&!search?select('全部'):compose();
  }
  function appendCards(container,items,highlight){
    // Keep the same buttons under the pointer while previous taps finish saving.
    const stable=container.childElementCount===items.length&&items.every((item,i)=>{
      const {id,pending}=container.children[i].dataset;
      return id===String(item.id)&&pending===String(item.pending);
    });
    if(!stable)container.replaceChildren(...items.map(wish=>card(wish)));
    for(const [i,wish] of items.entries()){
      const row=container.children[i];
      const action=wish.voted?(wish.pending?'撤回愿望':'撤回投票'):'投票';
      row.title=nameOf(wish)+' · '+action;
      row.setAttribute('aria-pressed',String(wish.voted));
      row.querySelector('.vote span').textContent=wish.pending?'撤回':wish.votes+' 票';
      if(wish.id===highlight&&wish.voted)row.classList.add('lit');
      if(!wish.voted)row.classList.remove('lit');
      if(pending.has(wish.id))row.setAttribute('aria-busy','true');
      else row.removeAttribute('aria-busy');
      row.onclick=()=>vote(wish);
    }
  }
  function suggest(current,filtered,highlight){
    const related=$('wish-related');
    related.hidden=true;
    if(!query.value.trim()||!filtered.length||filtered.length>2)return;
    const group=groupOf(filtered[0]);
    if(group==='其他'||!filtered.every(w=>groupOf(w)===group))return;
    const extra=current.filter(w=>!w.pending&&groupOf(w)===group&&!filtered.includes(w))
      .sort((a,b)=>rank.get(a.id)-rank.get(b.id));
    if(!extra.length)return;
    const start=(relatedPage*4)%extra.length;
    const items=extra.slice(start).concat(extra.slice(0,start)).slice(0,4);
    $('related-title').textContent='同类推荐 · '+group;
    $('wish-more').hidden=extra.length<=4;
    appendCards($('related-list'),items,highlight);
    related.hidden=false;
  }
  function render(highlight){
    const focused=document.activeElement?.dataset.id;
    const current=wishes.map(w=>{
      const voted=pending.get(w.id);
      if(voted==null||voted===w.voted)return w;
      return {...w,voted,votes:w.votes+(voted?1:-1)};
    });
    const filtered=current.filter(w=>matches(w,category,query.value.trim()))
      .sort((a,b)=>category==='我的'&&a.pending!==b.pending?Number(b.pending)-Number(a.pending):
        (rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
    const count=filtered.length,n=Math.ceil(count/pageSize);
    page=Math.max(0,Math.min(page,n-1));
    $('wish-count').textContent=current.filter(w=>w.voted).length;
    $('clear-wish').hidden=!query.value;
    mine.setAttribute('aria-pressed',String(category==='我的'));
    for(const b of groups.children){
      b.setAttribute('aria-pressed',String(b.textContent===category));
      b.hidden=b.textContent==='其他'&&!current.some(w=>!w.pending&&groupOf(w)==='其他');
    }
    appendCards(list,filtered.slice(page*pageSize,(page+1)*pageSize),highlight);
    suggest(current,filtered,highlight);
    list.hidden=!count;
    empty.hidden=!!count;
    if(!count)showEmpty();
    pages.hidden=n<2;
    pages.querySelector('span').textContent=(page+1)+' / '+n;
    $('wish-prev').disabled=page===0;
    $('wish-next').disabled=page>=n-1;
    $('wish-total').textContent=query.value.trim()?'找到 '+count+' 个候选':category==='我的'?'已选 '+count+' 个':'共 '+count+' 个候选';
    order.parentElement.hidden=count<2;
    if(focused&&dialog.open){
      (board.querySelector('[data-id="'+focused+'"]')??(category==='我的'?mine:query)).focus({preventScroll:true});
    }
  }
  function select(next,reset=true){
    category=next;page=0;relatedPage=0;
    $('wish-results').scrollTop=0;
    if(next==='全部')groups.scrollLeft=0;
    if(reset)query.value='';
    if(!loading&&!saving)message(next==='我的'?'这里记录了当前浏览器投过的愿望，点一下就能撤回。':hint);
    sort();render();
  }
  for(const name of ['全部',...categories,'其他']){
    const button=document.createElement('button');
    button.type='button';button.textContent=name;
    button.onclick=()=>select(name);
    groups.append(button);
  }
  mine.onclick=()=>select('我的');
  query.oninput=()=>select('全部',false);
  $('clear-wish').onclick=()=>{select('全部');query.focus()};
  order.onchange=()=>select(category,false);
  $('wish-prev').onclick=()=>{page--;render();$('wish-results').scrollTop=0};
  $('wish-next').onclick=()=>{page++;render();$('wish-results').scrollTop=0};
  $('wish-more').onclick=()=>{relatedPage++;render()};
  dialog.addEventListener('keydown',event=>{
    if(board.hidden||pages.hidden||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||
      event.target.matches('input,select'))return;
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      event.preventDefault();
      $(event.key==='ArrowLeft'?'wish-prev':'wish-next').click();
    }
  });

  function setForm(active){
    form.hidden=!active;
    board.hidden=active;
    $('wish-heading').textContent=active?'写下你的愿望':title;
    message(active?nominateHint:hint);
  }
  function preview(){
    const a=animal.value.trim(),b=breed.value.trim();
    match=existingWish(wishes,a,b);
    const sample=match??{animal:a||'你想摸的动物',breed:b};
    const row=card(sample,true);
    const detail=row.querySelector('small');
    detail.textContent=match?(match.voted?'已经投过啦，去「我投的」看看吧。':'已有相同的愿望，直接投给它吧。'):
      b&&a?a+' · 新愿望':(a||b?'新愿望 · 确认后公开':'填好名字，这里就能预览了。');
    $('wish-preview').replaceChildren(row);
    for(const pick of $('wish-picks').children)pick.setAttribute('aria-pressed',String(pick.textContent===a));
    submit.textContent=match?(match.voted?'查看我的投票':'直接投票'):'提交愿望';
  }
  function compose(){
    seed=existingWish(wishes,query.value.trim(),'')??initialFields(query.value,category);
    animal.value=seed.animal;breed.value=seed.breed;
    setForm(true);
    preview();
    (animal.value?breed:animal).focus();
  }
  $('new-wish').onclick=compose;
  $('back-wishes').onclick=()=>{setForm(false);query.focus()};
  form.oninput=()=>{preview();message(nominateHint)};
  for(const pick of $('wish-picks').children)pick.onclick=()=>{
    if(seed.animal&&animal.value===seed.animal&&!breed.value&&seed.animal!==pick.textContent&&query.value.trim()){
      breed.value=seed.animal;
    }
    animal.value=pick.textContent;
    preview();message(nominateHint);breed.focus();
  };

  function lock(locked){
    saving=locked;
    $('new-wish').disabled=locked;
    empty.querySelector('button').disabled=locked;
    for(const control of form.elements)control.disabled=locked;
  }
  async function load(){
    if(loading||saving)return;
    loading=true;
    board.hidden=form.hidden=true;
    $('wish-loading').hidden=false;
    $('wish-heading').textContent=title;
    message('正在捞起大家的愿望…');
    try{
      wishes=(await request()).wishes;
      order.value='votes';
      setForm(false);
      select('全部');
    }catch(error){failed(error)}
    finally{loading=false;$('wish-loading').hidden=true}
  }
  retry.onclick=load;
  // Give instant feedback, then save taps in order so an older response
  // cannot overwrite newer votes. Only the individual saving card is locked.
  async function vote(wish){
    if(loading||pending.has(wish.id))return;
    pending.set(wish.id,!wish.voted);
    render(wish.id);
    if(saving)return;
    lock(true);
    try{
      while(pending.size){
        const [id,active]=pending.entries().next().value;
        const before=wishes.find(w=>w.id===id);
        if(!before){pending.delete(id);continue}
        message('正在保存…');
        const result=await request({id,active});
        wishes=result.wishes;
        pending.delete(id);
        message((active?'已投给':'已撤回')+'「'+nameOf(before)+'」'+(active?'，再点一次可以撤回。':'。'));
        if(!active){
          undo.hidden=false;
          undo.onclick=()=>before.pending?nominate({animal:before.animal,breed:before.breed}):vote({...before,voted:false});
        }
        render();
      }
    }catch(error){
      pending.clear();render();failed(error);
    }finally{lock(false)}
  }
  function showMine(id,text){
    setForm(false);
    order.value='recent';
    select('我的');
    const mineFirst=wishes.filter(w=>w.voted).sort((a,b)=>Number(b.pending)-Number(a.pending)||b.id-a.id);
    page=Math.max(0,Math.floor(mineFirst.findIndex(w=>w.id===id)/pageSize));
    render(id);
    message(text);
    if(dialog.open)list.querySelector('[data-id="'+id+'"]')?.focus({preventScroll:true});
  }
  async function nominate(data){
    if(saving||loading)return;
    lock(true);
    message('正在送出愿望…');
    try{
      const result=await request(data);
      wishes=result.wishes;
      const item=wishes.find(w=>w.id===result.id);
      const name='「'+nameOf(item)+'」';
      showMine(result.id,!result.changed?name+'已经投过啦。':item.pending?
        '收到你的愿望'+name+'，确认后大家就能投票了。':'已投给'+name+'。');
      form.reset();
    }catch(error){failed(error)}
    finally{lock(false)}
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const a=animal.value.normalize('NFKC').trim().replace(/ +/g,' '),b=breed.value.normalize('NFKC').trim().replace(/ +/g,' ');
    for(const [field,name] of [[animal,a],[breed,b]]){
      if((field===animal||name)&&(!validName.test(name)||name.length>field.maxLength)){
        message('请只填写动物名或品种，去掉数字、链接和特殊符号。',true);
        field.focus();return;
      }
    }
    if(match?.voted)showMine(match.id,'这个愿望已经投过啦。');
    else nominate(match?{id:match.id,active:true}:{animal:a,breed:b});
  };
  return ()=>{dialog.showModal();load()};
}
