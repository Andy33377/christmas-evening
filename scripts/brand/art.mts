/** Векторные исходники: знак вечера и стикеры. Единый свет сверху слева, изумруд + шампань, без мелких деталей. */
export const C = { bg: "#101713", bg2: "#151E19", surface: "#202B25", emerald: "#355442", gold: "#D8C096", light: "#EBD8B4", ivory: "#F2F0E9", soft: "#A2B0A5" };

const defs = `<defs>
<linearGradient id="em" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#5E8D74"/><stop offset=".5" stop-color="#3C6250"/><stop offset="1" stop-color="#254335"/></linearGradient>
<linearGradient id="emd" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#3C6250"/><stop offset="1" stop-color="#1D3529"/></linearGradient>
<linearGradient id="go" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#F6E8CB"/><stop offset=".5" stop-color="#DCC49A"/><stop offset="1" stop-color="#B3945F"/></linearGradient>
<linearGradient id="god" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#CDB082"/><stop offset="1" stop-color="#937547"/></linearGradient>
<linearGradient id="iv" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#FFFDF7"/><stop offset="1" stop-color="#DDD5C3"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#FFE7B0" stop-opacity=".95"/><stop offset="1" stop-color="#FFD98A" stop-opacity="0"/></radialGradient>
</defs>`;

/** Четырёхлучевая Вифлеемская звезда с длинным нижним лучом */
export const star = (cx: number, cy: number, r: number, fill: string, tail = 1) => {
  const k = 0.13 * r;
  return `<path fill="${fill}" d="M${cx} ${cy - r}Q${cx + k * 0.7} ${cy - k * 1.2} ${cx + r * 0.72} ${cy}Q${cx + k * 0.7} ${cy + k * 1.2} ${cx} ${cy + r * tail}Q${cx - k * 0.7} ${cy + k * 1.2} ${cx - r * 0.72} ${cy}Q${cx - k * 0.7} ${cy - k * 1.2} ${cx} ${cy - r}Z"/>`;
};

/** Силуэт фронтона церкви с фотографии: пологая дуга с выступом наверху */
const gable = "M10 84V60C12 45 28 37 46 33C53 31.500 54 26 60 26C66 26 67 31.500 74 33C92 37 108 45 110 60V84";
/** Знак вечера: фронтон церкви с крестом и Вифлеемская звезда. viewBox 4 -8 112 96 */
export const mark = (line = C.gold, starFill = C.light) =>
  `<g fill="none" stroke="${line}" stroke-width="4.200" stroke-linecap="round" stroke-linejoin="round"><path d="${gable}"/><path d="M60 43V74M50 53H70"/><path d="M7 84H113"/></g>${star(97, 14, 17, starFill, 1.2)}`;

const wrap = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}
<defs><filter id="edge" x="-10%" y="-10%" width="120%" height="120%"><feMorphology in="SourceAlpha" operator="dilate" radius="9" result="d"/><feGaussianBlur in="d" stdDeviation="1.2" result="b"/><feComponentTransfer in="b" result="s"><feFuncA type="linear" slope="6" intercept="-2.5"/></feComponentTransfer><feFlood flood-color="#F7F3E9"/><feComposite in2="s" operator="in" result="o"/><feMerge><feMergeNode in="o"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<g filter="url(#edge)">${body}</g></svg>`;

const shine = (d: string, o = 0.35) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${o}" stroke-width="9" stroke-linecap="round"/>`;

export const STICKERS: Record<string, { emoji: string; svg: string }> = {
  gift: {
    emoji: "🎁",
    svg: wrap(`<rect x="92" y="226" width="328" height="216" rx="26" fill="url(#em)"/><rect x="72" y="166" width="368" height="82" rx="22" fill="url(#emd)"/><rect x="72" y="166" width="368" height="70" rx="22" fill="url(#em)"/>
<rect x="226" y="166" width="60" height="276" fill="url(#go)"/><rect x="226" y="236" width="60" height="14" fill="#8a6d40" opacity=".35"/>
<path d="M252 166C200 170 128 150 136 104C143 66 208 70 256 160Z" fill="url(#go)"/><path d="M260 166C312 170 384 150 376 104C369 66 304 70 256 160Z" fill="url(#god)"/>
<path d="M234 146C206 140 172 126 176 110C180 98 212 112 234 146Z" fill="#8a6d40" opacity=".55"/><path d="M278 146C306 140 340 126 336 110C332 98 300 112 278 146Z" fill="#6b522d" opacity=".55"/>
<rect x="228" y="136" width="56" height="44" rx="16" fill="url(#go)"/>${shine("M98 190H200")}`),
  },
  star: {
    emoji: "⭐",
    svg: wrap(`<circle cx="256" cy="212" r="150" fill="url(#em)"/>${star(256, 212, 176, "url(#go)", 1.42)}<path d="M256 36Q262 190 256 212L129 212Q240 200 256 36Z" fill="#fff" opacity=".35"/><path d="M256 462Q268 236 256 212L383 212Q272 224 256 462Z" fill="#7a5f36" opacity=".28"/>`),
  },
  tree: {
    emoji: "🎄",
    svg: wrap(`<rect x="226" y="400" width="60" height="66" rx="12" fill="url(#god)"/>
<path d="M256 214L404 392Q412 412 388 414H124Q100 412 108 392Z" fill="url(#emd)"/><path d="M256 146L374 298Q382 316 360 318H152Q130 316 138 298Z" fill="url(#em)"/><path d="M256 74L342 198Q350 216 328 218H184Q162 216 170 198Z" fill="url(#em)"/>
<path d="M150 318Q256 352 362 318L356 304Q256 330 156 304Z" fill="#132a1e" opacity=".35"/><path d="M182 218Q256 244 330 218L324 206Q256 226 188 206Z" fill="#132a1e" opacity=".35"/>
${[[214, 190], [296, 178], [180, 292], [256, 276], [330, 288], [150, 384], [222, 372], [300, 386], [364, 380]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="26" fill="url(#glow)"/><circle cx="${x}" cy="${y}" r="9.500" fill="#FFEFC9"/>`).join("")}${star(256, 74, 50, "url(#go)", 1)}`),
  },
  bell: {
    emoji: "🔔",
    svg: wrap(`<circle cx="256" cy="84" r="26" fill="none" stroke="url(#god)" stroke-width="18"/><circle cx="256" cy="418" r="38" fill="url(#god)"/>
<path d="M256 104C168 104 142 180 138 258C135 312 118 340 92 362Q78 390 112 392H400Q434 390 420 362C394 340 377 312 374 258C370 180 344 104 256 104Z" fill="url(#go)"/>
<path d="M98 356Q256 392 414 356Q438 388 400 392H112Q74 388 98 356Z" fill="url(#god)"/><path d="M137 268Q256 300 375 268L377 296Q256 328 135 296Z" fill="url(#em)"/>${shine("M188 236C192 190 204 160 230 144", 0.6)}`),
  },
  candle: {
    emoji: "🕯",
    svg: wrap(`<circle cx="256" cy="118" r="104" fill="#FFE2A0" opacity=".55"/><path d="M256 34C300 92 306 122 292 148C280 170 232 170 220 148C206 122 214 92 256 34Z" fill="url(#go)"/><path d="M256 88C276 118 278 134 270 148C264 158 248 158 242 148C234 134 238 118 256 88Z" fill="#FFFBEF"/>
<rect x="251" y="154" width="10" height="34" rx="5" fill="#5b4a30"/><path d="M190 202Q256 170 322 202V404H190Z" fill="url(#iv)"/><ellipse cx="256" cy="200" rx="66" ry="17" fill="#FFF9EA"/><path d="M190 200V262Q202 284 212 260V206Z" fill="#fff"/>
<path d="M96 404C112 356 160 372 190 384Q256 402 322 384C352 372 400 356 416 404C420 444 360 462 256 462S92 444 96 404Z" fill="url(#em)"/>
${[[134, 404], [196, 424], [318, 424], [378, 404]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="15" fill="url(#go)"/>`).join("")}${star(256, 424, 30, "url(#go)", 1)}`),
  },
  chair: {
    emoji: "🪑",
    svg: wrap(`<path d="M150 330L132 462M362 330L380 462M190 330V430M322 330V430" stroke="url(#god)" stroke-width="22" stroke-linecap="round"/>
<rect x="136" y="60" width="240" height="224" rx="44" fill="url(#em)"/><rect x="164" y="88" width="184" height="168" rx="28" fill="url(#emd)"/>${star(256, 168, 52, "url(#go)", 1.15)}
<path d="M128 272H384Q408 272 412 300L416 326Q416 352 390 352H122Q96 352 96 326L100 300Q104 272 128 272Z" fill="url(#go)"/><path d="M96 326Q256 348 416 326Q416 352 390 352H122Q96 352 96 326Z" fill="url(#god)"/>${shine("M160 82Q168 74 190 74H250")}`),
  },
  envelope: {
    emoji: "✉️",
    svg: wrap(`<rect x="56" y="122" width="400" height="280" rx="34" fill="url(#iv)"/><path d="M64 384L212 262M448 384L300 262" stroke="#b9ad94" stroke-width="8" stroke-linecap="round"/>
<path d="M62 142Q70 122 92 122H420Q442 122 450 142L286 278Q256 300 226 278Z" fill="url(#em)"/><path d="M62 142L226 278Q256 300 286 278L450 142" fill="none" stroke="#1D3529" stroke-opacity=".45" stroke-width="7"/>
<circle cx="256" cy="278" r="54" fill="url(#god)"/><circle cx="256" cy="273" r="50" fill="url(#go)"/>${star(256, 273, 33, "#355442", 1.05)}`),
  },
  ticket: {
    emoji: "🎟",
    svg: wrap(`<g transform="rotate(-12 256 256)"><path d="M70 150H442Q464 150 464 172V214A42 42 0 0 0 464 298V340Q464 362 442 362H70Q48 362 48 340V298A42 42 0 0 0 48 214V172Q48 150 70 150Z" fill="url(#go)"/>
<path d="M340 168V344" stroke="#8a6d40" stroke-width="8" stroke-dasharray="4 20" stroke-linecap="round"/><rect x="112" y="182" width="200" height="148" rx="18" fill="url(#em)"/>${star(212, 246, 52, "url(#go)", 1.1)}
<path d="M374 214H420M374 256H420M374 298H404" stroke="#7a5f36" stroke-width="13" stroke-linecap="round"/></g>`),
  },
  check: {
    emoji: "✅",
    svg: wrap(`<circle cx="256" cy="256" r="196" fill="url(#go)"/><circle cx="256" cy="256" r="164" fill="url(#em)"/><path d="M168 262L230 324L350 196" fill="none" stroke="#1a2f24" stroke-opacity=".4" stroke-width="46" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 9)"/><path d="M168 262L230 324L350 196" fill="none" stroke="#FBF4E2" stroke-width="44" stroke-linecap="round" stroke-linejoin="round"/>${shine("M130 200C146 158 178 130 216 118", 0.3)}`),
  },
};
