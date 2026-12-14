export function setupWishes(dialog){
  const form=dialog.querySelector('form'),list=dialog.querySelector('#wish-list');
  const feedback=dialog.querySelector('#wish-message'),retry=dialog.querySelector('#retry-wishes');
  let pending=false;

  function message(text,error=false){
    feedback.textContent=text;
    feedback.classList.toggle('error',error);
  }
  function render(wishes){
    const total=wishes.reduce((n,row)=>n+row.votes,0);
    const fragment=document.createDocumentFragment();
    for(const wish of wishes){
      const row=document.createElement('button');
      row.className='wish-row';
      row.type='button';
      row.dataset.id=wish.id;
      row.setAttribute('aria-pressed',String(wish.voted));
      row.style.setProperty('--score',(total?100*wish.votes/total:0)+'%');
      row.innerHTML='<strong></strong><small></small><span class="vote"><span></span><svg aria-hidden="true"><use href="#heart"/></svg></span>';
      const title=wish.breed||wish.animal;
      row.querySelector('strong').textContent=title;
      row.querySelector('small').textContent=[wish.breed?wish.animal:'',wish.pending?'待确认':''].filter(Boolean).join(' · ');
      row.querySelector('.vote span').textContent=wish.votes+' 票';
      row.title=wish.voted?(wish.pending?'撤回愿望':'取消投票'):'投给'+title;
      row.onclick=()=>request({id:wish.id,active:!wish.voted});
      fragment.append(row);
    }
    list.replaceChildren(fragment);
  }
  async function request(data){
    if(pending)return;
    pending=true;
    retry.hidden=true;
    list.setAttribute('aria-busy','true');
    const first=!list.childElementCount;
    message(data?'正在保存…':'正在读取愿望…');
    const submit=form.querySelector('.submit');
    submit.disabled=true;
    try{
      const options=data?{method:'POST',headers:{'Content-Type':'application/json','X-Mimi':'wish'},body:JSON.stringify(data)}:{};
      const response=await fetch('/api/wishes',{...options,cache:'no-store',signal:AbortSignal.timeout(10000)});
      const result=await response.json().catch(()=>null);
      if(!response.ok||!result?.wishes){
        message(result?.error||(response.status===429?'慢一点，稍后再试试。':'暂时连不上许愿池。'),true);
        retry.hidden=!!data&&response.status===400;
        return;
      }
      const focusId=document.activeElement?.dataset.id;
      render(result.wishes);
      form.hidden=false;
      if(!data)message('');
      else if('animal' in data){
        const item=result.wishes.find(w=>w.id===result.id);
        message(!result.changed?'这个愿望已经投过啦。':item.pending?'愿望已收到，作者确认后大家就能给它投票了。':'已有同样的愿望，帮你投了一票。');
        form.reset();
        list.querySelector('[data-id="'+result.id+'"]')?.scrollIntoView({block:'nearest'});
      }else message(data.active?'已投票，谢谢你的建议！':'已撤回。');
      if(focusId&&dialog.open)list.querySelector('[data-id="'+focusId+'"]')?.focus({preventScroll:true});
    }catch{
      message(location.protocol==='file:'?'请在在线版打开许愿池。':'暂时连不上许愿池，请重新加载确认。',true);
      retry.hidden=false;
    }finally{
      pending=false;
      submit.disabled=false;
      list.removeAttribute('aria-busy');
      if(first&&!list.childElementCount)form.hidden=true;
    }
  }
  retry.onclick=()=>request();
  form.onsubmit=e=>{
    e.preventDefault();
    const fields=new FormData(form);
    const animal=fields.get('animal').trim(),breed=fields.get('breed').trim();
    if(!animal){message('先写下你喜欢的动物吧。',true);form.elements.animal.focus();return}
    request({animal,breed});
  };
  return ()=>{dialog.showModal();request()};
}
