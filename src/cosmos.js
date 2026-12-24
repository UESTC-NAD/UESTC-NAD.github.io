/**
 * LUMEN — living night-sky backdrop.
 * A lightweight, dependency-free Canvas 2D starfield with soft nebula masses,
 * slow parallax drift, occasional shooting stars and three brightness moods.
 */
export function createCosmos(canvas, options = {}) {
  const noop = () => {};
  if (!canvas) return { start: noop, stop: noop, resize: noop, setMode: noop, burst: noop, dispose: noop };
  const ctx = canvas.getContext('2d');
  if (!ctx) return { start: noop, stop: noop, resize: noop, setMode: noop, burst: noop, dispose: noop };

  const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MODES = {
    hero: { bright: 1, speed: 1 },
    game: { bright: 0.52, speed: 0.55 },
    quiet: { bright: 0.22, speed: 0.18 },
  };
  const STAR_COLORS = ['#f7f3e8', '#dfe8ff', '#bcd4ff', '#ffe5b5', '#ffd6c4', '#cfd8ff', '#fff8dc'];

  let width = 0, height = 0, dpr = 1;
  let scene = null;
  let stars = [];
  let dust = [];
  let running = false;
  let raf = 0;
  let last = 0;
  let elapsed = 0;
  let mode = options.mode || 'hero';
  let curBright = MODES[mode]?.bright ?? 1;
  let curSpeed = MODES[mode]?.speed ?? 1;
  let nextShoot = 5000 + Math.random() * 6000;
  let shooting = null;
  let burstStart = -1e9;
  let resizeObs = null;

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a += 0x6d2b79f5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildScene() {
    scene = document.createElement('canvas');
    scene.width = Math.max(1, canvas.width);
    scene.height = Math.max(1, canvas.height);
    const c = scene.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    const base = c.createLinearGradient(0, 0, width * 0.25, height);
    base.addColorStop(0, '#02050d');
    base.addColorStop(0.42, '#071225');
    base.addColorStop(0.78, '#08152b');
    base.addColorStop(1, '#050b17');
    c.fillStyle = base;
    c.fillRect(0, 0, width, height);

    // Broad nebula clouds: violet on the left, sea-green on the right, a breath of amber low.
    const cloud = (nx, ny, rx, ry, rotation, color, alpha) => {
      c.save();
      c.translate(width * nx, height * ny);
      c.rotate(rotation);
      c.scale(1, ry / rx);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, width * rx);
      g.addColorStop(0, color);
      g.addColorStop(0.42, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = alpha;
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, width * rx, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };
    cloud(0.16, 0.28, 0.5, 0.34, -0.35, 'rgba(94,74,178,1)', 0.2);
    cloud(0.84, 0.4, 0.46, 0.3, 0.3, 'rgba(30,130,155,1)', 0.16);
    cloud(0.96, 0.1, 0.34, 0.22, 0, 'rgba(50,90,180,1)', 0.13);
    cloud(0.55, 0.98, 0.62, 0.22, 0, 'rgba(180,120,58,1)', 0.12);
    cloud(0.06, 0.92, 0.3, 0.2, -0.2, 'rgba(40,70,140,1)', 0.12);

    // Milky Way: a very soft diagonal band.
    c.save();
    c.translate(width * 0.5, height * 0.48);
    c.rotate(-0.52);
    const bandW = Math.max(width, height) * 0.26;
    const band = c.createLinearGradient(0, -bandW, 0, bandW);
    band.addColorStop(0, 'rgba(120,150,220,0)');
    band.addColorStop(0.36, 'rgba(130,160,225,0.035)');
    band.addColorStop(0.5, 'rgba(190,205,255,0.065)');
    band.addColorStop(0.64, 'rgba(130,160,225,0.035)');
    band.addColorStop(1, 'rgba(120,150,220,0)');
    c.fillStyle = band;
    c.fillRect(-Math.max(width, height) * 1.2, -bandW, Math.max(width, height) * 2.4, bandW * 2);
    c.restore();
  }

  function buildStars() {
    const rand = rng(9173);
    const area = width * height;
    const count = Math.round(Math.min(360, Math.max(150, area / 5200)));
    stars = [];
    for (let i = 0; i < count; i++) {
      const layer = Math.pow(rand(), 2.2); // 0 = far, 1 = near
      const inBand = rand() < 0.34;
      let nx, ny;
      if (inBand) {
        // sample around the diagonal band from bottom-left to top-right
        const u = rand();
        const cx = 0.5, cy = 0.48;
        const dx = Math.cos(-0.52), dy = Math.sin(-0.52);
        const offset = (rand() - 0.5) * 0.34 + (rand() - 0.5) * 0.1;
        nx = cx + dx * (u - 0.5) * 1.35 - dy * offset;
        ny = cy + dy * (u - 0.5) * 1.35 + dx * offset;
      } else {
        nx = rand(); ny = rand();
      }
      const bright = rand() < 0.075;
      stars.push({
        nx, ny, layer,
        size: bright ? 1.25 + rand() * 1.25 : 0.28 + Math.pow(rand(), 2.6) * 0.82 + layer * 0.35,
        alpha: bright ? 0.8 + rand() * 0.2 : 0.28 + rand() * 0.55,
        color: STAR_COLORS[Math.floor(rand() * STAR_COLORS.length)],
        phase: rand() * Math.PI * 2,
        twinkle: 0.35 + rand() * 1.3,
        bright,
        cross: bright && rand() < 0.5,
        speed: 2.2 + layer * 7.5,
      });
    }
    stars.sort((a, b) => a.layer - b.layer);

    dust = [];
    const dustCount = Math.round(Math.min(28, Math.max(11, width / 70)));
    for (let i = 0; i < dustCount; i++) {
      dust.push({
        nx: rand(), ny: 0.48 + rand() * 0.52,
        size: 0.7 + rand() * 1.5,
        alpha: 0.06 + rand() * 0.14,
        phase: rand() * Math.PI * 2,
        sway: 0.008 + rand() * 0.022,
        rate: 0.12 + rand() * 0.22,
      });
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight || 1));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === width && h === height && canvas.width === Math.round(w * dpr)) return;
    width = w; height = h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    buildScene();
    buildStars();
  }

  function spawnShootingStar(now) {
    const fromLeft = Math.random() < 0.55;
    shooting = {
      x: fromLeft ? width * (0.05 + Math.random() * 0.4) : width * (0.55 + Math.random() * 0.4),
      y: height * (0.04 + Math.random() * 0.36),
      vx: fromLeft ? 420 + Math.random() * 220 : -(420 + Math.random() * 220),
      vy: 160 + Math.random() * 120,
      age: 0,
      life: 0.75 + Math.random() * 0.45,
      length: 120 + Math.random() * 100,
    };
    nextShoot = now + 9000 + Math.random() * 10000;
  }

  function drawShootingStar() {
    if (!shooting) return;
    const s = shooting;
    const k = s.age / s.life;
    const fade = Math.sin(Math.PI * Math.min(1, k));
    if (fade <= 0) return;
    const len = Math.hypot(s.vx, s.vy) || 1;
    const ux = s.vx / len, uy = s.vy / len;
    const tx = s.x - ux * s.length;
    const ty = s.y - uy * s.length;
    const g = ctx.createLinearGradient(s.x, s.y, tx, ty);
    g.addColorStop(0, `rgba(255,248,230,${0.9 * fade})`);
    g.addColorStop(0.25, `rgba(210,228,255,${0.4 * fade})`);
    g.addColorStop(1, 'rgba(190,215,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,250,238,${0.95 * fade})`;
    ctx.shadowColor = 'rgba(200,225,255,0.9)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function draw(now) {
    if (!width || !height || !scene) return;
    const dt = Math.min(50, last ? now - last : 16);
    last = now;
    elapsed += dt;

    const target = MODES[mode] || MODES.hero;
    const ease = 1 - Math.exp(-dt / 520);
    curBright += (target.bright - curBright) * ease;
    curSpeed += (target.speed - curSpeed) * ease;

    const t = elapsed / 1000;
    const burst = Math.max(0, 1 - (now - burstStart) / 1900);
    const boost = burst * burst * 0.35;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = Math.min(1, curBright + boost * 0.45);
    ctx.drawImage(scene, 0, 0, width, height);

    // Stars, twinkling and drifting at different rates.
    for (const s of stars) {
      const drift = ((t * s.speed * curSpeed * (reducedMotion ? 0.08 : 1)) / width);
      const nx = ((s.nx + drift) % 1 + 1) % 1;
      const x = nx * width;
      const y = s.ny * height;
      const tw = 0.72 + 0.28 * Math.sin(t * s.twinkle + s.phase);
      const a = Math.min(1, s.alpha * tw * (0.78 + curBright * 0.36 + boost));
      if (a <= 0.015) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = s.color;
      if (s.bright) {
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 7 + s.size * 2;
        ctx.beginPath();
        ctx.arc(x, y, s.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (s.cross) {
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 0.7;
          ctx.globalAlpha = a * 0.55;
          const r = s.size * 3.4;
          ctx.beginPath();
          ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
          ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.arc(x, y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Dust motes drifting through the lower air.
    ctx.shadowBlur = 0;
    for (const d of dust) {
      const x = (d.nx + Math.sin(t * d.rate + d.phase) * d.sway) * width;
      const y = d.ny * height + Math.cos(t * d.rate * 0.7 + d.phase) * 8 * curSpeed;
      const a = d.alpha * (0.65 + 0.35 * Math.sin(t * d.rate * 1.8 + d.phase * 2)) * (0.6 + curBright * 0.5);
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = '#dbe8ff';
      ctx.beginPath();
      ctx.arc(x, y, d.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shooting star.
    if (!reducedMotion && curSpeed > 0.35) {
      if (!shooting && now > nextShoot) spawnShootingStar(now);
      if (shooting) {
        shooting.age += dt / 1000;
        shooting.x += shooting.vx * dt / 1000;
        shooting.y += shooting.vy * dt / 1000;
        if (shooting.age >= shooting.life) shooting = null;
        else drawShootingStar();
      }
    } else {
      shooting = null;
    }
    ctx.globalAlpha = 1;
  }

  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    draw(now);
  }

  function start() {
    if (running) return;
    running = true;
    last = 0;
    resize();
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function onVisibility() {
    if (!document.hidden) last = 0;
  }
  function onResize() { resize(); }

  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(() => resize());
    resizeObs.observe(canvas);
  }
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    start,
    stop,
    resize,
    setMode(next) { if (MODES[next]) mode = next; },
    burst() { burstStart = performance.now(); },
    dispose() {
      stop();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      if (resizeObs) resizeObs.disconnect();
      scene = null;
      stars = [];
      dust = [];
    },
  };
}
