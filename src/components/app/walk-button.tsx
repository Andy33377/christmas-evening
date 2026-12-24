/** «Пройтись» по залу: новогодняя кнопка со снежной шапкой, подарком и огоньками гирлянды. Место на экране задаёт className (absolute) */
export function WalkButton({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`press flex h-15 items-center gap-3 squat:h-12 rounded-[20px] bg-linear-to-b from-[#b4423d] to-[#7d2623] pl-3 pr-5 text-left text-ivory shadow-[inset_0_-1px_0_rgb(0_0_0/0.25),0_10px_26px_rgb(0_0_0/0.45)] ${className}`}>
      <svg aria-hidden viewBox="0 0 300 26" preserveAspectRatio="none" className="pointer-events-none absolute -inset-x-px -top-1.5 h-5 w-[calc(100%+2px)]">
        <path d="M0 22C-2 8 8 3 22 4 60 0 110 5 150 3s110-3 128 1c14-1 24 4 22 18-2 5-8 5-11 0-3-6-9-6-13-1-4 8-12 7-16 0-5-7-13-6-18 0-4 5-9 4-12 0-6-7-16-6-21 1-4 7-13 6-17-1-5-6-13-5-18 0-4 4-9 3-12-1-6-6-15-6-20 1-4 9-14 8-18 0-4-7-13-6-17-1-4 4-9 4-13 0-6-7-15-5-20 1-4 6-11 5-15-1-4-5-11-5-15 0-5 7-13 6-17-1-4-5-10-4-13 1-3 5-9 5-11 0Z" fill="#fbfdff" />
      </svg>
      <Gift />
      <span className="min-w-0 flex-1 pt-1.5">
        <span className="block font-display text-[19px] font-medium leading-6">Пройтись</span>
        <span className="block truncate text-[12px] leading-4 text-ivory/85 squat:hidden">по праздничному залу</span>
      </span>
      <svg aria-hidden viewBox="0 0 64 30" className="mt-1.5 h-7 w-15 shrink-0 max-[339px]:hidden short:hidden" fill="none">
        <path d="M1 5C14 19 24 19 32 8 41 20 52 18 63 5" stroke="#23402f" strokeWidth="1.6" strokeLinecap="round" />
        {([[9, 12, "#ffd98a"], [20, 16, "#8fd3a8"], [32, 9, "#ffd98a"], [43, 16, "#f6f3ea"], [55, 12, "#8fd3a8"]] as const).map(([x, y, color], i) => (
          <g key={x} className="twinkle" style={{ animationDelay: `${i * -0.7}s` }}>
            <circle cx={x} cy={y + 5} r="6" fill={color} opacity="0.25" />
            <ellipse cx={x} cy={y + 5} rx="2.6" ry="3.6" fill={color} />
          </g>
        ))}
      </svg>
    </button>
  );
}

const Gift = () => (
  <svg aria-hidden viewBox="0 0 44 44" className="mt-1.5 h-10 w-10 shrink-0 squat:h-8 squat:w-8" fill="none">
    <rect x="6" y="19" width="32" height="21" rx="3" fill="#f7efdc" />
    <rect x="4" y="13.5" width="36" height="8.5" rx="2.5" fill="#fffaf0" />
    <path d="M6 22h32v2.2H6z" fill="#000" opacity="0.08" />
    <path d="M18.8 13.5h6.4V40h-6.4z" fill="#2f6b49" />
    <path d="M22 13.5C17 4 8.500 4.500 9 9.500c.4 3.600 7 4 13 4ZM22 13.500C27 4 35.500 4.500 35 9.500c-.4 3.600-7 4-13 4Z" fill="#3a8259" />
    <circle cx="22" cy="12.800" r="3" fill="#2f6b49" />
  </svg>
);
