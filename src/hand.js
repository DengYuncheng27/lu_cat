import {createPetSounds} from './sound.js';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const option = value => typeof value === 'function' ? value() : value;
const ease = (current, target, dt, rate) => current + (target - current) * (1 - Math.exp(-dt * rate));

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
  getAffection = () => 0, isAsleep = () => false, canPet = () => true,
}) {
  const listeners = new AbortController(), { signal } = listeners;
  const originalCursor = surface.style.cursor, originalTouch = surface.style.touchAction;
  const originalTabIndex = surface.getAttribute('tabindex');
  if (originalTabIndex === null) surface.tabIndex = 0;
  surface.style.touchAction = 'none';

  const sounds = createPetSounds(!!option(soundEnabled), isAsleep);
  let disposed = false;
  let pointer = null, target = null, tip = null, contactPart = null, resting = null;
  let keyboard = null, raf = 0, timer = 0, lastFrame = 0, lastMove = 0, lastStroke = -Infinity;
  let pressure = 0, warmth = 0, speed = 0, heading = 0, followUntil = 0;
  let scratchUntil = 0, scratchBeat = 0, lastEmitted = -Infinity, sampleActive = false;
  let edge = null, offer = null, press = null, lastSamplePoint = null, sampleScreen = null, partPressAt = -Infinity;
  const trail = [];
  let surfaceWidth = surface.clientWidth, surfaceHeight = surface.clientHeight;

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
    resting = null;
    releasePointer();
    lift();
    tip = null;
    pressure = speed = heading = warmth = 0;
    lastStroke = -Infinity; lastSamplePoint = null;
    sounds.reset();
    onHand(null);
  }
  function pressed(e) {
    if (!canPet()) return;
    if (!e.isPrimary || e.button !== 0 || (pointer !== null && pointer !== e.pointerId)) return;
    sounds.wake();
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
      sounds.press(hit.part, press.force, hit.x);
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
  function startGesture(still,invitation=0) {
    if (!canPet() || pointer !== null) return;
    if (!invitation) sounds.wake();
    const offered=still?getRestPoint?.(invitation):null;
    const path = still?(offered?[offered,offered]:null):getStrokePath?.();
    if (!path || path.length < 2) return;
    const now = performance.now();
    aim(asScreen(...path[0]), now, true);
    keyboard = { start: now, path, duration:still?3600:1000, invitation };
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
    if (progress === 1 && !keyboard.invitation) lift();
  }
  function frame(now) {
    raf = 0;
    const dt = clamp((now - lastFrame) / 1000 || 1 / 60, 1 / 240, 0.1);
    lastFrame = now;
    if (keyboard) keyboardStep(now);
    let moving = false, fur = null, gesture = 'hover', distance = 0, direction;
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
      if (distance > .12) direction = Math.atan2(dy, dx);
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
    }
    const lingering = clamp(1 - (now - lastStroke) / 1090, 0, 1);
    mark(active || (fur?.part && now - lastStroke < 85) ? fur.part : null);
    if (!active) warmth = lingering ? Math.max(0, warmth - dt * .35) : 0;
    sounds.update({
      gesture: active ? gesture : null, part: fur?.part, x: fur?.x, pressure, warmth, lingering, affection: target ? affection : 0,
      direction, speed: active && direction !== undefined ? Math.min(speed, 1.8) : 0,
    });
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
        invitation: !!keyboard?.invitation,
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
    else if (press || (target && (now - lastMove < 4200 || now < followUntil || affection > .005)) || lingering > 0) schedule(54);
  }

  function followView(duration=850) {
    if (!target) return;
    offer = null;
    followUntil = performance.now() + duration;
    schedule();
  }
  function makeRoom() {
    if (!target || pointer !== null || performance.now()-lastMove < 400) return;
    resting = target;
    lift();
  }
  function greet(side) {
    // A hand within reach stays exactly where the visitor left it. Give a
    // moving hand or a held button priority over the suggested resting point.
    if (target && (pointer !== null || performance.now()-lastMove < 400 ||
                   sampleAt(target)?.near?.reach > .24)) {
      followView(3600);
      return;
    }
    const near=resting && sampleAt(resting)?.near;
    if (!target && near?.reach > .35 && Math.abs(near.horizontal) > .75 && canPet()) {
      aim(resting,performance.now(),true);
      followView(4700);
    } else startGesture(true,side<0?-1:1);
    resting=null;
  }
  function endGreeting() {
    if (keyboard?.invitation) lift();
    else followView(2400);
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
    setSound: sounds.setEnabled, callSound: sounds.call, reset, followView, startGesture, makeRoom, greet, endGreeting,
    destroy() {
      disposed = true;
      reset();
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      listeners.abort(); observer.disconnect();
      sounds.destroy();
      surface.style.cursor = originalCursor;
      surface.style.touchAction = originalTouch;
      if (originalTabIndex === null) surface.removeAttribute('tabindex');
      else surface.setAttribute('tabindex', originalTabIndex);
    },
  };
}
