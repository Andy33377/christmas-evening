"use client";

import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { HALL, PILLARS, ROOMS, SEATS, SIZES, STAGE, TABLES } from "@/lib/hall-layout";

export type SeatVisual = "free" | "taken" | "reserved" | "mine" | "selected";

const FILL: Record<SeatVisual, { fill: string; stroke: string; text: string }> = {
  free: { fill: "#3f6650", stroke: "#7fae92", text: "#f2f0e9" },
  selected: { fill: "#ebd8b4", stroke: "#fff6e0", text: "#101713" },
  taken: { fill: "#232c27", stroke: "#46544b", text: "#7d8a81" },
  mine: { fill: "#d8c096", stroke: "#fff1d2", text: "#101713" },
  reserved: { fill: "#1a221d", stroke: "#8a7c5e", text: "#b3a17a" },
};
/** Знак вместо номера: статус понятен и без различения цветов */
const MARK: Partial<Record<SeatVisual, string>> = { taken: "×", reserved: "–" };

export const SEAT_LEGEND: { key: SeatVisual; label: string }[] = [
  { key: "free", label: "Свободно" },
  { key: "taken", label: "Занято" },
  { key: "reserved", label: "Резерв" },
  { key: "mine", label: "Моё место" },
];

type View = { cx: number; cy: number; w: number };

const PAD = 40;
const FULL: View = { cx: HALL.width / 2, cy: HALL.height / 2, w: HALL.width + PAD * 2 };
const MIN_W = 320;
const TABLE_VIEW_W = 430;
/** Шире этого — стулья слишком мелкие, тап по стулу сначала приближает стол. */
const SELECT_MAX_W = 760;

type Props = {
  statuses: Record<string, SeatVisual>;
  onSeatTap?: (seatId: string) => void;
  titles?: Record<string, string>;
  focusSeatId?: string | null;
  /** Кнопки масштаба под схемой, а не поверх неё */
  dock?: boolean;
};

export function SeatMap({ statuses, onSeatTap, titles, focusSeatId, dock }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [aspect, setAspect] = useState(1); // высота / ширина элемента
  const [view, setView] = useState<View>(FULL);
  const viewRef = useRef(view);
  useLayoutEffect(() => {
    viewRef.current = view;
  }, [view]);
  const anim = useRef<number | null>(null);

  // --- размеры ---
  useEffect(() => {
    const el = svgRef.current!;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width > 0) setAspect(height / width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const clamp = useCallback(
    (v: View): View => {
      const fullW = Math.max(FULL.w, (HALL.height + PAD * 2) / aspect);
      const w = Math.min(Math.max(v.w, MIN_W), fullW);
      const h = w * aspect;
      const clampAxis = (c: number, size: number, total: number) =>
        size >= total + PAD * 2 ? total / 2 : Math.min(Math.max(c, size / 2 - PAD), total + PAD - size / 2);
      return { w, cx: clampAxis(v.cx, w, HALL.width), cy: clampAxis(v.cy, h, HALL.height) };
    },
    [aspect],
  );

  const animateTo = useCallback(
    (target: View) => {
      if (anim.current) cancelAnimationFrame(anim.current);
      const from = viewRef.current;
      const to = clamp(target);
      const start = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - start) / 220);
        const e = 1 - (1 - k) ** 3;
        setView({ cx: from.cx + (to.cx - from.cx) * e, cy: from.cy + (to.cy - from.cy) * e, w: from.w + (to.w - from.w) * e });
        anim.current = k < 1 ? requestAnimationFrame(step) : null;
      };
      anim.current = requestAnimationFrame(step);
    },
    [clamp],
  );

  const zoomToTable = useCallback(
    (tableNumber: number) => {
      const t = TABLES.find((x) => x.number === tableNumber)!;
      // стол целиком помещается и по ширине, и по высоте
      animateTo({ cx: t.x, cy: t.y, w: aspect >= 1 ? TABLE_VIEW_W : TABLE_VIEW_W / aspect });
    },
    [animateTo, aspect],
  );

  // Показать место (например, своё) при первом появлении
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!focusSeatId || focused.current === focusSeatId) return;
    focused.current = focusSeatId;
    const seat = SEATS.find((s) => s.id === focusSeatId);
    if (seat) zoomToTable(seat.tableNumber);
  }, [focusSeatId, zoomToTable]);

  // --- жесты: перетаскивание, щипок, колесо ---
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    moved: boolean;
    startView: View;
    startDist: number;
    startMid: { x: number; y: number };
    target: Element | null;
  } | null>(null);

  const toSvg = (clientX: number, clientY: number, v: View) => {
    const r = svgRef.current!.getBoundingClientRect();
    const h = v.w * aspect;
    return { x: v.cx - v.w / 2 + ((clientX - r.left) / r.width) * v.w, y: v.cy - h / 2 + ((clientY - r.top) / r.height) * h };
  };

  const startGesture = (target: Element | null) => {
    const pts = [...pointers.current.values()];
    const mid = pts.length === 2 ? { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 } : pts[0];
    const dist = pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = {
      moved: gesture.current?.moved ?? false,
      startView: viewRef.current,
      startDist: dist,
      startMid: mid,
      target,
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) gesture.current = null;
    startGesture(pointers.current.size === 1 ? (e.target as Element).closest("[data-seat],[data-table]") : null);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    const r = svgRef.current!.getBoundingClientRect();
    const sv = g.startView;

    if (pts.length === 1) {
      const dx = pts[0].x - g.startMid.x;
      const dy = pts[0].y - g.startMid.y;
      if (!g.moved && Math.hypot(dx, dy) < 6) return;
      g.moved = true;
      const k = sv.w / r.width;
      setView(clamp({ ...sv, cx: sv.cx - dx * k, cy: sv.cy - dy * k }));
    } else if (pts.length === 2 && g.startDist > 0) {
      g.moved = true;
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const w = sv.w * (g.startDist / dist);
      const anchor = toSvg(g.startMid.x, g.startMid.y, sv);
      const fx = (mid.x - r.left) / r.width;
      const fy = (mid.y - r.top) / r.height;
      setView(clamp({ w, cx: anchor.x - (fx - 0.5) * w, cy: anchor.y - (fy - 0.5) * w * aspect }));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0) {
      startGesture(null);
      return;
    }
    if (!g || g.moved || !g.target) return;
    const seatIdAttr = g.target.getAttribute("data-seat");
    const tableAttr = g.target.getAttribute("data-table");
    if (seatIdAttr) {
      if (viewRef.current.w > SELECT_MAX_W) {
        zoomToTable(SEATS.find((s) => s.id === seatIdAttr)!.tableNumber);
      } else {
        onSeatTap?.(seatIdAttr);
      }
    } else if (tableAttr) {
      zoomToTable(Number(tableAttr));
    }
  };

  useEffect(() => {
    const el = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      const factor = Math.exp(e.deltaY * 0.0015);
      const anchor = toSvg(e.clientX, e.clientY, v);
      const w = v.w * factor;
      setView(clamp({ w, cx: anchor.x + (v.cx - anchor.x) * (w / v.w), cy: anchor.y + (v.cy - anchor.y) * (w / v.w) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clamp, aspect]);

  const v = clamp(view);
  const h = v.w * aspect;
  const zoomedIn = v.w < FULL.w * 0.9;
  const zoomBy = (k: number) => animateTo({ ...v, w: v.w * k });

  return (
    <div className="relative h-full w-full overflow-hidden rounded-3xl bg-night">
      <svg
        ref={svgRef}
        className={`${dock ? "h-[calc(100%-60px)]" : "h-full"} w-full touch-none select-none`}
        viewBox={`${v.cx - v.w / 2} ${v.cy - h / 2} ${v.w} ${h}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="img"
        aria-label="Схема зала"
      >
        <defs>
          {/* клетка 1 × 1 м */}
          <pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse">
            <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#1b2620" strokeWidth="1.5" />
          </pattern>
        </defs>
        <rect x={-2000} y={-2000} width={HALL.width + 4000} height={HALL.height + 4000} fill="#101713" />
        <rect x={0} y={0} width={HALL.width} height={HALL.height} fill="url(#grid)" stroke="#3c4b42" strokeWidth={6} />

        <rect {...STAGE} fill="#24332a" stroke="#4d6556" strokeWidth={4} />
        <text
          x={STAGE.x + STAGE.width / 2}
          y={STAGE.y + STAGE.height / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={64}
          fontWeight={700}
          letterSpacing={3}
          fill="#a2b0a5"
        >
          СЦЕНА
        </text>

        {ROOMS.map((r) => (
          <g key={r.name} pointerEvents="none" aria-hidden>
            <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="#18211c" stroke="#3c4b42" strokeWidth={3} />
            <RoomLabel room={r} />
          </g>
        ))}

        {PILLARS.map((p) => (
          <rect
            key={`${p.x}-${p.y}`}
            x={p.x}
            y={p.y}
            width={p.size}
            height={p.size}
            fill="#3c4b42"
            stroke="#54665b"
            strokeWidth={3}
            pointerEvents="none"
            aria-hidden
          />
        ))}

        {TABLES.map((t) => (
          <g key={t.number} data-table={t.number} className="cursor-pointer">
            <rect
              x={t.x - SIZES.table.w / 2}
              y={t.y - SIZES.table.h / 2}
              width={SIZES.table.w}
              height={SIZES.table.h}
              transform={`rotate(${t.rotation} ${t.x} ${t.y})`}
              fill="#29372e"
              stroke="#d8c096"
              strokeWidth={2.5}
            />
            <text x={t.x} y={t.y} textAnchor="middle" dominantBaseline="central" fontSize={50} fontWeight={600} fill="#ebd8b4">
              {String(t.number).padStart(2, "0")}
            </text>
          </g>
        ))}

        {SEATS.map((s) => {
          const st = statuses[s.id] ?? "free";
          const c = FILL[st];
          const tr = `rotate(${s.rotation} ${s.x} ${s.y})`;
          return (
            <g key={s.id} data-seat={s.id} className="cursor-pointer">
              {/* область нажатия чуть больше стула */}
              <rect x={s.x - s.width / 2 - 4} y={s.y - s.height / 2 - 4} width={s.width + 8} height={s.height + 8} fill="transparent" transform={tr} />
              <rect
                x={s.x - s.width / 2}
                y={s.y - s.height / 2}
                width={s.width}
                height={s.height}
                transform={tr}
                rx={7}
                fill={c.fill}
                stroke={c.stroke}
                strokeWidth={st === "selected" || st === "mine" ? 3.5 : 2}
                strokeDasharray={st === "reserved" ? "7 5" : undefined}
              />
              {v.w <= SELECT_MAX_W && (
                <text
                  x={s.x}
                  y={s.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={19}
                  fontWeight={600}
                  fill={c.text}
                  pointerEvents="none"
                >
                  {MARK[st] ?? s.seatNumber}
                </text>
              )}
              {titles?.[s.id] && <title>{titles[s.id]}</title>}
            </g>
          );
        })}
      </svg>

      <div className="glass absolute bottom-2 right-1 flex overflow-hidden rounded-full">
        <MapButton label="Отдалить" onClick={() => zoomBy(1.4)}><Minus size={19} aria-hidden /></MapButton>
        <span aria-hidden className="my-2.5 w-px bg-ivory/15" />
        <MapButton label="Приблизить" onClick={() => zoomBy(0.7)}><Plus size={19} aria-hidden /></MapButton>
      </div>
      {zoomedIn && (
        <button
          type="button"
          onClick={() => animateTo(FULL)}
          className="glass press absolute bottom-2 left-1 h-11 rounded-full px-4 text-[14px] font-medium text-ivory"
        >
          Весь зал
        </button>
      )}
    </div>
  );
}

/** Подпись помещения: переносится по словам, чтобы влезть в ширину */
function RoomLabel({ room }: { room: (typeof ROOMS)[number] }) {
  const size = 26;
  const maxChars = Math.floor((room.width - 30) / (size * 0.58));
  const lines: string[] = [];
  for (const word of room.name.split(" ")) {
    const last = lines[lines.length - 1];
    if (last && (last + " " + word).length <= maxChars) lines[lines.length - 1] = last + " " + word;
    else lines.push(word);
  }
  const cx = room.x + room.width / 2;
  const top = room.y + room.height / 2 - ((lines.length - 1) * size * 1.2) / 2;
  return (
    <text x={cx} textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight={500} fill="#7d8a81">
      {lines.map((l, i) => (
        <tspan key={i} x={cx} y={top + i * size * 1.2}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

function MapButton({ children, label, onClick }: { children: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-11 w-12 items-center justify-center text-ivory transition-colors active:bg-ivory/12"
    >
      {children}
    </button>
  );
}

/** в 3D свободный стул — цвета обивки, а не как на плане */
const FREE_3D = { fill: "#4a5451", stroke: "#8b9693", text: "#f2f0e9" };

export function Legend({ admin = false, hall = false }: { admin?: boolean; hall?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-[clamp(6px,calc((100vw-340px)*0.3),16px)] gap-y-1 text-[12px] text-soft">
      {SEAT_LEGEND.filter((l) => !admin || l.key !== "mine").map((l) => {
        const c = hall && l.key === "free" ? FREE_3D : FILL[l.key];
        return (
          <span key={l.key} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-flex h-4 w-4 items-center justify-center rounded-[5px] border text-[11px] leading-none"
              style={{
                background: c.fill,
                borderColor: c.stroke,
                color: c.text,
                borderStyle: l.key === "reserved" ? "dashed" : "solid",
              }}
            >
              {MARK[l.key]}
            </span>
            {l.label}
          </span>
        );
      })}
    </div>
  );
}
