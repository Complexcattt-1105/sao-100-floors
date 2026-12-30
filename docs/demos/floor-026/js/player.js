// You: the shared character, walking on the hill, and the camera behind them.
import * as THREE from 'three';
import { createFollowCamera } from '../../../shared/camera/follow-camera.js';
import { groundAt, pits, clamp, mix, smooth } from './land.js';
import { START, WALK_LIMIT } from './map.js';
import { createStick } from './touch.js';

const TALL = 1.52, EYES = 1.05, VIEW = 52; // how high the camera looks from, standing and sitting
const LEAN = -.15, SINK = .075; // the sitting pose, leaned back until it rests on the bark
export const WALK = 2.1, RUN = 5.2; // metres a second. The town is 8 minutes from the tree on foot.
const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'run', ShiftRight: 'run' };
const typing = e => [e.target, document.activeElement].some(n => n && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable));

export function createPlayer({ canvas, camera, solid, tall = [], still = { matches: false }, onEdge, onKey, onStep, onFall }) {
  const body = new THREE.Group(); body.rotation.order = 'YXZ';
  const held = new Set(), at = new THREE.Vector3(START[0], groundAt(START[0], -START[1]), -START[1]);
  let avatar = null, yaw = 0, pitch = .16, heading = Math.PI, speed = 0, phase = 0, on = false, drag = null, zoom = 4.6, want = 4.6, walked = 0, bank = 0, rest = null, low = 0, wide = 0;
  const cast = (o, d, far) => { // stop where the camera arm would enter the hill
    for (let t = .4; t <= far; t += .4) if (o.y + d.y * t < groundAt(o.x + d.x * t, o.z + d.z * t) + .32 + (hole && hole.k(o.x + d.x * t, o.z + d.z * t) > .4 ? .45 : 0)) return Math.max(.3, t - .4);
    return Infinity;
  };
  let drop = null, dazed = 0, climb = null, hole = null; // falling, getting your breath back, climbing out, and the hole you are in
  const follow = createFollowCamera({ distance: zoom, height: TALL, follow: 14, cast, capsules: tall });
  const stick = createStick(canvas), stop = () => { held.clear(); stick.still(); drag = null; canvas.classList.remove('dragging'); };
  const listen = [
    [window, 'keydown', e => { const k = KEYS[e.code]; if (on && !typing(e) && !e.isComposing && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && onKey?.(e.code, k)) { e.preventDefault(); if (!k) return; } if (!on || !k || typing(e) || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return; held.add(k); e.preventDefault(); }],
    [window, 'keyup', e => { const k = KEYS[e.code]; if (k) held.delete(k); if (e.key === 'Meta') held.clear(); }], // a Mac never says that a key was let go while Cmd was down
    [window, 'blur', stop],
    [document, 'visibilitychange', () => document.hidden && stop()],
    [canvas, 'pointerdown', e => { if (!on || e.button > 0 || e.ctrlKey) return; if (!rest && !climb && stick.down(e)) { canvas.setPointerCapture(e.pointerId); canvas.focus({ preventScroll: true }); return; } if (drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('dragging'); canvas.focus({ preventScroll: true }); }],
    [canvas, 'pointermove', e => { if (stick.move(e)) return; if (!drag || drag.id !== e.pointerId) return; if (e.pointerType === 'mouse' && !e.buttons) { drag = null; canvas.classList.remove('dragging'); return; } yaw -= (e.clientX - drag.x) * .0045; pitch = clamp(pitch + (e.clientY - drag.y) * .0035, rest ? -1.3 : -.42, 1.1); if (rest?.swing) { rest.swing = null; rest.eyes = true; } drag.x = e.clientX; drag.y = e.clientY; }],
    [canvas, 'pointerup', e => { if (stick.up(e) || drag?.id !== e.pointerId) return; drag = null; canvas.classList.remove('dragging'); }],
    [canvas, 'pointercancel', e => { if (stick.up(e) || drag?.id !== e.pointerId) return; drag = null; canvas.classList.remove('dragging'); }],
    [canvas, 'wheel', e => { if (!on) return; e.preventDefault(); if (rest) { // sitting, the wheel steps back out of your own eyes, and in again
      rest.swing = null; if (rest.eyes && e.deltaY > 0) { rest.eyes = false; want = Math.max(want, 4.6); return; } if (e.deltaY < 0 && want < 2.7) { rest.eyes = true; return; }
    }
      want = clamp(want * Math.exp(e.deltaY * .0012), 2.4, 11); }, { passive: false }],
  ];
  for (const [node, type, run, options] of listen) node.addEventListener(type, run, options);

  function blocked(x, z) {
    if (Math.hypot(x, z) > WALK_LIMIT.radius || -z < WALK_LIMIT.south) return onEdge?.(), true;
    return false;
  }
  // Through your own eyes the view is a little wider, enough to see the blossom overhead.
  function widen(dt, open) {
    const goal = open ? 1 : 0; if (wide === goal) return;
    wide = Math.abs(goal - wide) < .002 ? goal : mix(wide, goal, 1 - Math.exp(-dt * 2.2)); camera.fov = mix(VIEW, VIEW + 9, wide); camera.updateProjectionMatrix();
  }
  // While you sit: ease into the seat, lean back, and later swing the view outward.
  const ease = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
  function settle(dt, time) {
    const { spot, from, swing } = rest; rest.time += dt; let reach = rest.eyes && !rest.up ? .04 : 0;
    if (rest.up) rest.up += dt;
    // Standing up starts from wherever you had got to, even if you had only just begun to sit.
    const start = rest.up ? rest.back : from, near = rest.up ? ease(rest.up / .6) : ease(rest.time / .8), down = rest.up ? rest.back.low * (1 - near) : ease(rest.time / .9), out = spot.bark + (rest.up ? .74 : .36);
    at.x = mix(start.x, spot.out[0] * out, near); at.z = mix(start.z, -.4 + spot.out[1] * out, near); at.y = groundAt(at.x, at.z);
    heading = start.heading + Math.atan2(Math.sin(spot.facing - start.heading), Math.cos(spot.facing - start.heading)) * near;
    body.position.set(at.x, at.y - SINK * down, at.z); body.rotation.set(LEAN * down, heading, 0);
    if (swing && !rest.up) {
      const t = still.matches ? (rest.time > 1.1 ? 1 : 0) : ease((rest.time - 1.5) / 5.4); // with reduced motion it is a cut, not a swing
      yaw = swing.yaw + swing.turn * t; pitch = mix(swing.pitch, -.19, t);
      // Come closer before the trunk is in the way, so the view never jumps.
      reach = mix(mix(swing.from, 1.0, smooth(t, .08, .50)), .04, smooth(t, .48, .72));
      if (t >= 1) { rest.swing = null; rest.eyes = true; if (still.matches) follow.reset(); }
    }
    low = down; avatar?.update(dt, { speed: 0, walkPhase: phase, time, turnBank: 0, grounded: true });
    zoom = mix(zoom, want, 1 - Math.exp(-dt * 8)); follow.setOptions({ distance: reach || zoom, height: mix(TALL, EYES, low) });
    // The view sits where your eyes are, a little out from the bark.
    follow.update({ x: at.x - spot.out[0] * .06 * low, y: at.y, z: at.z - spot.out[1] * .06 * low }, yaw, pitch, dt); follow.apply(camera, body); widen(dt, rest.eyes && !rest.up);
    if (rest.up > .62) { rest = null; low = 0; body.rotation.set(0, heading, 0); pitch = clamp(pitch, -.42, 1.1); follow.setOptions({ capsules: tall, height: TALL, minDistance: .35, wallGap: .25, probeRadius: .2 }); }
  }
  // A footstep sounds when a foot of the walking figure comes down.
  const foot = new THREE.Vector3(), feet = [{ name: 'FootL', up: false }, { name: 'FootR', up: false }];
  function footfalls() {
    const bones = avatar?.bones?.byName, get = n => bones instanceof Map ? bones.get(n) : bones?.[n];
    for (const f of feet) {
      const bone = get(f.name); if (!bone) continue;
      const high = bone.getWorldPosition(foot).y - at.y; f.low = Math.min(high, (f.low ?? high) + .0003); // the lowest it has been lately
      if (high > f.low + .036) f.up = true; else if (f.up && high < f.low + .02) { f.up = false; onStep?.(at.x, at.z, speed > 3); }
    }
  }
  // The ground can fall away under you. You drop with it, get your breath back, and climb a dead root to get out.
  const inPit = () => pits.find(p => p.open && p.k(at.x, at.z) < 1 && at.y < p.floor + 2.6);
  function fall(dt, time) {
    drop.v += 9.81 * dt; at.y -= drop.v * dt; at.x += drop.x * dt; at.z += drop.z * dt;
    drop.t += dt; const p = pits.find(q => q.open && q.k(at.x, at.z) < 1.05); if (p) { drop.k ??= Math.max(.78, p.k(at.x, at.z)); keepIn(p, mix(drop.k, .78, smooth(drop.t, 0, .85))); }
    const g = groundAt(at.x, at.z);
    if (at.y <= g) { const hard = drop.v > 6; at.y = g; drop = null; if (hard) { dazed = 1.5; avatar?.playAction('LandHard', { fadeIn: .05, duration: 1.3 }); onFall?.(); } else avatar?.setEmote(null, { fadeIn: .15 }); }
    speed = 0; pose(dt, time, true);
  }
  function keepIn(p, most = .78) { const k = p.k(at.x, at.z); if (k > most) { const f = 1 - (k - most) / k; at.x = p.x + (at.x - p.x) * f; at.z = p.z + (at.z - p.z) * f; } }
  function scramble(dt, time) {
    // Two steps to the root, then hand over hand, with a pause now and then to breathe.
    climb.time += dt; const pull = .55 + .45 * Math.sin(climb.time * 2.1 - .8) ** 2, speedUp = climb.u > .86 ? .16 : 1 / 15.5; climb.u = Math.min(1, climb.u + dt * speedUp * (climb.u > .86 ? 1 : pull * 1.27));
    const p = climb.pit.climb(climb.u), near = smooth(climb.time, 0, .9); at.x = mix(climb.from.x, p.x, near); at.y = mix(climb.from.y, p.y, near); at.z = mix(climb.from.z, p.z, near);
    heading += Math.atan2(Math.sin(p.facing - heading), Math.cos(p.facing - heading)) * (1 - Math.exp(-dt * 7));
    if (climb.u >= 1) { climb = null; hole = null; at.y = groundAt(at.x, at.z); avatar?.setEmote(null, { fadeIn: .35 }); } speed = 0; pose(dt, time, false);
  }
  function pose(dt, time, air) {
    body.position.copy(at); body.rotation.set(0, heading, 0); avatar?.update(dt, { speed: 0, walkPhase: phase, time, turnBank: 0, grounded: true });
    zoom = mix(zoom, want, 1 - Math.exp(-dt * 8)); follow.setOptions({ distance: zoom, follow: air ? 26 : 14 }); follow.update(at, yaw, pitch, dt); follow.apply(camera, body); widen(dt, false);
  }
  return {
    get falling() { return !!drop; }, get climbing() { return climb ? climb.u : -1; }, get hole() { return hole; },
    /** Close enough to the root that leads out of this hole? */
    get canClimb() { if (!hole || drop || climb || dazed > .3) return false; const p = hole.climb(0); return Math.hypot(p.x - at.x, p.z - at.z) < 2.6; },
    climbOut() { if (!this.canClimb) return false; held.clear(); stick.still(); climb = { pit: hole, u: 0, time: 0, from: { x: at.x, y: at.y, z: at.z } }; avatar?.playAction('ClimbUp', { fadeIn: .4, loop: true, timeScale: .72 }); return true; },
    body, at, follow, stop,
    get yaw() { return yaw; }, get speed() { return speed; }, get walked() { return walked; },
    look(y, p) { yaw = y; if (p !== undefined) pitch = p; },
    place(x, z, facing) { if (rest || drop || climb) { rest = drop = climb = null; low = 0; body.rotation.set(0, heading, 0); avatar?.setEmote(null, { fadeIn: 0 }); follow.setOptions({ capsules: tall, height: TALL, minDistance: .35, wallGap: .25, probeRadius: .2 }); } hole = null; dazed = 0; at.set(x, groundAt(x, z), z); if (facing !== undefined) heading = facing; follow.reset(); },
    enable(v) { on = v; if (!v) stop(); },
    wear(a) { avatar = a; body.add(a.group); a.group.traverse(o => { if (o.isMesh) o.castShadow = !!o.isSkinnedMesh; }); /* the sword is finely made, and its shadow would only fall on your own back */ },
    get resting() { return rest && !rest.up ? rest.time : -1; }, // seconds since you sat down, or -1
    /** Sit down against the trunk at a spot from tree.seatNear. */
    sit(spot) {
      if (rest) return;
      // You see yourself sit down first. Then the view swings round until you look out with your own eyes.
      const out = Math.atan2(-spot.out[0], -spot.out[1]), turn = Math.atan2(Math.sin(out - yaw), Math.cos(out - yaw));
      rest = { spot, time: 0, from: { x: at.x, z: at.z, heading }, swing: { yaw, pitch, turn, from: zoom }, eyes: false, up: 0 };
      held.clear(); stick.still(); speed = 0;
      follow.setOptions({ capsules: [{ ...tall[0], radius: spot.bark + .02 }, ...tall.slice(1)], minDistance: .04, wallGap: .08, probeRadius: .05 });
      avatar?.setEmote('SitGround', { fadeIn: .7 });
    },
    rise() {
      if (!rest || rest.up) return;
      rest.up = 1e-3; rest.back = { x: at.x, z: at.z, heading, low }; rest.swing = null; avatar?.setEmote(null, { fadeIn: .45 });
    },
    update(dt, time) {
      if (rest) return settle(dt, time);
      if (climb) return scramble(dt, time);
      if (drop) return fall(dt, time);
      hole = inPit() ?? null; dazed = Math.max(0, dazed - dt);
      let x = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0), z = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
      const { way } = stick, running = held.has('run') || way.run, much = x || z ? 1 : way.much; if (!x && !z) { x = way.x; z = way.z; }
      const moving = on && (x || z) && dazed < .25, goal = moving ? (running ? RUN : WALK * much) : 0;
      speed = mix(speed, goal, 1 - Math.exp(-dt * (goal ? 6 : 9))); if (speed < .02) speed = 0;
      let turn = 0;
      if (moving) {
        const aim = Math.atan2(x, z) + yaw, gap = Math.atan2(Math.sin(aim - heading), Math.cos(aim - heading));
        turn = gap * (1 - Math.exp(-dt * 9)); heading += turn;
      }
      bank = mix(bank, clamp(turn / Math.max(dt, .001) * .05, -.2, .2), 1 - Math.exp(-dt * 6));
      if (speed) {
        const slope = groundAt(at.x + Math.sin(heading), at.z + Math.cos(heading)) - at.y, pace = speed * (1 - clamp(slope, -.1, .45) * .55) * dt;
        let nx = at.x + Math.sin(heading) * pace, nz = at.z + Math.cos(heading) * pace;
        for (const s of solid) { if (s.floor && s.y > at.y + 2.2) continue; /* a goat on the branch overhead */ const dx = nx - s.x, dz = nz - s.z, d = Math.hypot(dx, dz), gap = s.r + .3; if (d < gap && d > .001) { nx = s.x + dx / d * gap; nz = s.z + dz / d * gap; } }
        if (!hole && !running) for (const p of pits) if (p.open && p.k(at.x, at.z) >= 1) { // you stop at the edge, unless you run
          const k = p.k(nx, nz), lip = 1 + .38 / p.r; if (k < lip) { nx = p.x + (nx - p.x) * lip / k; nz = p.z + (nz - p.z) * lip / k; }
        }
        if (!blocked(nx, nz)) { walked += Math.hypot(nx - at.x, nz - at.z); at.x = nx; at.z = nz; } else speed = 0;
      }
      if (hole) keepIn(hole);
      const under = groundAt(at.x, at.z);
      if (at.y - under > .8) { drop = { v: 0, t: 0, x: Math.sin(heading) * speed * .8, z: Math.cos(heading) * speed * .8 }; hole = null; avatar?.playAction('FallLoop', { fadeIn: .18, loop: true }); return fall(dt, time); }
      at.y = under;
      phase += speed * dt * 2.4;
      body.position.copy(at); body.rotation.set(0, heading, 0);
      // The shared character reads speed as a share of a full sprint.
      avatar?.update(dt, { speed: speed < .05 ? 0 : speed < 3 ? .16 + speed * .12 : .5 + (speed - 3) * .14, walkPhase: phase, time, turnBank: bank, grounded: true });
      if (speed > .4) footfalls();
      zoom = mix(zoom, want, 1 - Math.exp(-dt * 8)); follow.setOptions({ distance: zoom, follow: 14 });
      follow.update(at, yaw, pitch, dt); follow.apply(camera, body); widen(dt, false);
    },
    dispose() { for (const [node, type, run, options] of listen) node.removeEventListener(type, run, options); avatar?.dispose(); },
  };
}
