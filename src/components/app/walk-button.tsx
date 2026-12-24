/** Вход в прогулку: маленькая новогодняя кнопка со снежной шапкой, в один рост с круглой кнопкой рядом. Место на экране задаёт className (absolute) */
export function WalkButton({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`press flex h-11 items-center justify-center rounded-2xl bg-linear-to-b from-[#b4423d] to-[#7d2623] px-6 pt-1 text-center font-display text-[16px] font-medium text-ivory shadow-[inset_0_-1px_0_rgb(0_0_0/0.25),0_8px_20px_rgb(0_0_0/0.4)] ${className}`}>
      <svg aria-hidden viewBox="0 0 150 14" preserveAspectRatio="none" className="pointer-events-none absolute -inset-x-px -top-1 h-3 w-[calc(100%+2px)]">
        <path d="M0 12C-1 4 5 1 12 2 32 0 56 3 76 1s50-1 62 1c8 0 13 3 12 10-1 3-5 3-7 0-3-4-6-3-8 0-3 4-8 3-10-1-3-3-7-3-9 0-3 3-6 2-8-1-3-3-9-3-11 1-3 4-7 3-9-1-3-3-8-2-10 1-3 2-6 1-8-1-3-3-8-3-11 1-3 4-7 3-9-1-3-3-7-2-9 1-3 2-6 1-8-1-3-3-7-2-9 1-2 3-6 3-8 0-3-3-6-2-8 1-2 2-5 2-6-1Z" fill="#fbfdff" />
      </svg>
      Войти в зал
    </button>
  );
}
