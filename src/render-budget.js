// Both shadows live in world space. Reuse them while the camera moves, and
// stagger their refreshes so the phone only has one extra pass to draw.
export function mobileBudget(){
  let sunAt=0,seatAt=0,elapsed=0,frames=0,fastWindows=0,level=0;
  function shadow(stamp,updatedSurface=false){
    // Let a fresh hand contact take priority, without starving the shadows
    // when even the fastest frames need a new depth field.
    if(updatedSurface&&stamp<Math.min(sunAt,seatAt)+65)return;
    if(stamp>=sunAt&&sunAt<=seatAt){sunAt=stamp+50;return 'sun'}
    if(stamp>=seatAt){seatAt=stamp+90;return 'seat'}
  }
  function sample(interval){
    // Ignore a single long task. Recover more slowly than we step down so
    // that a brief pause between strokes doesn't keep resizing the canvas.
    elapsed+=Math.min(interval,100);
    frames++;
    if(elapsed<1500)return false;
    const fps=1000*frames/elapsed,old=level;
    frames=elapsed=0;
    // The scene draws every second refresh on a 90 Hz screen (45 fps).
    fastWindows=fps>42?fastWindows+1:0;
    if(fps<30)level=Math.min(2,level+1);
    else if(fastWindows>=4){level=Math.max(0,level-1);fastWindows=0}
    return level!==old;
  }
  function pixelRatio(width,height,dpr){
    return Math.min(dpr,Math.min(1.5,Math.sqrt(850000/(width*height)))*(1-level/6));
  }
  return {shadow,sample,pixelRatio};
}
