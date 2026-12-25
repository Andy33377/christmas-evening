import type { News } from "./use-game";
import { Xp } from "./bits";

/** Награды сверху экрана: появляются и сами пропадают, нажимать сквозь них можно */
export function Rewards({ news }: { news: News[] }) {
  return (
    <ul role="status" aria-label="Награды" className="pointer-events-none fixed inset-x-4 top-[calc(var(--safe-top)+64px)] z-50 flex flex-col items-center gap-2">
      {news.map((n) => (
        <li key={n.id} className="rise max-w-full rounded-2xl bg-[#26322a] px-4 py-2.5 text-ivory shadow-[0_8px_24px_rgb(0_0_0/0.45)]">
          <p className="flex items-center gap-3 text-[15px] leading-snug">
            <span className="min-w-0">{n.title}</span>
            <Xp value={n.xp} />
          </p>
          {n.level && <p className="mt-0.5 text-center text-[13px] text-gold-light">Новый уровень: {n.level}</p>}
        </li>
      ))}
    </ul>
  );
}
