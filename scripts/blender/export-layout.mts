import { writeFileSync } from "node:fs";
import { CORRIDOR, corridorHash, layoutHash, VENUE, venueLayout, WINDOWS_RIGHT } from "../../src/lib/venue";

/** Расстановка из hall-layout.ts → JSON для build_venue.py. Файл не редактируют руками. */
const out = new URL("../../assets/venue/venue-layout.json", import.meta.url);
writeFileSync(out, JSON.stringify({ hash: layoutHash(), preliminary: !VENUE.confirmed, ...venueLayout(), windowsRight: WINDOWS_RIGHT, corridorHash: corridorHash(), corridor: CORRIDOR }, (_, v) => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v), 1) + "\n");
