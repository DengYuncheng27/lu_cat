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
  surface, renderer, soundEnabled = false, reducedMotion = false,
  onContactChange = () => {}, onSample = () => {}, onHand = () => {}, getChin, getStrokePath, getRestPoint,
  getAffection = () => 0, canPet = () => true,
}) {
  const listeners = new AbortController(), { signal } = listeners;
  const originalCursor = surface.style.cursor, originalTouch = surface.style.touchAction;
  const originalTabIndex = surface.getAttribute('tabindex');
  if (originalTabIndex === null) surface.tabIndex = 0;
  surface.style.touchAction = 'none';

  let enabled = !!option(soundEnabled), audio = null, voice = null, bus = null, disposed = false;
  let pointer = null, target = null, tip = null, contactPart = null;
  let keyboard = null, raf = 0, timer = 0, lastFrame = 0, lastMove = 0, lastStroke = -Infinity;
  let pressure = 0, warmth = 0, speed = 0, heading = 0, followUntil = 0;
  let scratchUntil = 0, scratchBeat = 0, lastEmitted = -Infinity, sampleActive = false;
  let edge = null, offer = null, press = null, lastSamplePoint = null, sampleScreen = null, partPressAt = -Infinity;
  const trail = [];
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
    if (!tip || start || (!press && !lastSamplePoint?.part && !lastSamplePoint?.near &&
        Math.hypot(at.x - tip.x, at.y - tip.y) > surfaceHeight * .21)) {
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
    edge = offer = target = sampleScreen = keyboard = null;
    trail.length = 0; scratchUntil = 0; partPressAt = -Infinity;
    onHand({ visible: false });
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
    pressure = speed = heading = warmth = 0;
    lastStroke = -Infinity; lastSamplePoint = null;
    voice?.levels(0, 0, true);
    onHand(null);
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
      if (hit.part === 'chin') press.chin = pos;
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
    const dt = clamp((now - lastFrame) / 1000 || 1 / 60, 1 / 240, 0.1);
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
      // The jaw can rise out from under a stationary pointer. Keep the
      // original grip until the hand is lifted or deliberately moved away.
      if (press && !press.chin && fur?.part === 'chin' && speed < .12) press.chin = { ...tip };
      if (press?.chin) {
        const anchor = getChin?.(),tx=tip.x-press.chin.x,ty=tip.y-press.chin.y;
        if (!anchor || Math.hypot(tx,ty) > surfaceHeight*.062) press.chin = null;
        else {
          const movingChin = sampleAt({x:anchor.x+tx*.74,y:anchor.y+ty*.74+anchor.drop});
          if (movingChin?.hit) fur=movingChin;
        }
      }
      // Hold the invitation if a shoulder moves behind the stationary
      // fingers for a moment on the way to a nuzzle.
      if (press || distance > .25) offer = null;
      else if (fur?.near) offer = {x:tip.x,y:tip.y,near:fur.near};
      else if (offer && fur && (!fur.part || fur.part==='body') &&
               Math.hypot(tip.x-offer.x,tip.y-offer.y)<2) fur.near=offer.near;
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
    // Lift over small gaps between an ear and a shoulder. Continue to
    // follow the pointer without reporting a stroke on empty space.
    const overCat = !!target && !!(fur?.part || fur?.near);
    if (overCat) edge = { x:tip.x, y:tip.y, part:fur.part, t:now };
    const inAir = !overCat && !!target && edge && now-edge.t < 210 &&
      Math.hypot(tip.x-edge.x,tip.y-edge.y)<surfaceHeight*.14;
    const showHand = overCat || !!inAir;
    // Input owns the contact point. The fingers follow the current pose
    // of the cat at render time, even when this pointer has stopped moving.
    if (showHand) {
      const touchPhase = clamp((now - partPressAt) / 250, 0, 1);
      onHand({
        ...position(fur), part: inAir ? edge.part : fur.part, visible: true,
        inAir: !!inAir, down: !!press, underChin: !!press?.chin, quiet,
        speed, gesture, pressure, scratchBeat, tap: Math.sin(touchPhase * Math.PI),
        heading: now - lastMove < 140 ? heading : 0,
      });
    } else onHand({ visible: false });
    surface.style.cursor = showHand && !keyboard ? 'none' : originalCursor;
    if (keyboard || moving || inAir || now - lastMove < 145 || now - partPressAt < 265 ||
        Math.abs(pressure - strength) > 0.025 || now < scratchUntil) schedule();
    // A still hand may be investigated at the nose; sampling does not require
    // a new pointer event and we can yield between those observations.
    else if (press || (target && (now - lastMove < 4200 || now < followUntil)) || lingering > 0) schedule(54);
  }

  function followView() {
    if (!target) return;
    offer = null;
    followUntil = performance.now() + 850;
    schedule();
  }
  function measure() {
    surfaceWidth = surface.clientWidth; surfaceHeight = surface.clientHeight;
    followView();
  }
  const observer = new ResizeObserver(measure);
  observer.observe(surface);
  measure();
  surface.addEventListener('pointerdown', pressed, { signal });
  surface.addEventListener('pointermove', moved, { signal });
  surface.addEventListener('pointerup', released, { signal });
  surface.addEventListener('pointercancel', released, { signal });
  surface.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') lift(); }, { signal });
  surface.addEventListener('lostpointercapture', e => { if (e.pointerId === pointer) { pointer = press = null; lift(); } }, { signal });
  surface.addEventListener('keydown', key, { signal });
  window.addEventListener('blur', reset, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); }, { signal });
  return {
    setSound, callSound, reset, followView, startGesture,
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
    },
  };
}
