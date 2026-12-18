"use client";

import { useEffect, useRef } from "react";

const colors = ["#c7b6ff", "#a8a7fa", "#cbcde8"];
const linkRangeSquared = 82 ** 2;

function glowSprite(color: string) {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 32;
  const context = sprite.getContext("2d");
  if (!context) return sprite;
  const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, color);
  glow.addColorStop(.25, `${color}ec`);
  glow.addColorStop(.4, `${color}50`);
  glow.addColorStop(.7, `${color}15`);
  glow.addColorStop(1, `${color}00`);
  context.fillStyle = glow;
  context.fillRect(0, 0, 32, 32);
  return sprite;
}

export function AmbientParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
    const glows = colors.map(glowSprite);
    const particles = Array.from({ length: 260 }, (_, index) => ({
      x: Math.random(), y: Math.random(), phase: Math.random() * Math.PI * 2,
      glowRadius: 2.75 + Math.random() * 2.4, opacity: .22 + Math.random() * .26,
      sprite: glows[index % glows.length],
      offsetX: 0, offsetY: 0, screenX: 0, screenY: 0, hover: 0,
    }));
    const pointer = { x: -1000, y: -1000 };
    let width = 0;
    let height = 0;
    let frame = 0;
    let lastPaint = 0;

    function resize() {
      if (!canvas || !context) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio, 1.5);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function paint(now: number) {
      if (!context) return;
      frame = requestAnimationFrame(paint);
      if (now - lastPaint < 32) return;
      lastPaint = now;
      context.clearRect(0, 0, width, height);
      const count = Math.min(particles.length, Math.ceil(width * height / 6600));
      const time = now / 1000;
      for (let index = 0; index < count; index++) {
        const particle = particles[index];
        const x = particle.x * width + Math.sin(time * .21 + particle.phase) * 16;
        const y = particle.y * height + Math.cos(time * .28 + particle.phase) * 13;
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const distance = Math.hypot(dx, dy);
        const influence = Math.max(0, 1 - distance / 145);
        const push = 22 * influence / Math.max(distance, 14);
        particle.offsetX += (dx * push - particle.offsetX) * .18;
        particle.offsetY += (dy * push - particle.offsetY) * .18;
        particle.screenX = x + particle.offsetX;
        particle.screenY = y + particle.offsetY;
        particle.hover += (influence - particle.hover) * .22;
      }

      context.strokeStyle = "#b9a9ea";
      context.lineWidth = .75;
      for (let index = 0; index < count; index++) {
        const from = particles[index];
        for (let next = index + 1; next < count; next++) {
          const to = particles[next];
          const dx = from.screenX - to.screenX;
          const dy = from.screenY - to.screenY;
          const distanceSquared = dx * dx + dy * dy;
          if (distanceSquared >= linkRangeSquared) continue;

          const proximity = 1 - distanceSquared / linkRangeSquared;
          context.globalAlpha = proximity * (.075 + .115 * Math.max(from.hover, to.hover));
          context.beginPath();
          context.moveTo(from.screenX, from.screenY);
          context.lineTo(to.screenX, to.screenY);
          context.stroke();
        }
      }

      for (let index = 0; index < count; index++) {
        const { screenX, screenY, glowRadius, phase, opacity, hover, sprite } = particles[index];
        context.globalAlpha = opacity * (.84 + .16 * Math.sin(time * .65 + phase)) + hover * .14;
        context.drawImage(sprite, screenX - glowRadius, screenY - glowRadius, glowRadius * 2, glowRadius * 2);
      }
    }

    function updateMotion() {
      cancelAnimationFrame(frame);
      if (!reduced.matches && !document.hidden) {
        resize();
        frame = requestAnimationFrame(paint);
      }
    }

    function move(event: PointerEvent) {
      if (!finePointer.matches || event.pointerType !== "mouse") return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    }

    function clearPointer() { pointer.x = pointer.y = -1000; }

    updateMotion();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", clearPointer);
    window.addEventListener("blur", clearPointer);
    document.addEventListener("visibilitychange", updateMotion);
    reduced.addEventListener("change", updateMotion);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", clearPointer);
      window.removeEventListener("blur", clearPointer);
      document.removeEventListener("visibilitychange", updateMotion);
      reduced.removeEventListener("change", updateMotion);
    };
  }, []);

  return <canvas className="ambient-particles" ref={canvasRef} aria-hidden="true" />;
}
