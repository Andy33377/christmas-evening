import { useEffect, useRef } from "react";
import Image from "next/image";
import BULBS from "./garland-bulbs.json";

/** Мягкий снегопад на весь экран. Не рисуется, если вкладка скрыта или в системе включено «Уменьшение движения». */
export function Snowfall({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 32;
    const s = sprite.getContext("2d")!;
    const g = s.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,.75)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    s.fillStyle = g;
    s.fillRect(0, 0, 32, 32);

    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    // near: 0 — далеко и медленно, 1 — рядом, крупнее и быстрее
    const flakes = Array.from({ length: Math.min(110, Math.round((w * h) / 4200)) }, () => {
      const near = Math.random() ** 2.2;
      return { x: Math.random(), y: Math.random() * h, near, r: 1.3 + near * 3.6, v: 14 + near * 34, sway: 5 + Math.random() * 14, phase: Math.random() * 6.28, speed: 0.25 + Math.random() * 0.5 };
    });

    let frame = 0;
    let last = 0;
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw);
      if (t - last < 30) return; // около 30 кадров в секунду — снегу хватает, батарея цела
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.v * dt;
        if (f.y > h + 8) {
          f.y = -8;
          f.x = Math.random();
        }
        ctx.globalAlpha = 0.35 + f.near * 0.45;
        ctx.drawImage(sprite, f.x * w + Math.sin(t * 0.001 * f.speed + f.phase) * f.sway - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
    };
    const toggle = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    };
    toggle();
    addEventListener("resize", resize);
    document.addEventListener("visibilitychange", toggle);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", toggle);
    };
  }, []);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}

// Лампочки разложены на четыре группы: каждая мерцает в своём ритме, анимируется только прозрачность слоя
const GLOW = [0, 1, 2, 3].map((n) =>
  BULBS.filter((_, i) => (i * 7) % 4 === n)
    .map(([x, y]) => `radial-gradient(circle 13px at ${x * 100}% ${y * 100}%, rgb(255 226 170 / .95) 0 12%, rgb(255 190 100 / .5) 30%, transparent)`)
    .join(","),
);

/** Пихтовая гирлянда: рендер из Blender (scripts/blender/winter.py) и мерцающие огоньки поверх. */
export function Garland({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none ${className}`}>
      <Image src="/garland.webp" alt="" width={1260} height={441} priority unoptimized className="w-full drop-shadow-[0_10px_10px_rgb(0_0_0/0.45)]" />
      {GLOW.map((background, i) => (
        <span key={i} className="twinkle absolute inset-0" style={{ background, animationDelay: `${-i * 1.3}s`, animationDuration: `${3.6 + i * 0.7}s` }} />
      ))}
    </div>
  );
}

/** Стартовый экран: церковь вечером, снег и название. Та же картинка потом остаётся на главной, поэтому переход мягкий. */
export function Launch({ status, leaving }: { status: string; leaving?: boolean }) {
  return (
    <div {...(leaving && { "data-closing": "", "aria-hidden": true })} className={`fixed inset-0 z-50 overflow-hidden bg-night ${leaving ? "launch pointer-events-none" : ""}`}>
      <Image src="/winter.webp" alt="" width={1080} height={1296} priority unoptimized className="launch-zoom absolute inset-0 h-full w-full object-cover object-[36%_50%]" />
      <div className="absolute inset-0 bg-linear-to-t from-night via-night/20 via-45% to-transparent" />
      <Snowfall className="absolute inset-0 h-full w-full" />
      <Garland className="absolute inset-x-0 -top-1.5 mx-auto max-w-xl" />
      <div className="absolute inset-x-0 bottom-0 px-8 pb-[calc(var(--safe-bottom)+44px)] text-center">
        <p className="launch-text text-[14px] font-medium text-gold-light">Церковь «Спасение»</p>
        <h1 className="launch-text mt-1.5 font-display text-[clamp(34px,10vw,46px)] font-medium leading-[1.05] tracking-[-0.015em]" style={{ animationDelay: "0.12s" }}>
          Рождественский вечер
        </h1>
        <span aria-hidden className="mx-auto mt-7 block h-[3px] w-28 overflow-hidden rounded-full bg-ivory/18">
          <span className="launch-bar block h-full w-full rounded-full bg-gold-light" />
        </span>
        <p role="status" className="mt-3 min-h-5 text-[13px] text-ivory/75">
          {status}
        </p>
      </div>
    </div>
  );
}
