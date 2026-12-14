// The rig responds to every contact. Captions describe the whole gesture.
export function createReactions(display){
  let timer,held=false,lastMove=0,pending='',visible='',part='';
  function clear(){
    clearTimeout(timer);
    pending=part=visible='';
    display('');
  }
  function finish(){
    timer=null;
    if(held)return; // Even a long, slow pass is a single stroke.
    const rest=lastMove+900-performance.now();
    if(rest>0)timer=setTimeout(finish,rest);
    else clear();
  }
  function show(text){
    clearTimeout(timer);
    pending=part='';
    if(visible!==text)display(text);
    visible=text;
    timer=setTimeout(finish,4200);
  }
  function react(text,kind){
    if(!text)return;
    if(kind==='action'){show(text);return}
    if(visible)return; // Drop incidental updates instead of replaying them later.
    if(!pending)timer=setTimeout(()=>show(pending),480);
    if(kind==='part'){
      if(!pending)pending=part=text;
      else if(part&&part!==text)pending='她慢慢放松了下来';
    }else{
      part='';
      pending=text;
    }
  }
  function contact(down){
    held=down;
    lastMove=performance.now();
  }
  function release(){
    if(!held)return;
    contact(false);
    if(visible&&!timer)finish();
  }
  function cancelPending(){if(pending)clear()}
  return {react,clear,contact,release,cancelPending};
}
