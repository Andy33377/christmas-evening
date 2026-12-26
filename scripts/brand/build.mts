import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { C, mark, STICKERS } from "./art.mjs";

/**
 * Брендовые материалы: npm run brand:build → assets/brand.
 * Баннеры собираются из рендеров модели церкви, поэтому после обновления 3D их нужно пересобрать.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const out = `${root}assets/brand/`;
mkdirSync(`${out}stickers`, { recursive: true });
const data = (p: string) => `data:image/${p.endsWith(".jpg") ? "jpeg" : "webp"};base64,${readFileSync(root + p).toString("base64")}`;
const hall = data("public/hall.webp");
const facade = data("assets/venue/venue-facade.webp");

const logo = (h: number, line = C.gold, s = C.light) => `<svg viewBox="4 -8 112 96" style="height:${h}px;width:${(h * 112) / 96}px;flex:none;display:block">${mark(line, s)}</svg>`;
const logoFile = (line: string, s: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 -8 112 96">${mark(line, s)}</svg>`;
writeFileSync(`${out}logo.svg`, logoFile(C.gold, C.light));
writeFileSync(`${out}logo-dark.svg`, logoFile(C.emerald, "#B3945F"));
for (const [name, s] of Object.entries(STICKERS)) writeFileSync(`${out}stickers/${name}.svg`, s.svg);

const face = (sub: string, range: string) =>
  `@font-face{font-family:Literata;font-weight:200 900;src:url(data:font/woff2;base64,${readFileSync(`${root}node_modules/@fontsource-variable/literata/files/literata-${sub}-opsz-normal.woff2`).toString("base64")}) format("woff2");unicode-range:${range}}`;
// тот же шрифт заголовков, что в приложении и в приглашении в Canva
const fonts = face("cyrillic", "U+0301,U+0400-045F,U+0490-0491,U+2116") + face("latin", "U+0000-00FF,U+2000-206F");
const css = `${fonts}*{box-sizing:border-box;margin:0}body{font-family:Inter,"SF Pro Display","Segoe UI",Roboto,"DejaVu Sans",sans-serif;color:${C.ivory};-webkit-font-smoothing:antialiased}
.f{position:relative;overflow:hidden;background:${C.bg}}.img{position:absolute;inset:0;background-size:cover}.veil{position:absolute;inset:0}
.t{position:absolute;display:flex;flex-direction:column}h1{font-family:Literata,Georgia,serif;font-weight:500;letter-spacing:-.01em;line-height:1.12}p{color:${C.light};line-height:1.35}`;

type Banner = { name: string; w: number; h: number; image: string; pos?: string; title: string; text: string; size: number; veil?: string; sticker?: string };
const left = `linear-gradient(90deg,${C.bg} 6%,${C.bg}e6 38%,${C.bg}33 74%,${C.bg}00)`;
const down = `linear-gradient(180deg,${C.bg}00 25%,${C.bg}cc 62%,${C.bg} 92%)`;
const banners: Banner[] = [
  { name: "miniapp-640x360", w: 640, h: 360, image: facade, pos: "50% 55%", title: "Рождественский вечер", text: "26 декабря, 17:00", size: 40, veil: down },
  { name: "bot-welcome-640x360", w: 640, h: 360, image: hall, pos: "50% 40%", title: "Добро пожаловать", text: "Место в зале и Тайный друг в одном приложении", size: 38, veil: down },
  { name: "banner-seating-1280x720", w: 1280, h: 720, image: data("assets/venue/venue-preview.webp"), pos: "60% 50%", title: "Рассадка открыта", text: "Выберите место в зале\nи посмотрите вид на сцену", size: 76, veil: left },
  // уходит людям в рассылке бота, поэтому лежит в public
  { name: "../../public/broadcast-seats", w: 1280, h: 720, image: data("assets/venue/venue-preview.webp"), pos: "60% 50%", title: "Выберите место", text: "Рассадка скоро откроется,\nзал уже можно осмотреть", size: 76, veil: left },
  // подарки рисует scripts/brand/gifts.py
  { name: "../../public/broadcast-gifts", w: 1280, h: 720, image: data("assets/brand/gifts-render.jpg"), title: "Подпишите\nподарки", text: "Напишите имя того,\nкому дарите", size: 66, veil: `linear-gradient(90deg,${C.bg} 0,${C.bg}d9 24%,${C.bg}00 47%)` },
  // комната — рендер studio.py, Эдик — портрет из public/heroes
  { name: "../../public/broadcast-quest", w: 1280, h: 720, image: data("assets/brand/studio-render.webp"), title: "Новый квест\nс Эдиком", text: "Студия открыта:\nдо 195 баллов", size: 76, veil: left },
  { name: "banner-friend-1280x720", w: 1280, h: 720, image: hall, pos: "0% 35%", title: "Тайный друг", text: "Откройте подарок и узнайте,\nкому вы готовите сюрприз", size: 76, veil: left, sticker: "gift" },
  { name: "cover-1920x1080", w: 1920, h: 1080, image: facade, pos: "50% 60%", title: "Рождественский вечер", text: "26 декабря 2026, 17:00\nЦерковь «Спасение», Бендеры", size: 104, veil: down },
];
const bannerHtml = (b: Banner) => {
  const side = b.veil !== down;
  const pad = b.w * 0.056;
  return `<div class="f" style="width:${b.w}px;height:${b.h}px"><div class="img" style="background-image:url(${b.image});background-position:${b.pos ?? "center"}"></div><div class="veil" style="background:${b.veil}"></div>
${b.sticker ? `<div style="position:absolute;right:${b.w * 0.09}px;top:50%;transform:translateY(-50%);width:${b.h * 0.56}px">${STICKERS[b.sticker].svg}</div>` : ""}
<div class="t" style="left:${pad}px;right:${pad}px;${side ? "top:0;bottom:0;justify-content:center" : `bottom:${pad * 0.85}px`};gap:${b.size * 0.3}px">${logo(b.size * 1.05)}<h1 style="font-size:${b.size}px;white-space:pre-line">${b.title}</h1><p style="font-size:${b.size * 0.42}px;white-space:pre-line">${b.text}</p></div></div>`;
};

const avatar = `<div class="f" style="width:640px;height:640px;display:grid;place-items:center;background:radial-gradient(circle at 50% 36%,#3d6350,${C.surface} 58%,${C.bg})"><div style="padding-bottom:18px">${logo(330)}</div></div>`;
const invitation = `<div class="f" style="width:1080px;height:1350px"><div class="img" style="height:820px;background-image:url(${facade});background-position:58% 50%"></div><div class="veil" style="background:linear-gradient(180deg,${C.bg}22 0,${C.bg}00 25%,${C.bg} 60%)"></div>
<div class="t" style="left:90px;right:90px;bottom:96px;gap:30px;align-items:center;text-align:center">${logo(120)}<h1 style="font-size:92px">Рождественский<br>вечер</h1><p style="font-size:38px;color:${C.ivory}">26 декабря, начало в 17:00</p><p style="font-size:32px;color:${C.soft}">Регистрация гостей с 16:00</p><p style="font-size:32px;color:${C.soft}">Церковь «Спасение», Бендеры</p><p style="font-size:32px;max-width:720px">Ждём вас на праздник</p></div></div>`;
/** Шаблон билета: имя, стол и место подставляет приложение; здесь — образец */
const ticket = `<div class="f" style="width:1080px;height:1620px;padding:70px;background:${C.bg}"><div style="position:relative;height:100%;border-radius:64px;overflow:hidden;background:${C.surface}"><div style="height:720px;background:url(${hall}) 50% 40%/cover"></div><div class="veil" style="height:722px;background:linear-gradient(180deg,${C.surface}00 40%,${C.surface})"></div>
<div style="position:absolute;left:70px;right:70px;top:560px">${logo(96)}<h1 style="font-size:74px;margin-top:30px">Рождественский вечер</h1><p style="font-size:34px;margin-top:20px">26 декабря, 17:00 (регистрация с 16:00)<br>Церковь «Спасение», Бендеры</p></div>
<div style="position:absolute;left:-34px;right:-34px;top:1000px;height:68px;display:flex;justify-content:space-between;align-items:center"><i style="width:68px;height:68px;border-radius:50%;background:${C.bg}"></i><i style="flex:1;margin:0 30px;border-top:4px dashed #ffffff26"></i><i style="width:68px;height:68px;border-radius:50%;background:${C.bg}"></i></div>
<div style="position:absolute;left:70px;right:70px;bottom:80px"><p style="font-size:30px;color:${C.soft}">Гость</p><h1 style="font-size:58px;margin:8px 0 44px">Имя Фамилия</h1><div style="display:flex;gap:110px"><div><p style="font-size:30px;color:${C.soft}">Стол</p><h1 style="font-size:92px;color:${C.light}">0</h1></div><div><p style="font-size:30px;color:${C.soft}">Место</p><h1 style="font-size:92px;color:${C.light}">0</h1></div></div></div></div></div>`;

const browser = await chromium.launch();
const page = await browser.newPage();
const shot = async (html: string, w: number, h: number, file: string, transparent = false) => {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>${css}svg{max-width:100%}</style>${html}`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: out + file, omitBackground: transparent, type: file.endsWith(".jpg") ? "jpeg" : "png", ...(file.endsWith(".jpg") && { quality: 90 }) });
};
for (const b of banners) await shot(bannerHtml(b), b.w, b.h, `${b.name}.jpg`);
// «Рассадка открыта» тоже уходит в рассылке, поэтому копия лежит в public
copyFileSync(`${out}banner-seating-1280x720.jpg`, `${root}public/broadcast-open.jpg`);
await shot(avatar, 640, 640, "bot-avatar-640.png");
await shot(invitation, 1080, 1350, "invitation-1080x1350.jpg");
await shot(ticket, 1080, 1620, "ticket-1080x1620.jpg");
await shot(`<div style="width:1024px;height:878px">${logo(878)}</div>`, 1024, 878, "logo.png", true);
// Telegram: одна сторона ровно 512 px, прозрачный фон, до 512 КБ
for (const [name, s] of Object.entries(STICKERS)) await shot(`<div style="width:512px;height:512px">${s.svg}</div>`, 512, 512, `stickers/${name}.png`, true);
await shot(`<div style="width:1500px;display:grid;grid-template-columns:repeat(5,1fr);gap:20px;padding:20px;background:linear-gradient(90deg,#17212b 50%,#d7e3d0 50%)">${Object.values(STICKERS).map((s) => s.svg).join("")}</div>`, 1500, 640, "stickers/preview.png");
await browser.close();
writeFileSync(`${out}stickers/emoji.json`, JSON.stringify(Object.fromEntries(Object.entries(STICKERS).map(([k, s]) => [k, s.emoji])), null, 2) + "\n");
