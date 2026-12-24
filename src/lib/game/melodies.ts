/** Мелодии для рояля: народные и старинные, без чужих прав. Ноты — номера MIDI, доли — в четвертях. */
export type Melody = { title: string; notes: readonly (readonly [note: number, beats: number])[] };

const C4 = 60;
const [D4, E4, F4, G4, A4, B4, C5, D5] = [62, 64, 65, 67, 69, 71, 72, 74];
export const MELODIES: readonly Melody[] = [
  { title: "Тихая ночь", notes: [[G4, 1.5], [A4, 0.5], [G4, 1], [E4, 2], [G4, 1.5], [A4, 0.5], [G4, 1], [E4, 2], [D5, 1.5], [D5, 0.75], [B4, 2], [C5, 1.5], [C5, 0.75], [G4, 2]] },
  { title: "Радуйся, мир", notes: [[C5, 1.5], [B4, 0.75], [A4, 0.4], [G4, 1.5], [F4, 0.75], [E4, 1], [D4, 1], [C4, 1.8], [G4, 0.75], [A4, 1.8], [A4, 0.75], [B4, 1.8], [B4, 0.75], [C5, 2]] },
  { title: "Первое Рождество", notes: [[E4, 0.5], [D4, 0.5], [C4, 1.5], [D4, 0.5], [E4, 0.5], [F4, 0.5], [G4, 2], [A4, 0.5], [B4, 0.5], [C5, 1], [B4, 1], [A4, 1], [G4, 2]] },
];
/** Клавиатура в окне: от до первой октавы до ми второй */
export const KEYBOARD = Array.from({ length: 17 }, (_, i) => C4 + i);
export const isBlack = (note: number) => [1, 3, 6, 8, 10].includes(note % 12);
/** Сколько нот просить в каждом заходе: мелодия растёт */
export const roundsOf = (m: Melody): number[] => [4, 8, m.notes.length];
