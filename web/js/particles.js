// Floating particle background used by the login screen and banners.
export function initParticles(container, opts = {}) {
  const { count = 80, speed = 1.8, connectDist = 200, mouseDist = 250 } = opts;

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;";
  container.prepend(canvas);

  const ctx = canvas.getContext("2d");
  let W,
    H,
    particles,
    running = true;
  const mouse = { x: null, y: null };

  function resize() {
    const r = container.getBoundingClientRect();
    W = canvas.width = r.width;
    H = canvas.height = r.height;
  }

  function rand(a, b) {
    return Math.random() * (b - a) + a;
  }

  function spawn() {
    particles = Array.from({ length: count }, () => ({
      x: rand(0, W),
      y: rand(0, H),
      vx: rand(-speed, speed),
      vy: rand(-speed, speed),
    }));
  }

  function tick() {
    if (!running) return;
    // Skip drawing while the container is hidden (inactive tab).
    if (container.getClientRects().length === 0) {
      requestAnimationFrame(tick);
      return;
    }
    if (W === 0 || H === 0) onResize();
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;

      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(157,125,255,0.6)";
      ctx.fill();

      for (let j = i + 1; j < particles.length; j++) {
        const q = particles[j];
        const dx = p.x - q.x,
          dy = p.y - q.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < connectDist) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = `rgba(123,108,246,${0.25 * (1 - d / connectDist)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      if (mouse.x !== null) {
        const dx = p.x - mouse.x,
          dy = p.y - mouse.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < mouseDist) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.strokeStyle = `rgba(123,108,246,${0.4 * (1 - d / mouseDist)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }
    requestAnimationFrame(tick);
  }

  function onMouseMove(e) {
    const r = container.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  }
  function onMouseLeave() {
    mouse.x = null;
    mouse.y = null;
  }
  function onResize() {
    const r = container.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    resize();
    spawn();
  }

  container.addEventListener("mousemove", onMouseMove);
  container.addEventListener("mouseleave", onMouseLeave);
  window.addEventListener("resize", onResize);

  resize();
  spawn();
  tick();

  return function stop() {
    running = false;
    container.removeEventListener("mousemove", onMouseMove);
    container.removeEventListener("mouseleave", onMouseLeave);
    window.removeEventListener("resize", onResize);
  };
}
