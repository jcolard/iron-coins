/**
 * IronCoins — 60fps Canvas FX Engine (Zero idle CPU, silent + haptics)
 * Handles 3D spinning gold coins on every rep added and celebratory bursts on 3-set completion.
 */

export function vibrate(pattern) {
  try {
    if (navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on devices without vibration API
  }
}

class FxEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.flyingCoins = [];
    this.floatingTexts = [];
    this.running = false;
    this.lastTs = 0;

    this.resize = this.resize.bind(this);
    this.loop = this.loop.bind(this);
    window.addEventListener('resize', this.resize, { passive: true });
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  ensureRunning() {
    if (this.running) return;
    this.running = true;
    this.lastTs = performance.now();
    requestAnimationFrame(this.loop);
  }

  /**
   * Launches a 3D spinning metallic gold coin from the '+' button to the top coin badge.
   */
  spawnRepCoin(originEl, targetEl, onArrive) {
    vibrate(12);
    const oRect = originEl.getBoundingClientRect();
    const tRect = targetEl.getBoundingClientRect();

    const sx = oRect.left + oRect.width * 0.5;
    const sy = oRect.top + oRect.height * 0.45;
    const ex = tRect.left + 18;
    const ey = tRect.top + tRect.height * 0.5;

    // Parabolic curve control point
    const cx = (sx + ex) * 0.5 + (Math.random() - 0.5) * 90;
    const cy = Math.min(sy, ey) - 70 - Math.random() * 55;

    this.flyingCoins.push({
      sx, sy, cx, cy, ex, ey,
      t: 0,
      duration: 0.52 + Math.random() * 0.1,
      radius: 13,
      spin: Math.random() * Math.PI,
      spinSpeed: 16 + Math.random() * 5,
      onArrive
    });

    // Crisp "+1" pop & golden sparks at origin
    this.floatingTexts.push({
      x: sx + (Math.random() - 0.5) * 14,
      y: sy - 10,
      vy: -58,
      text: '+1',
      color: '#FFE28A',
      life: 0,
      maxLife: 0.55
    });

    this.spawnSparks(sx, sy, 7, ['#FFE28A', '#F5B841', '#FFFFFF']);
    this.ensureRunning();
  }

  /**
   * Small cascade of coins when a set row is validated.
   */
  spawnSetValidatedBurst(originEl, targetEl, coinVisualCount, onLastArrive) {
    vibrate(24);
    const oRect = originEl.getBoundingClientRect();
    const tRect = targetEl.getBoundingClientRect();
    const ex = tRect.left + 18;
    const ey = tRect.top + tRect.height * 0.5;
    const count = Math.min(6, Math.max(3, coinVisualCount));

    for (let i = 0; i < count; i++) {
      const sx = oRect.left + oRect.width * (0.35 + Math.random() * 0.4);
      const sy = oRect.top + oRect.height * 0.5;
      const cx = (sx + ex) * 0.5 + (Math.random() - 0.5) * 110;
      const cy = Math.min(sy, ey) - 60 - Math.random() * 70;
      this.flyingCoins.push({
        sx, sy, cx, cy, ex, ey,
        t: -i * 0.055,
        duration: 0.54 + Math.random() * 0.12,
        radius: 11.5,
        spin: i * 1.1,
        spinSpeed: 18,
        onArrive: i === count - 1 ? onLastArrive : null
      });
    }

    this.spawnSparks(oRect.left + oRect.width * 0.85, oRect.top + oRect.height * 0.5, 12, ['#4ADE80', '#FFE28A', '#F5B841']);
    this.ensureRunning();
  }

  /**
   * Reward coin cascade when validating a personal goal (+X coins flying to the shared header counter).
   */
  spawnGoalRewardCoins(originEl, targetEl, coinAmount, onArrive) {
    vibrate([22, 40, 45]);
    const oRect = originEl.getBoundingClientRect();
    const tRect = targetEl.getBoundingClientRect();
    const sxBase = oRect.left + oRect.width * 0.5;
    const syBase = oRect.top + oRect.height * 0.5;
    const ex = tRect.left + 18;
    const ey = tRect.top + tRect.height * 0.5;

    const visualCoins = Math.min(10, Math.max(3, Math.ceil(coinAmount / 5)));
    for (let i = 0; i < visualCoins; i++) {
      const sx = sxBase + (Math.random() - 0.5) * 34;
      const sy = syBase + (Math.random() - 0.5) * 18;
      const cx = (sx + ex) * 0.5 + (Math.random() - 0.5) * 120;
      const cy = Math.min(sy, ey) - 70 - Math.random() * 65;
      this.flyingCoins.push({
        sx, sy, cx, cy, ex, ey,
        t: -i * 0.045,
        duration: 0.52 + Math.random() * 0.14,
        radius: 12.5,
        spin: i * 0.9,
        spinSpeed: 19,
        onArrive: i === 0 || i === visualCoins - 1 ? onArrive : null
      });
    }

    this.floatingTexts.push({
      x: Math.min(this.width - 56, sxBase - 14),
      y: syBase - 14,
      vy: -54,
      text: `+${coinAmount} ★`,
      color: '#FFE28A',
      fontSize: 17,
      life: 0,
      maxLife: 0.85
    });

    this.spawnSparks(sxBase, syBase, 16, ['#FFE28A', '#F5B841', '#4ADE80', '#FFFFFF']);
    this.ensureRunning();
  }

  /**
   * Celebratory micro-burst when a set matches or surpasses the previous session's reps.
   */
  spawnThresholdReachedFx(originEl, mode) {
    const isBeaten = mode === 'beaten';
    vibrate(isBeaten ? [20, 35, 35] : [14, 28, 18]);
    const rect = originEl.getBoundingClientRect();
    const x = rect.left + rect.width * 0.5;
    const y = rect.top + rect.height * 0.35;

    const colors = isBeaten
      ? ['#FFE28A', '#F5B841', '#FFFFFF']
      : ['#4ADE80', '#22C55E', '#D1FAE5'];

    this.spawnSparks(x, y, isBeaten ? 14 : 10, colors);
    this.floatingTexts.push({
      x: Math.min(this.width - 58, Math.max(58, x)),
      y: y - 16,
      vy: -52,
      text: isBeaten ? 'DÉPASSÉ ★' : 'CIBLE ✓',
      color: isBeaten ? '#FFE28A' : '#4ADE80',
      fontSize: 14,
      life: 0,
      maxLife: 0.78
    });
    this.ensureRunning();
  }

  /**
   * Big celebratory burst around the exercise card when the 3 mandatory sets are completed!
   */
  spawnExerciseCompleteCelebration(cardEl, targetEl) {
    vibrate([30, 55, 70]);
    const rect = cardEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = Math.max(100, Math.min(window.innerHeight - 120, rect.top + rect.height * 0.45));

    const colors = ['#FFE28A', '#F5B841', '#4ADE80', '#22C55E', '#FFFFFF'];
    // Confetti & sparks explosion
    for (let i = 0; i < 42; i++) {
      const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.25;
      const speed = 150 + Math.random() * 260;
      const isRibbon = i % 2 === 0;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 40,
        y: cy + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 90,
        gravity: 480,
        drag: 0.96,
        size: isRibbon ? 7 + Math.random() * 4 : 3.5 + Math.random() * 3,
        isRibbon,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 14,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.85 + Math.random() * 0.45
      });
    }

    // 6 bonus celebration coins flying to the top badge
    if (targetEl) {
      const tRect = targetEl.getBoundingClientRect();
      const ex = tRect.left + 18;
      const ey = tRect.top + tRect.height * 0.5;
      for (let i = 0; i < 6; i++) {
        const sx = cx + (Math.random() - 0.5) * 120;
        const sy = cy + (Math.random() - 0.5) * 40;
        this.flyingCoins.push({
          sx, sy,
          cx: (sx + ex) * 0.5 + (Math.random() - 0.5) * 140,
          cy: Math.min(sy, ey) - 80 - Math.random() * 60,
          ex, ey,
          t: -i * 0.05,
          duration: 0.62 + Math.random() * 0.14,
          radius: 13,
          spin: i * 0.8,
          spinSpeed: 19,
          onArrive: null
        });
      }
    }

    this.floatingTexts.push({
      x: cx,
      y: cy - 12,
      vy: -48,
      text: '3/3 COMPLÉTÉ ★',
      color: '#4ADE80',
      fontSize: 18,
      life: 0,
      maxLife: 1.05
    });

    this.ensureRunning();
  }

  /**
   * Full-screen coin fountain for finishing an entire workout session.
   */
  spawnSessionVictoryCelebration() {
    vibrate([40, 60, 40, 60, 110]);
    const colors = ['#FFE28A', '#F5B841', '#4ADE80', '#FFFFFF'];
    const cx = this.width * 0.5;
    const cy = this.height * 0.38;

    for (let i = 0; i < 65; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.2;
      const speed = 220 + Math.random() * 340;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 90,
        y: cy + (Math.random() - 0.5) * 30,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 80,
        gravity: 520,
        drag: 0.97,
        size: 6 + Math.random() * 5,
        isRibbon: i % 3 !== 0,
        isCoin: i % 3 === 0,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 15,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 1.15 + Math.random() * 0.55
      });
    }
    this.ensureRunning();
  }

  spawnSparks(x, y, count, colors) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 115;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 25,
        gravity: 260,
        drag: 0.94,
        size: 2.6 + Math.random() * 2.4,
        isRibbon: false,
        rot: 0,
        rotSpeed: 0,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.36 + Math.random() * 0.22
      });
    }
  }

  drawCoin(ctx, x, y, r, spinAngle, alpha = 1) {
    const scaleX = Math.max(0.18, Math.abs(Math.cos(spinAngle)));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);

    // Subtle golden aura
    ctx.shadowColor = 'rgba(245, 184, 65, 0.55)';
    ctx.shadowBlur = 10;

    // 3D rim edge
    ctx.fillStyle = '#B87312';
    ctx.beginPath();
    ctx.ellipse(2 * (1 - scaleX), 0, r * scaleX, r, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main gold face
    const grad = ctx.createLinearGradient(-r * scaleX, -r, r * scaleX, r);
    grad.addColorStop(0, '#FFF5BF');
    grad.addColorStop(0.45, '#F5B841');
    grad.addColorStop(1, '#C47D10');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * scaleX, r, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner coin ring
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(148, 86, 6, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.68 * scaleX, r * 0.68, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Specular shine glint
    if (scaleX > 0.45) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.22 * scaleX, -r * 0.25, r * 0.16 * scaleX, r * 0.24, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTs) / 1000);
    this.lastTs = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Update & render flying coins
    for (let i = this.flyingCoins.length - 1; i >= 0; i--) {
      const c = this.flyingCoins[i];
      c.t += dt / c.duration;
      if (c.t < 0) continue; // Stagger delay
      if (c.t >= 1) {
        this.spawnSparks(c.ex, c.ey, 6, ['#FFE28A', '#FFFFFF', '#F5B841']);
        if (typeof c.onArrive === 'function') c.onArrive();
        this.flyingCoins.splice(i, 1);
        continue;
      }
      // Ease-in-out cubic
      const p = c.t < 0.5 ? 4 * c.t * c.t * c.t : 1 - Math.pow(-2 * c.t + 2, 3) / 2;
      const inv = 1 - p;
      const x = inv * inv * c.sx + 2 * inv * p * c.cx + p * p * c.ex;
      const y = inv * inv * c.sy + 2 * inv * p * c.cy + p * p * c.ey;
      const radius = c.radius * (1 - 0.32 * p);
      c.spin += c.spinSpeed * dt;
      this.drawCoin(ctx, x, y, radius, c.spin, 1);
    }

    // 2. Update & render sparks / confetti
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.rotSpeed * dt;

      const alpha = 1 - Math.pow(p.life / p.maxLife, 1.8);
      if (p.isCoin) {
        this.drawCoin(ctx, p.x, p.y, p.size * 1.15, p.rot, alpha);
      } else if (p.isRibbon) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.25, p.size, p.size * 0.5);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - 0.4 * (p.life / p.maxLife)), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. Update & render floating "+1" / "3/3 COMPLÉTÉ" text
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= 0.96;
      const alpha = 1 - Math.pow(ft.life / ft.maxLife, 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${ft.fontSize || 15}px "Inter", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    if (this.flyingCoins.length > 0 || this.particles.length > 0 || this.floatingTexts.length > 0) {
      requestAnimationFrame(this.loop);
    } else {
      this.running = false;
    }
  }
}

export function createFxEngine(canvas) {
  return new FxEngine(canvas);
}
