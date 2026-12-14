import purr from './sounds/purr.mp3';
import stroke from './sounds/stroke.mp3';
import scratch from './sounds/scratch.mp3';
import touch from './sounds/touch.mp3';
import call from './sounds/call.mp3';
import mew from './sounds/mew.mp3';
import chirrup from './sounds/chirrup.mp3';
import coo from './sounds/coo.mp3';
import trill from './sounds/trill.mp3';

const clips = { purr, stroke, scratch, touch, call, mew, chirrup, coo, trill };
const random = (min, max) => min + Math.random() * (max - min);

// Leave the MP3 encoder padding outside both loop points. Crossfade once
// after decoding, in the browser's actual sample rate.
function loopPoints(buffer, seconds) {
  const data = buffer.getChannelData(0), rate = buffer.sampleRate;
  const pad = Math.ceil(rate * .055), fade = Math.round(rate * seconds);
  const end = data.length - pad;
  for (let i = 0; i < fade; i++) {
    const angle = Math.PI * .5 * i / fade;
    data[end - fade + i] = data[end - fade + i] * Math.cos(angle) + data[pad + i] * Math.sin(angle);
  }
  return { loopStart: (pad + fade) / rate, loopEnd: end / rate };
}

export function createPetSounds(enabled, isAsleep) {
  let ctx, ready, hand, fur, generation = 0;
  let lastDirection, lastTurn = -Infinity;
  const samples = {}, playing = new Set(), loops = new Map();
  let nextTouch = 0, nextCall = 0, nextMurmur = 0, answered = false, useMew = true;

  function wake() {
    if (!enabled || document.hidden || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
    try {
      if (!ctx) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        ctx = new Audio({ latencyHint: 'interactive' });
        hand = ctx.createStereoPanner();
        hand.connect(ctx.destination);
        fur = ctx.createBiquadFilter();
        fur.type = 'lowpass';
        fur.Q.value = -3;
        fur.connect(hand);
        ready = Promise.all(Object.entries(clips).map(async ([name, bytes]) => {
          // decodeAudioData detaches its input. Keep the bundled data intact.
          const buffer = await ctx.decodeAudioData(bytes.slice().buffer).catch(() => null);
          if (!buffer) return;
          const fade = { purr: .32, stroke: .135, scratch: .095 }[name];
          samples[name] = { buffer, loop: fade && loopPoints(buffer, fade) };
        }));
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ready;
    } catch { /* Browsers without audio can still run the scene. */ }
  }

  // Keep a first click while decoding, but never replay it after a reset.
  function whenReady(action) {
    const id = generation;
    wake()?.then(() => {
      if (id === generation && enabled && !document.hidden) action(ctx.currentTime);
    });
  }

  function play(name, volume, rate = 1, delay = 0) {
    const clip = samples[name];
    if (!clip) return;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = clip.buffer;
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    const brushing = name === 'stroke' || name === 'scratch';
    source.connect(gain).connect(brushing ? fur : name === 'touch' ? hand : ctx.destination);
    const track = { source, level: gain.gain };
    playing.add(track);
    source.onended = () => {
      playing.delete(track);
      source.disconnect();
      gain.disconnect();
    };
    if (clip.loop) {
      Object.assign(source, clip.loop);
      source.loop = true;
      loops.set(name, track);
    }
    source.start(ctx.currentTime + delay, source.loop ? random(source.loopStart, source.loopEnd) : 0);
    return track;
  }

  function fadeOut(track, time) {
    const now = ctx.currentTime;
    track.level.setTargetAtTime(0, now, time);
    track.source.stop(now + time * 6);
  }

  function follow(name, volume, rate) {
    let track = loops.get(name);
    if (volume < .002) {
      if (track) {
        fadeOut(track, name === 'purr' ? .12 : .018);
        loops.delete(name);
      }
      return;
    }
    track ??= play(name, 0, rate);
    if (!track) return;
    const now = ctx.currentTime;
    track.level.setTargetAtTime(volume, now, name === 'purr' ? .16 : .028);
    track.source.playbackRate.setTargetAtTime(rate, now, name === 'purr' ? .38 : .055);
  }

  function murmur(now) {
    if (now < nextMurmur) return;
    nextMurmur = now + random(10, 16);
    play(Math.random() < .5 ? 'coo' : 'trill', .19, random(.96, 1.045));
  }

  function update({ gesture, part, speed, direction, pressure, warmth, lingering, affection, x }) {
    if (!enabled || document.hidden) return;
    if (!ctx && (gesture || affection)) wake();
    if (!ctx || !ready) return;
    const now = ctx.currentTime;
    const asleep = isAsleep();
    if (part) hand.pan.setTargetAtTime((x - .5) * .56, now, .07);

    // A resting palm can bring out a purr, but only motion brushes the fur.
    // A direction change releases the hairs before the next pass picks them up.
    if (speed && lastDirection !== undefined && Math.cos(direction - lastDirection) < -.35) lastTurn = now;
    lastDirection = speed ? direction : undefined;
    const pickup = 1 - .84 * Math.exp((lastTurn - now) / (gesture === 'scratch' ? .027 : .063));
    const motion = Math.sqrt(speed / (.43 + speed));
    const softness = part === 'chin' || part?.startsWith('cheek') ? .8 : 1;
    const rub = motion * (.16 + .085 * pressure) * softness * pickup;
    const pace = .7 + .49 * motion;
    const brightness = gesture === 'scratch' ? 6100 : (1600 + 4750 * motion) * softness;
    fur.frequency.setTargetAtTime(brightness, now, .045);
    follow('stroke', gesture === 'stroke' ? rub : affection * .074, pace);
    follow('scratch', gesture === 'scratch' ? rub : 0, pace);
    const comfort = (.11 + warmth * .245) * lingering / (1 + .27 * speed);
    follow('purr', Math.max(comfort, affection * .3) * (asleep ? .65 : 1), .97 + .05 * warmth);

    if (warmth < .24 && affection < .12) answered = false;
    if (!answered && !asleep && (affection > .46 || (gesture && warmth > .91))) {
      answered = true;
      murmur(now);
    }
  }

  function reset() {
    generation++;
    answered = false;
    lastDirection = undefined;
    lastTurn = -Infinity;
    for (const track of playing) fadeOut(track, .008);
    loops.clear();
  }

  return {
    wake, update, reset,
    press(part, force, x) {
      const waking = part === 'nose' && isAsleep();
      whenReady(now => {
        if (now < nextTouch) return;
        nextTouch = now + .105;
        hand.pan.setTargetAtTime((x - .5) * .56, now, .021);
        play('touch', .105 + force * .09, random(.88, 1.09));
        if (waking) murmur(now);
      });
    },
    call() {
      whenReady(now => {
        if (now < nextCall) return;
        nextCall = now + 1.8;
        nextMurmur = now + 7;
        play('call', .135, random(.94, 1.025));
        play(useMew ? 'mew' : 'chirrup', .18, random(.96, 1.02), random(.6, .76));
        useMew = !useMew;
      });
    },
    setEnabled(value) {
      enabled = value;
      if (!value) reset();
      else whenReady(() => { if (!isAsleep()) play('coo', .14); });
    },
    destroy() {
      enabled = false;
      reset();
      ctx?.close().catch(() => {});
    },
  };
}
