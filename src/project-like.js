const compact=new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:0,useGrouping:false});

async function request(active){
  const options=active===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json','X-Mimi':'like'},body:JSON.stringify({active})
  };
  const response=await fetch('/api/wishes?scope=likes',{...options,cache:'no-store',signal:AbortSignal.timeout(8000)});
  const data=await response.json();
  if(!response.ok||typeof data?.liked!=='boolean'||!Number.isSafeInteger(data.count)||
    !Number.isSafeInteger(data.initial)||data.count<data.initial)
    throw new Error(data?.error||'点赞暂时不可用');
  return data;
}

export function setupProjectLike(button,count,error){
  if(location.protocol==='file:')return;
  let saved=null,errorTimer;
  function paint(state){
    const liked=state?.liked??false,total=state?.count;
    button.setAttribute('aria-pressed',String(liked));
    count.textContent=total?compact.format(total):'喜欢';
    const summary=state?'，共 '+total+' 颗心，含初始 '+state.initial+' 颗':'';
    button.setAttribute('aria-label','喜欢这个项目'+summary);
    button.title=(liked?'取消喜欢':'喜欢这个项目')+summary;
  }
  async function update(toggle){
    if(button.disabled)return;
    button.disabled=true;
    clearTimeout(errorTimer);
    error.textContent='';
    try{
      if(!saved)saved=await request();
      if(toggle){
        const active=!saved.liked;
        paint({...saved,liked:active,count:saved.count+(active?1:-1)});
        saved=await request(active);
      }
    }catch{
      if(toggle){
        error.textContent='没能保存，请再试一次';
        errorTimer=setTimeout(()=>{error.textContent=''},3200);
      }
    }finally{
      paint(saved);
      button.disabled=false;
    }
  }
  button.hidden=false;
  button.onclick=()=>update(true);
  update(false);
}
