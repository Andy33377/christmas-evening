import { Star } from "lucide-react";
import { levelOf, titleOf } from "@/lib/game/rules";
import type { Look } from "@/lib/game/npc";

/** Портрет персонажа: снимок с самой 3D-фигуры (npm run heroes:shots) */
export function HeroPicture({ hero, className = "" }: { hero: Look; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- маленькая готовая картинка, оптимизировать нечего
  return <img src={`/heroes/${hero}.webp`} alt="" width={300} height={400} decoding="async" draggable={false} className={className} />;
}

/** Уровень, звание и полоска опыта до следующего */
export function LevelLine({ xp }: { xp: number }) {
  const { level, into, need } = levelOf(xp);
  return (
    <div>
      <p className="flex items-baseline justify-between gap-3 text-[14px]">
        <span className="font-medium">
          Уровень {level} <span className="font-normal text-soft">· {titleOf(level)}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap tabular-nums text-soft">
          {into} / {need}
        </span>
      </p>
      <div role="progressbar" aria-label="Опыт до следующего уровня" aria-valuemin={0} aria-valuemax={need} aria-valuenow={into} className="mt-1.5 h-2 overflow-hidden rounded-full bg-ivory/10">
        <div className="h-full rounded-full bg-gold transition-[width] duration-700 ease-ios" style={{ width: `${(into / need) * 100}%` }} />
      </div>
    </div>
  );
}

export function Xp({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-[13px] font-medium tabular-nums text-gold-light ${className}`}>
      <Star aria-hidden size={13} className="fill-current" />+{value}
    </span>
  );
}
