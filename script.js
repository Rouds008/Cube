class Cube {
  constructor(game) {
    this.game = game;
    this.holder = new THREE.Object3D();   // view rotation (drag)
    this.object = new THREE.Object3D();   // cubies live here
    this.pivot = new THREE.Object3D();    // temp layer rotation
    this.holder.add(this.object);
    this.object.add(this.pivot);
    this.game.scene.add(this.holder);
    this.holder.rotation.set(0.5, -0.7, 0);

    this.cubies = [];
    this.queue = [];
    this.current = null;
    const colors = { px: 0xd62828, nx: 0xff7b00, py: 0xffffff, ny: 0xffd60a, pz: 0x2fb344, nz: 0x1d70d6 };
    const body = new THREE.MeshLambertMaterial({ color: 0x111111 });
    const bodyGeo = new THREE.BoxGeometry(0.97, 0.97, 0.97);
    const stickerGeo = new THREE.PlaneGeometry(0.82, 0.82);
    const faces = [
      ['px', [1, 0, 0], [0, Math.PI / 2, 0]], ['nx', [-1, 0, 0], [0, -Math.PI / 2, 0]],
      ['py', [0, 1, 0], [-Math.PI / 2, 0, 0]], ['ny', [0, -1, 0], [Math.PI / 2, 0, 0]],
      ['pz', [0, 0, 1], [0, 0, 0]], ['nz', [0, 0, -1], [0, Math.PI, 0]]
    ];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const c = new THREE.Mesh(bodyGeo, body);
      c.position.set(x, y, z);
      const p = { x, y, z };
      faces.forEach(([k, n, r]) => {
        if (n[0] !== 0 && n[0] !== p.x) return;
        if (n[1] !== 0 && n[1] !== p.y) return;
        if (n[2] !== 0 && n[2] !== p.z) return;
        const s = new THREE.Mesh(stickerGeo, new THREE.MeshLambertMaterial({ color: colors[k] }));
        s.position.set(n[0] * 0.49, n[1] * 0.49, n[2] * 0.49);
        s.rotation.set(...r);
        s.userData.sticker = true;
        c.add(s);
      });
      this.object.add(c);
      this.cubies.push(c);
    }
  }

  // axis: 'x'|'y'|'z', index: -1|1, dir: 1|-1, duration in ms
  turn(axis, index, dir, duration = 250, done) {
    this.queue.push({ axis, index, dir, duration, done });
  }

  get busy() { return this.current !== null || this.queue.length > 0; }

  update(now) {
    if (!this.current && this.queue.length) {
      const m = this.queue.shift();
      m.start = now;
      m.layer = this.cubies.filter(c => Math.round(c.position[m.axis]) === m.index);
      this.pivot.rotation.set(0, 0, 0);
      m.layer.forEach(c => this.pivot.attach(c));
      this.current = m;
    }
    const m = this.current;
    if (!m) return;
    const t = Math.min((now - m.start) / m.duration, 1);
    const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const sign = m.index > 0 ? -1 : 1;
    this.pivot.rotation[m.axis] = sign * m.dir * e * Math.PI / 2;
    if (t === 1) {
      m.layer.forEach(c => {
        this.object.attach(c);
        c.position.set(Math.round(c.position.x), Math.round(c.position.y), Math.round(c.position.z));
        c.quaternion.normalize();
      });
      this.pivot.rotation.set(0, 0, 0);
      this.current = null;
      if (m.done) m.done();
    }
  }

  isSolved() {
    const seen = {}, v = new THREE.Vector3();
    for (const c of this.cubies) for (const s of c.children) {
      s.getWorldDirection(v);
      const k = v.toArray().map(n => Math.round(n)).join(',');
      const col = s.material.color.getHex();
      if (seen[k] === undefined) seen[k] = col;
      else if (seen[k] !== col) return false;
    }
    return true;
  }
}

class Game {
  constructor() {
    this.stage = document.getElementById('stage');
    this.timerEl = document.getElementById('timer');
    this.statusEl = document.getElementById('status');
    this.startBtn = document.getElementById('startBtn');
    this.state = 'idle'; // idle | scrambling | playing | solved

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.camera.position.set(0, 0, 11);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.stage.appendChild(this.renderer.domElement);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const dl = new THREE.DirectionalLight(0xffffff, 0.6);
    dl.position.set(5, 8, 7);
    this.scene.add(dl);

    this.cube = new Cube(this);
    this.buildControls();
    this.bindDrag();
    this.startBtn.onclick = () => this.start();
    addEventListener('resize', () => this.resize());
    addEventListener('keydown', e => this.onKey(e));
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  static MOVES = {
    U: ['y', 1], D: ['y', -1], R: ['x', 1], L: ['x', -1], F: ['z', 1], B: ['z', -1]
  };

  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  buildControls() {
    const box = document.getElementById('controls');
    ['U', 'D', 'L', 'R', 'F', 'B'].forEach(k => {
      const b = document.createElement('button'); b.textContent = k;
      b.onclick = () => this.playerMove(k, 1); box.appendChild(b);
    });
    ['U', 'D', 'L', 'R', 'F', 'B'].forEach(k => {
      const b = document.createElement('button'); b.textContent = k + "'";
      b.onclick = () => this.playerMove(k, -1); box.appendChild(b);
    });
  }

  onKey(e) {
    const k = e.key.toUpperCase();
    if (Game.MOVES[k]) this.playerMove(k, e.shiftKey ? -1 : 1);
  }

  playerMove(k, dir) {
    if (this.state !== 'playing') return;
    const [axis, idx] = Game.MOVES[k];
    this.cube.turn(axis, idx, dir, 200, () => {
      if (!this.cube.busy && this.cube.isSolved()) this.finish();
    });
  }

  bindDrag() {
    let drag = false, lx = 0, ly = 0;
    this.stage.addEventListener('pointerdown', e => { drag = true; lx = e.clientX; ly = e.clientY; this.stage.setPointerCapture(e.pointerId); });
    this.stage.addEventListener('pointerup', () => drag = false);
    this.stage.addEventListener('pointermove', e => {
      if (!drag) return;
      const r = this.cube.holder.rotation;
      r.y += (e.clientX - lx) * 0.01;
      r.x = Math.max(-1.4, Math.min(1.4, r.x + (e.clientY - ly) * 0.01));
      lx = e.clientX; ly = e.clientY;
    });
  }

  start() {
    if (this.state === 'scrambling') return;
    this.state = 'scrambling';
    this.startBtn.disabled = true;
    this.timerEl.textContent = '00:00.00';
    this.statusEl.textContent = 'Scrambling...';
    // random scramble, never the same layer twice in a row
    let last = '';
    const keys = Object.keys(Game.MOVES);
    for (let i = 0; i < 22; i++) {
      let k; do { k = keys[Math.floor(Math.random() * keys.length)]; } while (k === last);
      last = k;
      const [axis, idx] = Game.MOVES[k];
      const isLast = i === 21;
      this.cube.turn(axis, idx, Math.random() < .5 ? 1 : -1, 130, isLast ? () => this.beginPlay() : null);
    }
  }

  beginPlay() {
    this.state = 'playing';
    this.t0 = performance.now();
    this.statusEl.textContent = 'Solve it! (keys U D L R F B, Shift = reverse)';
  }

  finish() {
    this.state = 'solved';
    this.statusEl.textContent = 'Solved! 🎉';
    this.startBtn.disabled = false;
    this.startBtn.textContent = 'Play again';
  }

  fmt(ms) {
    const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), cs = Math.floor(ms % 1000 / 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  loop(now) {
    this.cube.update(now);
    if (this.state === 'playing') this.timerEl.textContent = this.fmt(now - this.t0);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  }
}

new Game();