// Click-to-shoot: swaps the looping replay for a live simulation once MuJoCo has loaded.
// The viewer (viewer.js) keeps drawing; this file only feeds it frames. See sim.js for the physics and the policy.
import * as THREE from 'three';
import { createSim } from './sim.js';
import { fetchBytes } from './progress.js';

const viewer = window.nusimViewer;
const hud = document.getElementById('hud');
const FIELD_GOAL_X = -4.5;            // the keeper's goal line on the drawn field
const STEP = 0.02;                    // one control step, in seconds
const say = (text) => { hud.textContent = text; hud.hidden = !text; };

async function start() {
  const onProgress = (event) => say(`Loading the live keeper… ${Math.min(99, Math.floor((100 * event.detail.loaded) / event.detail.total))}%`);
  window.addEventListener('load-progress', onProgress);
  const [{ default: loadMujoco }, xml, cfg, bin, wasm] = await Promise.all([
    import('./vendor/mujoco.js'),
    fetch('model.xml').then((r) => r.text()),
    fetch('config.json').then((r) => r.json()),
    fetchBytes('policy.bin', 838888),
    fetchBytes('vendor/mujoco.wasm', 10117577),
  ]);
  window.removeEventListener('load-progress', onProgress);
  const mujoco = await loadMujoco({ wasmBinary: new Uint8Array(wasm) });
  const sim = createSim(mujoco, xml, cfg, new Float32Array(bin));
  sim.resetRobot();
  while (!viewer.frames.length) await new Promise((resolve) => setTimeout(resolve, 100)); // the replay brings the scene
  viewer.startLive();

  const R = cfg.ball_radius, LINE = cfg.goal_line_x, HALF = cfg.goal_width / 2, BAR = cfg.goal_height;
  const count = cfg.nbody + 1;        // every simulated body, plus the copy of the goal at the far end
  let clock = 0, saved = 0, goals = 0, shot = null, lastUser = -100, lastShot = -100, down = 0, away = 0;
  const tally = () => say(`Click to shoot  ·  saved ${saved}  ·  goals ${goals}`);
  tally();

  function pushFrame() {
    const { xpos, xquat } = sim.data;
    const buffer = new ArrayBuffer(24 + count * 28), view = new DataView(buffer), poses = new Float32Array(buffer, 24);
    view.setUint32(0, 1, true); view.setUint32(4, 1, true); view.setFloat64(8, clock, true); view.setUint32(16, count, true);
    const g = cfg.goal, shift = FIELD_GOAL_X - xpos[3 * g];
    for (let b = 0; b < cfg.nbody; b++) {
      poses[7 * b] = xpos[3 * b] + (b ? shift : 0); poses[7 * b + 1] = xpos[3 * b + 1]; poses[7 * b + 2] = xpos[3 * b + 2];
      for (let k = 0; k < 4; k++) poses[7 * b + 3 + k] = xquat[4 * b + k];
    }
    const o = 7 * cfg.nbody;          // far goal: the near one, turned half a circle about the vertical axis
    poses.set([-(xpos[3 * g] + shift), -xpos[3 * g + 1], xpos[3 * g + 2], -xquat[4 * g + 3], -xquat[4 * g + 2], xquat[4 * g + 1], xquat[4 * g]], o);
    viewer.push(buffer);
  }

  // Send the ball from `from` to cross the goal line at (aimY, aimZ), at about `speed` m/s along the ground.
  function fire(from, aimY, aimZ, speed, byUser) {
    const dx = LINE - from[0], dy = aimY - from[1], flat = Math.hypot(dx, dy), time = flat / speed;
    const vx = dx / time, vy = dy / time;
    const lofted = aimZ > R + 0.12;
    const vz = lofted ? (aimZ - R) / time + 0.5 * 9.81 * time : 0;
    const spin = lofted ? [0, 0, 0] : [-vy / R, vx / R, 0];       // a rolling ball
    if (shot && shot.open) settle(false);
    sim.shoot([from[0], from[1], R], [vx, vy, vz], spin);
    shot = { at: clock, open: true, onTarget: Math.abs(aimY) < HALF - R && aimZ < BAR - R };
    lastShot = clock;
    if (byUser) lastUser = clock;
  }

  function settle(goal) {
    if (goal) goals++; else if (shot.onTarget) saved++;
    shot.open = false;
    tally();
  }

  const random = (a, b) => a + Math.random() * (b - a);
  function randomShot() {
    const lofted = Math.random() < 0.4;
    fire([LINE + random(3, 5), random(-1.5, 1.5), R], random(-0.8, 0.8), lofted ? random(0.3, 1.0) : R, random(3, 4.5), false);
  }

  function control() {
    sim.step();
    clock += STEP;
    const ball = sim.position(cfg.ball), root = sim.position(cfg.root);
    if (shot && shot.open) {
      if (ball[0] < LINE - R && Math.abs(ball[1]) < HALF && ball[2] < BAR) settle(true);
      else if (clock - shot.at > 3) settle(false);
    }
    // a keeper that has fallen, or wandered off, gets put back on its feet after a moment
    down = sim.tilt() > 1.1 ? down + 1 : 0;
    away = Math.hypot(root[0], root[1]) > 2.2 ? away + 1 : 0;
    if (down > 60 || away > 150) {
      if (shot && shot.open) settle(false);
      sim.resetRobot(); down = 0; away = 0;
    }
    if (clock - lastUser > 6 && clock - lastShot > 3.5) randomShot();   // keep it busy when nobody is shooting
  }

  // ---- click to shoot at the point under the pointer
  const canvas = document.getElementById('view');
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.1, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, depthTest: false }));
  marker.rotation.y = Math.PI / 2; marker.renderOrder = 20; marker.visible = false;
  viewer.scene.add(marker);
  let markerUntil = 0;

  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), hit = new THREE.Vector3();
  const goalPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -FIELD_GOAL_X);
  let press = null;
  canvas.addEventListener('pointerdown', (event) => { press = { x: event.clientX, y: event.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (event) => {
    if (!press || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6 || performance.now() - press.t > 500) return; // a drag turns the camera
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(pointer, viewer.camera);
    let aimY = random(-0.7, 0.7), aimZ = random(0.2, 0.9);
    if (ray.ray.intersectPlane(goalPlane, hit)) { aimY = THREE.MathUtils.clamp(hit.y, -1.5, 1.5); aimZ = THREE.MathUtils.clamp(hit.z, R, 1.5); }
    marker.position.set(FIELD_GOAL_X, aimY, aimZ); marker.visible = true; markerUntil = performance.now() + 1200;
    fire([LINE + 3.6, random(-0.6, 0.6), R], aimY, aimZ, 4.5, true);
  });

  // ---- keep the simulation in step with the clock on the wall
  let last = performance.now(), owed = 0;
  function loop(now) {
    owed += Math.min((now - last) / 1000, 0.1); last = now;
    let steps = 0;
    while (owed >= STEP && steps < 4) { control(); pushFrame(); owed -= STEP; steps++; }
    if (steps === 4) owed = 0;
    if (marker.visible) {
      marker.material.opacity = Math.max(0, (markerUntil - now) / 1200);
      if (now > markerUntil) marker.visible = false;
    }
    requestAnimationFrame(loop);
  }
  pushFrame();
  requestAnimationFrame(loop);
  window.goalieLive = { sim, fire, state: () => ({ clock, saved, goals }) };   // for the console and automated checks
}

start().catch((error) => { console.warn('Live keeper unavailable, the replay keeps playing.', error); say(''); });
