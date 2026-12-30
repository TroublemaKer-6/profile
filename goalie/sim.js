// The goalkeeper, live: MuJoCo physics and the trained policy, both running in the page.
// The policy is a small MLP (82 inputs, 22 joint targets); its weights are in policy.bin.
// Nothing here draws: it only steps the simulation and reports where every body is.

export function createSim(mujoco, xml, cfg, weights) {
  const model = mujoco.MjModel.from_xml_string(xml);
  const data = new mujoco.MjData(model);

  // ---- policy: normalise, three ELU layers, one linear layer
  let offset = 0;
  const take = (n) => { const part = weights.subarray(offset, offset + n); offset += n; return part; };
  const mean = take(cfg.obs), std = take(cfg.obs);
  const layers = cfg.layers.map(([nin, nout]) => ({ nin, nout, w: take(nin * nout), b: take(nout) }));
  const buffers = layers.map((layer) => new Float64Array(layer.nout));
  const obs = new Float64Array(cfg.obs);
  const normalised = new Float64Array(cfg.obs);
  let lastAction = new Float64Array(22);

  function act() {
    for (let i = 0; i < cfg.obs; i++) normalised[i] = (obs[i] - mean[i]) / std[i];
    let input = normalised;
    layers.forEach((layer, k) => {
      const out = buffers[k], last = k === layers.length - 1;
      for (let r = 0; r < layer.nout; r++) {
        let sum = layer.b[r];
        const row = r * layer.nin;
        for (let c = 0; c < layer.nin; c++) sum += layer.w[row + c] * input[c];
        out[r] = last || sum > 0 ? sum : Math.expm1(sum);
      }
      input = out;
    });
    return input;
  }

  // Rotate a world vector into the robot's heading frame (yaw only).
  function toHeading(yaw, x, y) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return [c * x + s * y, -s * x + c * y];
  }

  function observe() {
    const { xpos, xquat, xmat, qpos, qvel, sensordata } = data;
    const r = cfg.root, b = cfg.ball;
    const w = xquat[4 * r], x = xquat[4 * r + 1], y = xquat[4 * r + 2], z = xquat[4 * r + 3];
    const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
    let k = 0;
    for (let i = 0; i < 3; i++) obs[k++] = sensordata[cfg.gyro_adr + i];
    for (let i = 0; i < 3; i++) obs[k++] = -xmat[9 * r + 6 + i];          // gravity direction in the body frame
    for (let i = 0; i < 22; i++) obs[k++] = qpos[cfg.qadr[i]] - cfg.default_q[i];
    for (let i = 0; i < 22; i++) obs[k++] = qvel[cfg.vadr[i]];
    for (let i = 0; i < 22; i++) obs[k++] = lastAction[i];
    const clip = (v) => Math.max(-10, Math.min(10, v));
    const [bx, by] = toHeading(yaw, xpos[3 * b] - xpos[3 * r], xpos[3 * b + 1] - xpos[3 * r + 1]);
    obs[k++] = clip(bx); obs[k++] = clip(by); obs[k++] = clip(xpos[3 * b + 2] - xpos[3 * r + 2]);
    const [vx, vy] = toHeading(yaw, qvel[cfg.ball_v], qvel[cfg.ball_v + 1]);
    obs[k++] = clip(vx); obs[k++] = clip(vy); obs[k++] = clip(qvel[cfg.ball_v + 2]);
    const [gx, gy] = toHeading(yaw, cfg.goal_line_x - xpos[3 * r], -xpos[3 * r + 1]);
    obs[k++] = gx; obs[k++] = gy; obs[k++] = Math.cos(yaw); obs[k++] = Math.sin(yaw);
  }

  function resetRobot() {
    mujoco.mj_resetData(model, data);
    const { qpos, ctrl, mocap_pos, mocap_quat } = data;
    qpos.set([0, 0, cfg.root_height, 1, 0, 0, 0], cfg.root_q);
    for (let i = 0; i < 22; i++) { qpos[cfg.qadr[i]] = cfg.default_q[i]; ctrl[cfg.ctrl_idx[i]] = cfg.default_q[i]; }
    mocap_pos.set(cfg.mocap_pos.flat()); mocap_quat.set(cfg.mocap_quat.flat());
    lastAction = new Float64Array(22);
    // park the ball out of the way, in front of the goal
    qpos.set([cfg.goal_line_x + 3.5, 0, cfg.ball_radius, 1, 0, 0, 0], cfg.ball_q);
    mujoco.mj_forward(model, data);
  }

  // Put the ball at `from` and send it with velocity `vel` (world frame, metres and m/s).
  function shoot(from, vel, spin = [0, 0, 0]) {
    const { qpos, qvel } = data;
    qpos.set([from[0], from[1], from[2], 1, 0, 0, 0], cfg.ball_q);
    qvel.set([vel[0], vel[1], vel[2], spin[0], spin[1], spin[2]], cfg.ball_v);
    mujoco.mj_forward(model, data);
  }

  // One control step: the policy picks joint targets, then physics runs for 20 ms.
  function step() {
    observe();
    const action = act();
    const { ctrl } = data;
    for (let i = 0; i < 22; i++) { lastAction[i] = action[i]; ctrl[cfg.ctrl_idx[i]] = cfg.default_q[i] + cfg.scale[i] * action[i]; }
    for (let i = 0; i < cfg.decimation; i++) mujoco.mj_step(model, data);
  }

  const position = (body) => { const p = data.xpos; return [p[3 * body], p[3 * body + 1], p[3 * body + 2]]; };

  return {
    model, data, cfg, step, shoot, resetRobot, position,
    get time() { return data.time; },
    get lastObs() { return obs; },
    get lastAction() { return lastAction; },
    // angle between the body's up axis and the world's, in radians
    tilt() { return Math.acos(Math.max(-1, Math.min(1, data.xmat[9 * cfg.root + 8]))); },
    ballVelocity() { const v = data.qvel; return [v[cfg.ball_v], v[cfg.ball_v + 1], v[cfg.ball_v + 2]]; },
  };
}
