// oppi · el personaje animado, el mismo dibujo y los mismos movimientos que la app
// (lib/widgets/oppi/oppi_character.dart). Llega, encaja el punto, abre los ojos
// y después parpadea y flota. Al pasar el mouse se pone feliz.
(() => {
  const canvases = document.querySelectorAll('canvas[data-oppi-character]');
  if (!canvases.length) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Curvas de Flutter
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeOut = (t) => 1 - Math.pow(1 - t, 2.2);
  const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
  const bounceOut = (t) => {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
    if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
    return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
  };
  const seg = (t, a, b, c = (x) => x) => c(Math.min(1, Math.max(0, (t - a) / (b - a))));
  const lerp = (a, b, t) => a + (b - a) * t;
  const blink = (t, at) => {
    if (t < at || t > at + 0.05) return 1;
    return 0.1 + 0.9 * Math.min(1, Math.abs(t - (at + 0.025)) / 0.025);
  };

  const base = () => ({ spread: 1, nodeScale: 1, nodeAlpha: 1, join: 1, dotY: 0, dotScale: 1, dotAlpha: 1, eyeOpen: 1, happy: 0, glow: 0 });

  const poses = {
    splash: (t) => {
      const arrive = seg(t, 0, 0.45, easeOutCubic);
      const fall = seg(t, 0.5, 0.8, bounceOut);
      const open = seg(t, 0.8, 0.86, easeOut);
      return { ...base(), spread: lerp(2.6, 1, arrive), nodeScale: lerp(0.5, 1, arrive), nodeAlpha: seg(t, 0, 0.2),
        join: seg(t, 0.4, 0.58, easeOut), dotY: lerp(-120, 0, fall), dotAlpha: seg(t, 0.5, 0.56),
        eyeOpen: (0.1 + 0.9 * open) * blink(t, 0.92) };
    },
    reposo: (t) => ({ ...base(), eyeOpen: blink(t, 0.9) }),
    encaja: (t) => {
      const rise = seg(t, 0.15, 0.55, easeOutBack);
      const settle = seg(t, 0.5, 0.62);
      return { ...base(), dotY: lerp(18, -26, rise), dotScale: 1 + 0.08 * Math.sin(Math.PI * settle) + 0.03 * settle,
        happy: seg(t, 0.55, 0.68, easeOut), glow: seg(t, 0.55, 0.72) - 0.45 * seg(t, 0.72, 1, easeOut) };
    },
  };
  // Después de encajar, el punto vuelve a su lugar
  poses.vuelve = (t) => {
    const k = easeOutCubic(t);
    return { ...base(), dotY: lerp(-26, 0, k), dotScale: lerp(1.03, 1, k), happy: 1 - seg(t, 0.4, 1, easeOut) };
  };
  const durations = { splash: 1800, reposo: 4000, encaja: 1600, vuelve: 700 };

  // El símbolo unido: los tres nodos de radio 20 y sus cuellos
  const mark = new Path2D('M-20 0 A20 20 0 0 1 20 0 A20 20 0 1 0 40 -20 A20 20 0 0 1 20 -40 A20 20 0 0 0 0 -60 A20 20 0 0 0 -20 -40 A20 20 0 0 1 -40 -20 A20 20 0 1 0 -20 0 Z');
  const nodes = [[-40, 0], [0, -40], [40, 0]];

  function draw(ctx, w, p, float, colors) {
    ctx.clearRect(0, 0, w, w);
    const s = w / 128;
    ctx.save();
    ctx.translate(w / 2, w / 2 + 7 * s + float * s);
    ctx.scale(s, s);
    if (p.glow > 0) {
      const g = ctx.createRadialGradient(0, -10, 0, 0, -10, 78);
      g.addColorStop(0, `rgba(185,168,255,${0.45 * p.glow})`);
      g.addColorStop(1, 'rgba(185,168,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, -10, 78, 0, 2 * Math.PI); ctx.fill();
    }
    const fill = (alpha) => {
      const g = ctx.createLinearGradient(0, -60, 0, 46);
      g.addColorStop(0, colors.top); g.addColorStop(1, colors.bottom);
      ctx.globalAlpha = alpha; ctx.fillStyle = g;
    };
    // El punto va detrás del arco: al caer asoma por el hueco
    if (p.dotAlpha > 0) {
      const cy = 26 + p.dotY, r = 20 * p.dotScale;
      fill(p.dotAlpha);
      ctx.beginPath(); ctx.arc(0, cy, r, 0, 2 * Math.PI); ctx.fill();
      ctx.globalAlpha = p.dotAlpha;
      for (const side of [-1, 1]) {
        const ex = side * 6.8 * p.dotScale, ey = cy - p.dotScale;
        if (p.happy < 1) {
          const h = 9 * p.dotScale * p.eyeOpen, ew = 5.2 * p.dotScale;
          ctx.globalAlpha = p.dotAlpha * (1 - p.happy);
          ctx.fillStyle = colors.eye;
          ctx.beginPath(); ctx.roundRect(ex - ew / 2, ey - h / 2, ew, h, Math.min(2.6 * p.dotScale, h / 2)); ctx.fill();
        }
        if (p.happy > 0) {
          ctx.globalAlpha = p.dotAlpha * p.happy;
          ctx.strokeStyle = colors.eye; ctx.lineWidth = 2.6 * p.dotScale; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(ex - 3.6 * p.dotScale, ey + 1.6 * p.dotScale);
          ctx.quadraticCurveTo(ex, ey - 4.2 * p.dotScale, ex + 3.6 * p.dotScale, ey + 1.6 * p.dotScale); ctx.stroke();
        }
      }
    }
    fill(p.nodeAlpha);
    for (const [x, y] of nodes) {
      ctx.beginPath(); ctx.arc(x * p.spread, y * p.spread, 20 * p.nodeScale, 0, 2 * Math.PI); ctx.fill();
    }
    if (p.join > 0) { fill(p.nodeAlpha * p.join); ctx.fill(mark); }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  canvases.forEach((canvas) => {
    const ctx = canvas.getContext('2d');
    const colors = { top: '#6A50D6', bottom: '#2A1271', eye: '#FFFFFF' };
    let mood = still ? 'reposo' : null;
    let started = 0;
    let visible = false;

    const size = () => {
      const w = canvas.clientWidth * (window.devicePixelRatio || 1);
      if (canvas.width !== w) { canvas.width = w; canvas.height = w; }
      return w;
    };
    const play = (m) => { mood = m; started = performance.now(); };

    const frame = (now) => {
      const w = size();
      if (!mood) { ctx.clearRect(0, 0, w, w); requestAnimationFrame(frame); return; }
      const d = durations[mood];
      let t = (now - started) / d;
      if (mood !== 'reposo' && t >= 1) {
        // splash pasa una vez; encaja queda feliz un rato y el punto vuelve
        if (mood === 'encaja' && now - started < d + 1400) t = 1;
        else { play(mood === 'encaja' ? 'vuelve' : 'reposo'); t = 0; }
      }
      const p = still ? poses.reposo(0) : poses[mood](mood === 'reposo' ? t % 1 : Math.min(1, t));
      const float = still || mood === 'splash' ? 0 : Math.sin((now / 2800) * 2 * Math.PI) * 3;
      draw(ctx, w, p, float, colors);
      if (!still && visible) requestAnimationFrame(frame);
    };

    new IntersectionObserver((entries) => {
      const was = visible;
      visible = entries[0].isIntersecting;
      if (visible && !was) {
        if (!mood && !still) play('splash');
        requestAnimationFrame(frame);
      }
    }, { threshold: 0.35 }).observe(canvas);

    canvas.parentElement.addEventListener('mouseenter', () => {
      if (!still && mood === 'reposo') play('encaja');
    });
    window.addEventListener('resize', () => requestAnimationFrame(frame));
  });
})();
