const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// One sleeve and nine registered local finger photographs. Moving the contact
// point with the fingertip keeps the fur response under the pad as it curls.
function makeHandArt(hand, flexSrc) {
  const layer = document.createElement('div');
  layer.dataset.handCursor = '';
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none',
    opacity: '0', zIndex: getComputedStyle(hand).zIndex, willChange: 'transform,opacity' });
  hand.before(layer);
  layer.append(hand);
  Object.assign(hand.style, { left: '0', top: '0', position: 'absolute', opacity: '1', pointerEvents: 'none' });
  const patch = document.createElement('canvas');
  patch.width = 560; patch.height = 620;
  Object.assign(patch.style, { position: 'absolute', inset: '0 auto auto 0', width: '35%', height: '31.746%', display: 'none' });
  layer.append(patch);
  const context = patch.getContext('2d'), atlas = new Image();
  if (flexSrc) atlas.src = flexSrc;
  // Pixel landmarks on the atlas crop. Adjacent photographs are matched at
  // both the stationary cuff and the moving pad before mixing their texture.
  const wrist = [405, 427], axis = [-0.786, -0.618];
  const pad = phase => {
    const mid = Math.min(phase, 0.5) * 2, curl = Math.max(phase - 0.5, 0) * 2;
    return [(0.01222 + mid * 0.02572 + curl * 0.03172) * 1600,
      (0.06352 + mid * 0.03148 + curl * 0.04320) * 1953];
  };
  function halfPlane(direction) {
    const path = new Path2D();
    const [x, y] = wrist, [nx, ny] = axis, extent = 1500;
    const vx = -ny * extent, vy = nx * extent;
    path.moveTo(x + vx, y + vy); path.lineTo(x - vx, y - vy);
    path.lineTo(x - vx + nx * extent * direction, y - vy + ny * extent * direction);
    path.lineTo(x + vx + nx * extent * direction, y + vy + ny * extent * direction);
    path.closePath();
    return path;
  }
  const sleeve = halfPlane(-1), fingers = halfPlane(1);
  function drawFrame(frame) {
    context.drawImage(atlas, (frame % 3) * 560, Math.floor(frame / 3) * 620, 560, 620, 0, 0, 560, 620);
  }
  function drawFingers(frame, to, weight) {
    if (weight <= 0) return;
    const from = pad(frame / 8);
    const reach = (from[0] - wrist[0]) * axis[0] + (from[1] - wrist[1]) * axis[1];
    const dx = (to[0] - from[0]) / reach, dy = (to[1] - from[1]) / reach;
    const offset = wrist[0] * axis[0] + wrist[1] * axis[1];
    context.save();
    context.globalAlpha = weight;
    context.transform(1 + dx * axis[0], dy * axis[0], dx * axis[1], 1 + dy * axis[1],
      -dx * offset, -dy * offset);
    drawFrame(frame);
    context.restore();
  }
  let priorPhase = 0;
  function pose(flex, anchor) {
    const usable = context && atlas.complete && atlas.naturalWidth === 1680;
    const phase = usable && flex > 0.002 ? Math.round(clamp(flex, 0, 1) * 512) / 512 : 0;
    const to = pad(phase);
    if (phase !== priorPhase) {
      if (!!phase !== !!priorPhase) {
        hand.style.clipPath = phase ? 'polygon(34.85% 0,100% 0,100% 100%,0 100%,0 31.6%,34.85% 31.6%)' : '';
        patch.style.display = phase ? 'block' : 'none';
      }
      if (phase) {
        const position = phase * 8, lo = Math.floor(position), mix = position - lo;
        context.clearRect(0, 0, 560, 620);
        context.save(); context.clip(sleeve); drawFrame(0); context.restore();
        context.save(); context.clip(fingers);
        drawFingers(lo, to, 1 - mix);
        context.globalCompositeOperation = 'lighter';
        drawFingers(Math.min(8, lo + 1), to, mix);
        context.restore();
      }
      priorPhase = phase;
    }
    return [anchor[0] + to[0] / 1600 - 0.01222, anchor[1] + to[1] / 1953 - 0.06352];
  }
  return { layer, pose };
}

// The public demo uses the same pointer and gesture data with the 2D hand.
export function createDemoHand(surface,hand,assets,getSpan){
  hand.src=assets.hand;
  const {layer,pose}=makeHandArt(hand,assets.fingers);
  layer.style.transition='opacity .12s';
  let side=1,active=false,flex=0;
  return state=>{
    if(!state?.visible){
      layer.style.opacity='0';
      active=false;
      return;
    }
    const {x,y,near,quiet,gesture,heading,speed,tap,scratchBeat,pressure}=state;
    if(!active)side=near?.horizontal<-.35?-1:1;
    active=true;
    const curl=gesture==='scratch'?.77+(quiet?0:.075*Math.sin(scratchBeat)):state.down?.51:.39*tap;
    flex+=(curl-flex)*.42;
    const [ax,ay]=pose(flex,[.01222,.06352]);
    const width=hand.offsetWidth,height=hand.offsetHeight;
    const scale=clamp(getSpan()/Math.max(1,width*.286),.75,2.3);
    const tilt=near?Math.min(1,Math.abs(near.horizontal)*1.4)*17:0;
    const angle=quiet?0:heading*Math.min(speed*5.8,7.5);
    const dx=x*surface.clientWidth-ax*width,dy=y*surface.clientHeight-ay*height;
    layer.style.transformOrigin=(ax*100)+'% '+(ay*100)+'%';
    layer.style.transform=`translate3d(${dx}px,${dy}px,0) rotate(${(angle+tilt)*side}deg) scale(${scale*side},${scale})`;
    layer.style.opacity='1';
    const lift=Math.round((1-pressure)*3);
    layer.style.filter=`drop-shadow(1px ${2+lift}px ${1+lift}px rgba(46,28,17,.24))`;
  };
}
