const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const option = value => typeof value === 'function' ? value() : value;
const ease = (current, target, dt, rate) => current + (target - current) * (1 - Math.exp(-dt * rate));
const tau = Math.PI * 2;

// Two quiet looping sources: a pulsed, breathing throat resonance and brushed fur.
// They share a context, but a faster pass brings out more brush and less purr.
function makeVoice(ctx, output) {
  const rate = 16000, duration = 5, count = rate * duration;
  const purr = ctx.createBuffer(1, count, rate), brush = ctx.createBuffer(1, count, rate);
  const throat = purr.getChannelData(0), hair = brush.getChannelData(0);
  let low = 0, middle = 0, high = 0;
  for (let i = 0; i < count; i++) {
    const t = i / rate, breath = tau * t / duration;
    const phase = tau * (24 * t + 0.96 * Math.sin(breath) + 0.11 * Math.sin(3 * breath));
    const noise = Math.random() * 2 - 1;
    low += 0.06 * (noise - low);
    middle += 0.17 * (noise - middle);
    high += 0.56 * (noise - high);
    const pulse = (0.5 + 0.5 * Math.cos(phase)) ** 2;
    const resonance = 0.12 * Math.sin(phase) + 0.26 * Math.sin(2 * phase + 0.2)
      + 0.19 * Math.sin(3 * phase + 0.45) + 0.07 * Math.sin(5 * phase);
    const air = 0.52 + 0.48 * Math.abs(Math.sin(breath + 0.4));
    throat[i] = air * (resonance + (low + 0.16 * middle) * pulse * 1.2);
    hair[i] = (high - middle) * (0.63 + 0.17 * Math.sin(5 * breath) + 0.08 * Math.sin(13 * breath));
  }
  // Crossfade loop boundaries to avoid clicks in the noise layer.
  const overlap = 320;
  for (const samples of [throat, hair]) {
    for (let i = 0; i < overlap; i++) {
      const weight = (1 - Math.cos(Math.PI * i / overlap)) * 0.5;
      samples[count - overlap + i] = samples[count - overlap + i] * (1 - weight) + samples[i] * weight;
    }
  }
  function channel(buffer) {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = overlap / rate;
    gain.gain.value = 0;
    source.connect(gain).connect(output);
    source.start();
    return gain.gain;
  }
  const purrGain = channel(purr), brushGain = channel(brush);
  let lastPurr = -1, lastBrush = -1;
  return {
    call() {
      // Two tiny tongue releases, with damped air rather than pitched oscillator notes.
      for (const [offset, rate] of [[0, 1.02], [0.145, 0.89]]) {
        const length = Math.floor(ctx.sampleRate * 0.066);
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const pcm = buffer.getChannelData(0);
        let prior = 0;
        for (let i = 0; i < length; i++) {
          const t = i / ctx.sampleRate;
          const noise = Math.random() * 2 - 1;
          pcm[i] = (noise - prior * 0.52) * (1 - Math.exp(-t * 1450)) *
            (0.42 * Math.exp(-t * 210) + 0.05 * Math.exp(-t * 55));
          prior = noise;
        }
        const src = ctx.createBufferSource(), mouth = ctx.createBiquadFilter();
        mouth.type = 'bandpass';
        mouth.frequency.value = 1670 * rate;
        mouth.Q.value = 0.68;
        src.buffer = buffer;
        src.playbackRate.value = rate;
        src.connect(mouth).connect(output);
        src.onended = () => { src.disconnect(); mouth.disconnect(); };
        src.start(ctx.currentTime + offset);
      }
    },
    levels(p, b, release = false) {
      const now = ctx.currentTime;
      if (Math.abs(p - lastPurr) > 0.0008 || (p === 0 && lastPurr !== 0)) {
        purrGain.setTargetAtTime(p, now, release ? 0.07 : 0.16);
        lastPurr = p;
      }
      if (Math.abs(b - lastBrush) > 0.0008 || (b === 0 && lastBrush !== 0)) {
        brushGain.setTargetAtTime(b, now, release ? 0.025 : 0.055);
        lastBrush = b;
      }
    },
  };
}

// One sleeve and nine registered local finger photographs. Moving the contact
// point with the fingertip keeps the fur response under the pad as it curls.
function makeHandArt(hand, flexSrc, signal) {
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
  signal.addEventListener('abort', () => { layer.before(hand); layer.remove(); }, { once: true });
  return { layer, pose };
}

// Recent path in viewport heights. Localized reversals are scratches; a pass
// across the whole back remains a stroke even when the hand turns at its end.
function localReversals(points) {
  if (points.length < 4) return false;
  let total = 0, changes = 0, dir = null, run = 0;
  let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    xmin = Math.min(xmin, p.x); xmax = Math.max(xmax, p.x);
    ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y);
    if (!i) continue;
    const dx = p.x - points[i - 1].x, dy = p.y - points[i - 1].y, d = Math.hypot(dx, dy);
    if (d < 0.001) continue;
    const ux = dx / d, uy = dy / d;
    total += d;
    if (!dir) dir = [ux, uy];
    const dot = dir[0] * ux + dir[1] * uy;
    if (dot < -0.42 && run >= 0.009) { changes++; run = 0; dir = [ux, uy]; }
    else if (dot > 0) { dir[0] = dir[0] * 0.65 + ux * 0.35; dir[1] = dir[1] * 0.65 + uy * 0.35; }
    run += d;
  }
  return changes >= 2 && total >= 0.032 && Math.hypot(xmax - xmin, ymax - ymin) < 0.17;
}

export function attachPetting({
  surface, hand, renderer, soundEnabled = false, reducedMotion = false,
  onContactChange = () => {}, onSample = () => {}, handAnchor = [0.24, 0.18], handFlexSrc, getStrokePath, getRestPoint,
  getAffection = () => 0, getHandSpan = () => 0, canPet = () => true,
}) {
  const listeners = new AbortController(), { signal } = listeners;
  const originalCursor = surface.style.cursor, originalTouch = surface.style.touchAction;
  const originalTabIndex = surface.getAttribute('tabindex'), originalHandStyle = hand.getAttribute('style');
  if (originalTabIndex === null) surface.tabIndex = 0;
  surface.style.touchAction = 'none';
  const art = makeHandArt(hand, handFlexSrc, signal);

  let enabled = !!option(soundEnabled), audio = null, voice = null, bus = null, disposed = false;
  let pointer = null, target = null, tip = null, contactPart = null;
  let keyboard = null, raf = 0, timer = 0, lastFrame = 0, lastMove = 0, lastStroke = -Infinity;
  let handSide = 1, handScale = 1, offerTilt = 0;
  let pressure = 0, angle = 0, opacity = 0, warmth = 0, speed = 0, heading = 0;
  let flex = 0, scratchUntil = 0, scratchBeat = 0, lastEmitted = -Infinity, sampleActive = false;
  let press = null, lastSamplePoint = null, sampleScreen = null, lastGrip = -Infinity, partPressAt = -Infinity;
  const trail = [];
  let handWidth = hand.offsetWidth, handHeight = hand.offsetHeight;
  let surfaceWidth = surface.clientWidth, surfaceHeight = surface.clientHeight;

  function wakeAudio() {
    if (!enabled || disposed || document.hidden) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    // A hover alone may not unlock sound. The first tap, key, or sound-button
    // activation resumes it; all visual interaction also works before that.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try {
      if (!audio) {
        audio = new Audio({ latencyHint: 'interactive' });
        bus = audio.createGain();
        bus.connect(audio.destination);
        voice = makeVoice(audio, bus);
      }
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { /* Audio is optional when the browser lacks sound output. */ }
  }
  function setSound(value) {
    enabled = !!value;
    if (enabled) wakeAudio();
    else voice?.levels(0, 0, true);
    if (bus) bus.gain.setTargetAtTime(enabled ? 1 : 0, audio.currentTime, 0.012);
  }
  function callSound() { if (enabled && !disposed && !document.hidden) { wakeAudio(); voice?.call(); } }
  function mark(part) {
    if (contactPart === part) return;
    contactPart = part;
    onContactChange(!!part, part);
  }
  function schedule(delay = 0) {
    if (disposed || raf) return;
    if (delay) {
      if (!timer) timer = setTimeout(() => { timer = 0; schedule(); }, delay);
    } else {
      clearTimeout(timer); timer = 0;
      raf = requestAnimationFrame(frame);
    }
  }
  function point(event) {
    const rect = surface.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function sampleAt(at) { return renderer.mapPoint(at.x, at.y); }
  function position(hit) { return { x: hit.x, y: hit.y, hit: hit.hit, near:hit.near }; }
  function aim(at, now, start = false) {
    if (!tip || start) {
      tip = { ...at };
      lastSamplePoint = sampleScreen = null;
      speed = heading = 0;
    }
    if (!start && target && Math.hypot(at.x - target.x, at.y - target.y) <= 0.22) { schedule(); return; }
    if (!target || Math.hypot(at.x - target.x, at.y - target.y) > 0.25) {
      if (start || now - lastMove > 320) { trail.length = 0; scratchUntil = 0; }
      // Thumb travel on a tall phone is governed by its shorter dimension.
      const h = Math.max(1, surfaceHeight), span = Math.min(h, Math.max(1,surfaceWidth)*1.30);
      const sample = { x: at.x / span, y: at.y / span, t: now };
      const last = trail.at(-1);
      if (!last || Math.hypot(sample.x - last.x, sample.y - last.y) > 0.0025) {
        trail.push(sample);
        while (trail.length > 72 || trail[0].t < now - 680) trail.shift();
        if (localReversals(trail)) scratchUntil = now + 180;
      }
      if (press) press.travel += target ? Math.hypot(at.x - target.x, at.y - target.y) / h : 0;
      lastMove = now;
    }
    sampleActive = true;
    target = at;
    schedule();
  }
  function lift() {
    if (sampleActive) {
      const pos = lastSamplePoint || (tip && sampleAt(tip)) || { x: 0, y: 0 };
      onSample({ ...position(pos), dx: 0, dy: 0, part: null, down: false, within: false,
        speed: 0, pressure: 0, gesture: 'leave' });
      sampleActive = false;
    }
    target = sampleScreen = keyboard = null;
    trail.length = 0; scratchUntil = 0; lastGrip = partPressAt = -Infinity;
    mark(null);
    surface.style.cursor = originalCursor;
    schedule();
  }
  function releasePointer() {
    const active = pointer;
    pointer = null;
    press = null;
    if (active !== null && surface.hasPointerCapture(active)) surface.releasePointerCapture(active);
  }
  function reset() {
    releasePointer();
    lift();
    tip = null;
    angle = pressure = opacity = speed = heading = flex = warmth = 0;
    lastStroke = -Infinity; lastSamplePoint = null;
    voice?.levels(0, 0, true);
    art.layer.style.opacity = '0';
    art.pose(0, option(handAnchor));
  }
  function pressed(e) {
    if (!canPet()) return;
    if (!e.isPrimary || e.button !== 0 || (pointer !== null && pointer !== e.pointerId)) return;
    wakeAudio();
    keyboard = null;
    pointer = e.pointerId;
    try { surface.setPointerCapture(pointer); } catch { /* Pointer already left the browser. */ }
    if (e.pointerType !== 'mouse') e.preventDefault();
    surface.focus({ preventScroll: true });
    const pos = point(e), now = performance.now();
    aim(pos, now, !target);
    press = { t: now, travel: 0, force: e.pressure || 0.5, engaged: false };
    const hit = sampleAt(pos);
    if (hit?.part) {
      partPressAt = now;
      onSample({ ...position(hit), part: hit.part, down: true, within: true,
        dx: 0, dy: 0, speed: 0, pressure: press.force, gesture: 'press' });
    }
    lastMove = now;
  }
  function moved(e) {
    if (!canPet()) return;
    if (!e.isPrimary || (pointer !== null && pointer !== e.pointerId)) return;
    if (e.pointerType !== 'mouse' && pointer !== e.pointerId) return;
    keyboard = null;
    if (press && e.pressure) press.force = e.pressure;
    const at = point(e);
    if (at.x < 0 || at.y < 0 || at.x > surfaceWidth || at.y > surfaceHeight) { lift(); return; }
    aim(at, performance.now(), !target);
  }
  function released(e) {
    if (pointer !== e.pointerId) return;
    const now = performance.now(), tapped = e.type !== 'pointercancel' && press &&
      target && press.travel < 0.018 && now - press.t < 320;
    if (tapped) {
      const pos = point(e), hit = sampleAt(pos);
      if (hit) {
        lastSamplePoint = hit;
        onSample({ ...position(hit), part: hit.part || null, down: false, within: true,
          dx: 0, dy: 0, speed: 0, pressure: 0.36, gesture: 'tap' });
      }
    }
    releasePointer();
    if (e.pointerType !== 'mouse' || e.type === 'pointercancel') lift();
    else schedule();
  }

  function asScreen(x,y) { return {x:x*surfaceWidth,y:y*surfaceHeight}; }
  function key(e) {
    if (!canPet()) return;
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || !['Space', 'KeyP','KeyN'].includes(e.code)) return;
    if (e.target.closest('button,a,input,textarea,select') || pointer !== null) return;
    e.preventDefault();
    startGesture(e.code==='KeyN');
  }
  function startGesture(still) {
    if (!canPet() || pointer !== null) return;
    wakeAudio();
    const offered=still?getRestPoint?.():null;
    const path = still?(offered?[offered,offered]:null):getStrokePath?.();
    if (!path || path.length < 2) return;
    const now = performance.now();
    aim(asScreen(...path[0]), now, true);
    keyboard = { start: now, path, duration:still?3600:1000 };
  }
  function keyboardStep(now) {
    const { start, path, duration } = keyboard;
    const progress = clamp((now - start) / duration, 0, 1);
    const smooth = progress * progress * (3 - 2 * progress);
    const segment = smooth * (path.length - 1), i = Math.min(Math.floor(segment), path.length - 2);
    const a = path[i], b = path[i + 1], f = segment - i;
    const at = asScreen(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
    target = at;
    lastMove = now;
    if (progress === 1) lift();
  }
  function frame(now) {
    raf = 0;
    const dt = clamp((now - lastFrame) / 1000 || 1 / 60, 1 / 240, 0.05);
    lastFrame = now;
    if (keyboard) keyboardStep(now);
    let moving = false, fur = null, gesture = 'hover', distance = 0;
    const quiet = !!option(reducedMotion);
    if (target && tip) {
      const oldX = tip.x, oldY = tip.y;
      tip.x = ease(oldX, target.x, dt, quiet ? 75 : 43);
      tip.y = ease(oldY, target.y, dt, quiet ? 75 : 43);
      if (Math.hypot(target.x - tip.x, target.y - tip.y) < 0.18) {
        tip.x = target.x; tip.y = target.y;
      }
      const dx = tip.x - oldX, dy = tip.y - oldY;
      distance = Math.hypot(dx, dy);
      moving = Math.hypot(target.x - tip.x, target.y - tip.y) > 0.3;
      const velocity = distance / dt / Math.max(1, surfaceHeight);
      speed = ease(speed, velocity, dt, 13);
      if (!distance && now - lastMove > 150) speed = 0;
      fur = sampleAt(tip);
      if (distance > 0.25) heading = clamp((dx * 0.84 - dy * 0.48) / Math.max(distance, 1), -1, 1);
      if (now < scratchUntil) gesture = 'scratch';
      else if (velocity > 0.012 && distance > 0.19 && now - lastMove < 105) gesture = 'stroke';
      else if (press && now - Math.max(press.t, lastMove) > (press.engaged ? 100 : 245)) gesture = 'hold';
    }
    const active = !!fur?.part && gesture !== 'hover';
    const strength = active ? clamp((gesture === 'scratch' ? 0.46 : gesture === 'hold' ? 0.33 : 0.25) +
      Math.sqrt(speed) * 0.30 + (press?.force || 0) * 0.20, 0.22, 0.92) : 0;
    const affection=getAffection();
    pressure = ease(pressure, Math.max(strength,affection*.42), dt, active ? 16 : 10);
    if (fur && (distance > 0.12 || now - lastEmitted > 70 || !lastSamplePoint)) {
      let ix = 0, iy = 0;
      const movedSinceSample = sampleScreen && Math.hypot(tip.x - sampleScreen.x, tip.y - sampleScreen.y) > 0.08;
      if (movedSinceSample && lastSamplePoint && !!fur.part === !!lastSamplePoint.part) {
        ix = fur.x - lastSamplePoint.x;
        iy = fur.y - lastSamplePoint.y;
        if (Math.hypot(ix, iy) >= 0.13) ix = iy = 0;
      }
      lastEmitted = now;
      lastSamplePoint = fur;
      sampleScreen = { x: tip.x, y: tip.y };
      onSample({ ...position(fur), dx: ix, dy: iy, pressure, speed, part: fur.part || null,
        gesture, within: true, down: !!press });
    }
    if (active) {
      if (press) press.engaged = true;
      lastStroke = now;
      warmth = Math.min(1, warmth + dt * (speed < 1.3 ? 0.70 : 0.30));
      if (enabled && !voice) wakeAudio();
    }
    const lingering = clamp(1 - (now - lastStroke) / 1090, 0, 1);
    mark(active || (fur?.part && now - lastStroke < 85) ? fur.part : null);
    if (!active) warmth = Math.max(0, warmth - dt * (lingering ? 0.20 : 0.73));
    if (enabled && voice) {
      const soft = 1 / (1 + (active ? speed : 0) * 0.48);
      const purr = Math.max((0.018 + warmth * 0.16) * soft * lingering * lingering,affection*.14);
      const rustle = gesture === 'scratch' ? (0.045 + Math.min(1.20, speed) * 0.084) *
        (0.75 + 0.25 * Math.sin(scratchBeat)) : gesture === 'stroke' ? 0.014 + Math.min(1, speed) * 0.085 : 0;
      voice.levels(purr, active ? rustle : 0, !active);
    }
    if (gesture === 'scratch') scratchBeat += Math.min(0.7, distance / Math.max(1, surfaceHeight) * 118);
    if (active && (gesture === 'scratch' || gesture === 'hold')) lastGrip = now;
    const holding = gesture === 'hold' && (active || press?.engaged);
    const touchPhase = clamp((now - partPressAt) / 250, 0, 1);
    const tapFlex = .39 * Math.sin(touchPhase * Math.PI);
    const requestedFlex = active && gesture === 'scratch' ? (quiet ? 0.77 : 0.77 + 0.075 * Math.sin(scratchBeat)) :
      holding ? 0.51 : gesture === 'hover' && target && now - lastGrip < 155 ? flex : Math.max(tapFlex,affection*.34);
    const padTravel = Math.max(1, Math.hypot(handWidth * 0.05744, handHeight * 0.07468));
    const shortSide = Math.min(surfaceWidth, surfaceHeight);
    // A delayed render should lengthen the transition instead of advancing
    // the photographed sleeve several visible steps in a single paint.
    const maxCurlStep = Math.min(0.22 * shortSide * dt, clamp(shortSide * 0.0045, 1.5, 3.2)) / padTravel;
    flex += clamp(ease(flex, requestedFlex, dt, 6.8) - flex, -maxCurlStep, maxCurlStep);
    const tilt = target && now - lastMove < 140 ? heading * Math.min(speed * 5.8, 7.5) : 0;
    const desiredAngle = quiet ? 0 : tilt * (gesture === 'scratch' ? 0.32 : 1);
    angle += clamp(ease(angle, desiredAngle, dt, 8) - angle, -36 * dt, 36 * dt);
    const showHand = !!target && !!(fur?.part||fur?.near);
    // Present the hand from the offered side without switching it mid-stroke.
    if(showHand && opacity<.035)handSide=fur.near?.horizontal<-.35?-1:1;
    const projected=getHandSpan();
    const fit=projected?clamp(projected/Math.max(1,handWidth*.286),.75,2.3):1;
    handScale=opacity<.035?fit:ease(handScale,fit,dt,7);
    const cheekAngle=fur?.near?Math.min(1,Math.abs(fur.near.horizontal)*1.4)*17:0;
    offerTilt=opacity<.035?cheekAngle:ease(offerTilt,cheekAngle,dt,5);
    opacity = ease(opacity, showHand ? 1 : 0, dt, 16);
    if (tip) {
      const [ax, ay] = art.pose(flex, option(handAnchor) || [0.24, 0.18]);
      const x = tip.x - ax * handWidth, y = tip.y - ay * handHeight;
      art.layer.style.transformOrigin = (ax * 100) + '% ' + (ay * 100) + '%';
      art.layer.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${((angle+offerTilt)*handSide).toFixed(2)}deg) scale(${handScale*handSide},${handScale})`;
      art.layer.style.opacity = opacity < 0.018 ? '0' : opacity.toFixed(3);
      // A lowered hand casts a tighter shadow than a hovering wrist.
      const lift = Math.round((1 - pressure) * 3);
      art.layer.style.filter = `drop-shadow(1px ${2 + lift}px ${1 + lift}px rgba(46,28,17,0.24))`;
      surface.style.cursor = showHand && !keyboard && hand.complete ? 'none' : originalCursor;
    }
    if (keyboard || moving || now - lastMove < 120 || Math.abs(flex - requestedFlex) > 0.003 ||
        Math.abs(pressure - strength) > 0.025 || Math.abs(angle) > 0.12 ||
        (showHand ? opacity < 0.993 : opacity > 0.015)) schedule();
    // A still hand may be investigated at the nose; sampling does not require
    // a new pointer event and we can yield between those observations.
    else if (press || (target && now - lastMove < 4200) || lingering > 0) schedule(54);
  }

  function measure() {
    handWidth = hand.offsetWidth; handHeight = hand.offsetHeight;
    art.layer.style.width = handWidth + 'px'; art.layer.style.height = handHeight + 'px';
    surfaceWidth = surface.clientWidth; surfaceHeight = surface.clientHeight;
    if (tip) schedule();
  }
  const observer = new ResizeObserver(measure);
  observer.observe(surface); observer.observe(hand);
  measure();
  surface.addEventListener('pointerdown', pressed, { signal });
  surface.addEventListener('pointermove', moved, { signal });
  surface.addEventListener('pointerup', released, { signal });
  surface.addEventListener('pointercancel', released, { signal });
  surface.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') lift(); }, { signal });
  surface.addEventListener('lostpointercapture', e => { if (e.pointerId === pointer) { pointer = press = null; lift(); } }, { signal });
  surface.addEventListener('keydown', key, { signal });
  hand.addEventListener('load', measure, { signal });
  window.addEventListener('blur', reset, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); }, { signal });
  return {
    setSound, callSound, reset, startGesture,
    destroy() {
      disposed = true;
      reset();
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      listeners.abort(); observer.disconnect();
      if (audio && audio.state !== 'closed') audio.close().catch(() => {});
      surface.style.cursor = originalCursor;
      surface.style.touchAction = originalTouch;
      if (originalTabIndex === null) surface.removeAttribute('tabindex');
      else surface.setAttribute('tabindex', originalTabIndex);
      if (originalHandStyle === null) hand.removeAttribute('style');
      else hand.setAttribute('style', originalHandStyle);
    },
  };
}
