import { HALL, ROW_SEATS } from "../hall-layout";
import { REGISTER, toWorld, VENUE } from "../venue";
import type { Spot } from "../walk";
import { CAMERAS } from "./camera";
import { NPCS, type Npc } from "./npc";
import type { Deed, Quest } from "./rules";
import { thingsFor, type ThingId } from "./things";

/**
 * Поручения: задания из нескольких шагов на улице и в церкви. Человек берёт одно, указатель ведёт его к следующему месту.
 * Здесь только данные: кто, где и что просит. Как шаги сменяются — errand-run.ts, как это выглядит — components/errand-scene.ts.
 * Прохожие и имена вымышлены; только Эдик настоящий: он сам попросил добавить его и студию.
 */
export type Place = Spot & { /** пол, на котором стоит человек */ feet: number; /** высота вещи над этим полом */ y?: number };
export type { Npc };
export type PropId =
  | "box" | "bags" | "bucket" | "logs" | "water" | "wallet" | "bread" | "feeder" | "poster" | "sled" | "lantern" | "heap" | "sand" | "snowball" | "snowman" | "litter" | "cup" | "jar" | "coat"
  | "candle" | "songbook" | "toy" | "pie" | "frost" | "camera";

/** text — что делать сейчас, label — надпись на кнопке */
export type Step = { text: string; label: string } & (
  | { /** дотронуться до каждого места в любом порядке; prop видно до этого, leaves остаётся после */ kind: "use"; at: Place[]; prop?: PropId; leaves?: PropId; says?: string; /** сначала сделать дело в окне */ opens?: Studio }
  | { kind: "take"; prop: PropId; at: Place }
  | { /** отдать или поставить то, что в руках */ kind: "give"; at: Place | Npc; leaves?: PropId; says?: string }
  | { kind: "talk"; at: Npc; says: string }
  | { /** привести за собой */ kind: "lead"; who: Npc; at: Place; reach: number; says?: string }
  | { /** взять камеру со стола в студии; уже есть — шаг пропускается */ kind: "gear"; at: Place }
  | { /** снять камерой каждое место */ kind: "film"; at: Place[] }
  | { /** приехать на машине; bay — встать ровно на отмеченное место, who — пассажир */ kind: "ride"; at: Place[]; bay?: Bay; car?: number; who?: Npc; says?: string }
);
/** Окна в студии: смонтировать ролик, прочитать сценку в микрофон, подобрать фон */
export type Studio = "montage" | "script" | "chroma";
export type Errand = { id: Deed; title: string; steps: readonly Step[] };

const G = -0.3;
const yard = (x: number, z: number, y?: number): Place => ({ x, z, feet: G, y });
/** Пол чердака */
const attic = (x: number, z: number, y?: number): Place => ({ x, z, feet: 3.72, y });
const hall = (x: number, z: number, y?: number): Place => ({ x, z, feet: 0, y });

const desk = hall(REGISTER.x, REGISTER.z, 0.95);
/** Подоконники зала со стороны двора, спереди назад */
const sills: Place[] = [-4.4, -2.05, 0.3, 2.65, 5].map((z) => hall(-HALL.width / 200 + 0.06, z + 0.15, 0.905));
/** Крайние к проходу стулья: половины рядов по номерам (hall-layout.ts) */
const aisle = (...rows: number[]): Place[] =>
  rows.map((row) => {
    const { x, z } = ROW_SEATS.filter((s) => s.row === row).map((s) => toWorld(s.x, s.y)).reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a));
    return hall(x, z, 0.5);
  });

/** Место для машины: середина и вдоль чего она стоит; капотом или багажником вперёд — всё равно */
export type Bay = Spot & { yaw: number };
/** Машины, на которых можно ездить: дедушкина у ворот и ещё одна в глубине двора */
export const CARS: readonly (Bay & { name: string })[] = [
  { name: "Машина дедушки", x: -9.4, z: -21.8, yaw: Math.PI / 2 },
  { name: "Синяя машина", x: -14.6, z: 13.6, yaw: 0 },
];
export const BAYS: Record<"ded" | "church", Bay> = { ded: { x: -14.4, z: -3.2, yaw: 0 }, church: { x: -14.4, z: 6.6, yaw: 0 } };
const bayAt = (b: Bay): Place => ({ x: b.x, z: b.z, feet: G });

/** Где стоят прохожие и куда прогуливаются */
export const PASSERS: Record<Exclude<Npc, "k" | "j" | "s">, { name: string; home: Place; stroll: Place | null }> = {
  edik: { name: NPCS.edik.name, home: { x: -2.75, z: 12.2, feet: -2.7 }, stroll: null },
  passer: { name: NPCS.passer.name, home: yard(-29.2, -18.7), stroll: yard(-25.4, -18.7) },
  ded: { name: NPCS.ded.name, home: yard(-7.9, -19.3), stroll: null },
  neighbour: { name: NPCS.neighbour.name, home: yard(1.6, -19.7), stroll: yard(5.6, -19.4) },
};

/** Места в саду — как в rooms_garden.py, со сдвигом SHIFT оттуда же */
const garden = (x: number, z: number, y?: number, feet = -0.27): Place => ({ x: x + 10.6, z: z + 12, feet, y });
export const GARDEN: readonly Errand[] = [
  { id: "gtree", title: "Зажгите фонарики у большой ёлки", steps: [{ kind: "use", leaves: "lantern", at: [garden(-15.6, 35.5, 0.05), garden(-11.2, 31.1, 0.05), garden(-6.8, 35.5, 0.05), garden(-11.2, 39.9, 0.05)], label: "Зажечь", text: "Рождественский сад: за церковью, через ворота в каменной стене. Поставьте четыре фонарика вокруг ёлки" }] },
  {
    id: "gfire", title: "Поддержите костёр",
    steps: [
      { kind: "take", prop: "logs", at: garden(-35.6, 36, 0.05), label: "Взять дрова", text: "В Рождественском саду, у костра, стоит поленница" },
      { kind: "give", at: garden(-33.9, 35.5, 0.4), label: "Подбросить", text: "Подбросьте дрова в костёр", says: "Разгорелся! Садитесь ближе, грейтесь." },
    ],
  },
  {
    id: "gcocoa", title: "Угостите дедушку какао",
    steps: [
      { kind: "take", prop: "cup", at: garden(-26, 33.2, 1.05), label: "Взять какао", text: "Ярмарка в Рождественском саду: ларёк «Чай и какао»" },
      { kind: "give", at: "ded", label: "Угостить", text: "Отнесите какао дедушке Ивану, он у ворот на улице", says: "Сладкое! С самого детства такого не пил." },
    ],
  },
  { id: "grink", title: "Расчистите каток", steps: [{ kind: "use", prop: "heap", at: [garden(6.6, 31.2, 0.02), garden(10.4, 34.8, 0.02), garden(13.4, 30.6, 0.02), garden(15.6, 34.6, 0.02)], label: "Убрать снег", text: "Каток в Рождественском саду, справа от ёлки. Уберите с него четыре кучки снега" }] },
  {
    id: "gslide", title: "Скатитесь с горки",
    steps: [
      { kind: "use", at: [garden(-31.6, 48.8, 0.9, 1.33)], label: "Сесть", text: "Горка в дальнем углу Рождественского сада. Поднимитесь по лестнице", says: "Держитесь крепче!" },
      { kind: "use", at: [garden(-39.2, 48.8, 0.3)], label: "Приехали!", text: "Теперь вниз, до самого конца", says: "Ух! Ещё разок?" },
    ],
  },
  { id: "gmaze", title: "Пройдите снежный лабиринт", steps: [{ kind: "use", leaves: "lantern", at: [garden(17.9, 43.4, 0.05)], label: "Поставить фонарик", text: "Лабиринт в Рождественском саду, за катком. В его дальнем углу спряталась ёлочка", says: "Нашли! Не каждый доходит." }] },
];

export const STREET: readonly Errand[] = [
  {
    id: "guest", title: "Приведите прохожего в церковь",
    steps: [
      { kind: "talk", at: "passer", label: "Пригласить", text: "Поговорите с прохожим: он гуляет по улице слева от ворот", says: "В церковь? На Рождество? А пойдёмте!" },
      { kind: "lead", who: "passer", at: desk, reach: 2.4, label: "", text: "Проводите его к столу регистрации в коридоре", says: "Как у вас красиво и тепло!" },
      { kind: "use", at: [desk], label: "Заплатить 30 баллов", text: "Заплатите за его регистрацию 30 баллов", says: "Гость записан" },
    ],
  },
  {
    id: "park", title: "Припаркуйте машину дедушки",
    steps: [
      { kind: "talk", at: "ded", label: "Помочь", text: "Поговорите с дедушкой у ворот", says: "Встал я у ворот, а заехать боюсь: вижу уже плохо. Поставьте во двор, ключи в машине!" },
      { kind: "ride", at: [bayAt(BAYS.ded)], bay: BAYS.ded, car: 0, label: "", text: "Поставьте бежевую машину на место «P» во дворе. Ворота открываются сигналом", says: "Вот это водитель! Спасибо, выручили." },
    ],
  },
  { id: "trip", title: "Прокатитесь по улице", steps: [{ kind: "ride", at: [yard(-20, -25), yard(-37, -26), yard(-10, -26), yard(16, -26)], label: "", text: "Сядьте в любую машину и проедьте через все огни на дороге" }] },
  {
    id: "taxi", title: "Подвезите соседку",
    steps: [
      { kind: "talk", at: "neighbour", label: "Предложить подвезти", text: "Поговорите с соседкой Верой на улице справа от ворот", says: "Ой, спасибо! Скользко, а мне в церковь. Подгоняйте машину!" },
      { kind: "ride", at: [yard(3.6, -24.4)], label: "", text: "Подъедьте к соседке на машине" },
      { kind: "ride", at: [bayAt(BAYS.church)], who: "neighbour", label: "", text: "Отвезите её во двор, на место «P» у крыльца", says: "Довезли как королеву! С Рождеством!" },
    ],
  },
  { id: "snow", title: "Расчистите дорожку", steps: [{ kind: "use", prop: "heap", at: [yard(-12.7, -12.6, 0.3), yard(-12.4, -8.6, 0.3), yard(-11.9, -4.6, 0.3), yard(-11.8, 0.4, 0.3), yard(-11.6, 4.8, 0.3)], label: "Убрать снег", text: "Уберите пять сугробов во дворе" }] },
  {
    id: "sand", title: "Посыпьте крыльцо песком",
    steps: [
      { kind: "take", prop: "bucket", at: yard(-9.7, 6.9, 0.3), label: "Взять ведро", text: "Возьмите ведро с песком у стены, справа от крыльца" },
      { kind: "use", leaves: "sand", at: [{ x: -9.8, z: 9.5, feet: -0.13, y: 0.1 }, { x: -9.8, z: 10.6, feet: -0.13, y: 0.1 }, yard(-11.6, 10, 0.1)], label: "Посыпать", text: "Посыпьте скользкое крыльцо в трёх местах" },
    ],
  },
  {
    id: "snowman", title: "Слепите снеговика",
    steps: [
      { kind: "use", prop: "snowball", at: [yard(-15.2, 0.8, 0.25), yard(-14.9, -7.6, 0.25), yard(-10.6, -6.4, 0.25)], label: "Скатать ком", text: "Скатайте три снежных кома во дворе" },
      { kind: "use", leaves: "snowman", at: [yard(-10.7, -11, 0.7)], label: "Слепить", text: "Соберите снеговика у ворот" },
    ],
  },
  {
    id: "birds", title: "Покормите птиц",
    steps: [
      { kind: "take", prop: "bread", at: yard(-10.2, 13, 0.5), label: "Взять хлеб", text: "Возьмите хлеб у бокового входа, во дворе" },
      { kind: "give", leaves: "feeder", at: yard(-15.3, 1.9, 1.2), label: "Покормить", text: "Насыпьте крошек в кормушку у лавочек" },
    ],
  },
  {
    id: "sled", title: "Верните санки",
    steps: [
      { kind: "take", prop: "sled", at: yard(-24.6, -19.7, 0.2), label: "Взять санки", text: "Найдите чужие санки на улице, слева от ворот" },
      { kind: "give", at: "neighbour", label: "Отдать санки", text: "Отдайте их соседке Вере", says: "Внук их второй день ищет! Спасибо!" },
    ],
  },
  { id: "lanterns", title: "Зажгите фонарики", steps: [{ kind: "use", leaves: "lantern", at: [yard(-10, -14.4, 0.4), yard(-9.6, -9.6, 0.4), yard(-9.7, -3, 0.4), yard(-9.7, 3, 0.4)], label: "Зажечь", text: "Расставьте четыре фонарика вдоль стены церкви, от ворот до входа" }] },
  {
    id: "poster", title: "Повесьте афишу",
    steps: [
      { kind: "take", prop: "poster", at: desk, label: "Взять афишу", text: "Возьмите афишу на столе регистрации в коридоре" },
      { kind: "give", leaves: "poster", at: yard(-20.6, -17.78, 1.45), label: "Повесить", text: "Повесьте её на доску объявлений на улице" },
    ],
  },
  {
    id: "flyers", title: "Раздайте приглашения",
    steps: [
      { kind: "talk", at: "ded", label: "Пригласить", text: "Пригласите дедушку Ивана", says: "Приду, если место у печки найдётся!" },
      { kind: "talk", at: "neighbour", label: "Пригласить", text: "Теперь соседку Веру", says: "С радостью! И внуков возьму." },
      { kind: "talk", at: "passer", label: "Пригласить", text: "И прохожего, он левее ворот", says: "Спасибо, давно хотел зайти." },
    ],
  },
  {
    id: "tea", title: "Согрейте прохожего чаем",
    steps: [
      { kind: "take", prop: "cup", at: hall(-2.2, 10.85, 0.81), label: "Взять чай", text: "Налейте чай в столовой" },
      { kind: "give", at: "passer", label: "Угостить", text: "Отнесите его прохожему: он гуляет слева от ворот", says: "Горячий! Вот это по-рождественски." },
    ],
  },
  { id: "cleancar", title: "Очистите машину от снега", steps: [{ kind: "use", prop: "frost", at: [yard(9.2, -19.2, 0.9), yard(10.6, -19.2, 0.95), yard(12, -19.2, 0.9)], label: "Смахнуть снег", text: "Помогите с синей машиной у обочины, справа от ворот" }] },
  { id: "carols", title: "Спойте колядку соседям", steps: [{ kind: "use", at: [yard(-17.8, -30.9, 1.3), yard(-2.3, -30.9, 1.3), yard(13.7, -30.9, 1.3)], label: "Спеть", text: "Спойте у трёх калиток через дорогу", says: "Радуйся! Христос родился!" }] },
  {
    id: "parcel", title: "Заберите посылку",
    steps: [
      { kind: "take", prop: "box", at: yard(-37.6, -19.6, 0.3), label: "Взять посылку", text: "Посылка для детей ждёт у остановки" },
      { kind: "give", leaves: "box", at: desk, label: "Поставить", text: "Отнесите её на стол регистрации" },
    ],
  },
  {
    id: "wood", title: "Отнесите дрова соседям",
    steps: [
      { kind: "take", prop: "logs", at: yard(-9.6, -7.2, 0.3), label: "Взять дрова", text: "Возьмите вязанку во дворе, у стены церкви" },
      { kind: "give", leaves: "logs", at: yard(-17.8, -30.9, 0.2), label: "Положить", text: "Отнесите к калитке через дорогу, напротив ворот" },
    ],
  },
  {
    id: "water", title: "Принесите воды из колодца",
    steps: [
      { kind: "take", prop: "water", at: yard(24.6, -19.3, 0.6), label: "Набрать воды", text: "Колодец в конце улицы, справа от ворот" },
      { kind: "give", at: "neighbour", label: "Отдать ведро", text: "Отнесите ведро соседке Вере", says: "Вода из колодца самая вкусная. Храни вас Бог!" },
    ],
  },
  {
    id: "wallet", title: "Верните кошелёк",
    steps: [
      { kind: "take", prop: "wallet", at: yard(7.6, -19, 0.1), label: "Поднять кошелёк", text: "На улице справа от ворот кто-то обронил кошелёк" },
      { kind: "give", at: "ded", label: "Вернуть", text: "Отдайте его дедушке Ивану у ворот", says: "Мой! А я уж не надеялся. Есть честные люди." },
    ],
  },
  {
    id: "bags", title: "Донесите сумки",
    steps: [
      { kind: "talk", at: "neighbour", label: "Помочь", text: "Предложите помощь соседке Вере", says: "Сумки у обочины, а дом мой через дорогу." },
      { kind: "take", prop: "bags", at: yard(0, -19, 0.3), label: "Взять сумки", text: "Возьмите сумки рядом с ней" },
      { kind: "give", leaves: "bags", at: yard(-2.3, -30.9, 0.2), label: "Поставить", text: "Отнесите к калитке через дорогу" },
    ],
  },
  {
    id: "trash", title: "Уберите мусор",
    steps: [
      { kind: "use", prop: "litter", at: [yard(-14.6, -19, 0.1), yard(-13.4, -14.6, 0.1), yard(-10.4, -1, 0.1), yard(-12.4, 7.6, 0.1), yard(-10.6, 8, 0.1)], label: "Поднять", text: "Соберите пять бумажек у ворот и во дворе" },
      { kind: "use", at: [yard(-11.3, 12.1, 0.8)], label: "Выбросить", text: "Выбросьте всё в урну в глубине двора" },
    ],
  },
];

export const CHURCH: readonly Errand[] = [
  { id: "register", title: "Зарегистрируйтесь за баллы", steps: [{ kind: "use", at: [desk], label: "Заплатить 100 баллов", text: "Стол регистрации в коридоре у гардероба. Нужно 100 баллов", says: "Вы гость вечера! Значок уже в профиле" }] },
  {
    id: "tolya", title: "Помогите брату Анатолию",
    steps: [
      { kind: "talk", at: "j", label: "Помочь", text: "Найдите брата Анатолия и предложите помощь", says: "О, спасибо! Коробка во дворе у крыльца, её бы в столовую." },
      { kind: "take", prop: "box", at: yard(-11.3, 7.2, 0.3), label: "Взять коробку", text: "Коробка стоит во дворе, у крыльца" },
      { kind: "give", leaves: "box", at: hall(2.6, 13.6, 0.3), label: "Поставить", text: "Отнесите её в столовую, в дальний угол у стеллажей" },
      { kind: "talk", at: "j", label: "Готово!", text: "Скажите брату Анатолию, что всё на месте", says: "Вот это помощь! От души, братан." },
    ],
  },
  { id: "thanks", title: "Поблагодарите дядю Колю", steps: [{ kind: "talk", at: "k", label: "Сказать спасибо", text: "Найдите дядю Колю: он где-то прибирает", says: "Да что вы, мне в радость! С Рождеством вас." }] },
  { id: "candles", title: "Зажгите свечи", steps: [{ kind: "use", leaves: "candle", at: sills, label: "Зажечь свечу", text: "Зажгите свечи на пяти подоконниках в зале, со стороны двора" }] },
  { id: "songs", title: "Разложите песенники", steps: [{ kind: "use", leaves: "songbook", at: aisle(1, 2, 5, 8, 11), label: "Положить песенник", text: "Положите песенники на пять стульев у прохода в зале" }] },
  { id: "toys", title: "Соберите игрушки", steps: [{ kind: "use", prop: "toy", at: [{ x: 2.8, z: 10.6, feet: -2.7, y: 0.1 }, { x: 4.6, z: 11.2, feet: -2.7, y: 0.1 }, { x: 3.4, z: 12.4, feet: -2.7, y: 0.1 }, { x: 4.7, z: 13.4, feet: -2.7, y: 0.1 }], label: "Поднять игрушку", text: "В комнате младшей группы на нижнем этаже разбросаны четыре игрушки" }] },
  {
    id: "jar", title: "Принесите варенье снизу",
    steps: [
      { kind: "take", prop: "jar", at: { x: 0.6, z: 8.4, feet: -2.7, y: 0.085 }, label: "Взять банку", text: "Банка стоит в коридоре нижнего этажа" },
      { kind: "give", leaves: "jar", at: hall(3.74, 11.9, 0.94), label: "Поставить", text: "Отнесите её на кухню" },
    ],
  },
  {
    id: "coat", title: "Повесьте куртку гостя",
    steps: [
      { kind: "take", prop: "coat", at: hall(-2.42, 5.86, 0.72), label: "Взять куртку", text: "Кто-то забыл куртку на стуле в зале" },
      { kind: "give", at: hall(-6.1, 8.3, 1.4), label: "Повесить", text: "Повесьте её на вешалку в коридоре" },
    ],
  },
  { id: "mics", title: "Проверьте микрофоны", steps: [{ kind: "use", at: [hall(-1.9, -4.4, 1.3), hall(1.9, -4.4, 1.3)], label: "Раз, два, три", text: "Скажите «раз, два, три» с обеих сторон сцены", says: "Раз, два, три. Слышно хорошо!" }] },
  {
    id: "teak", title: "Отнесите чай дяде Коле",
    steps: [
      { kind: "take", prop: "cup", at: hall(-2.2, 10.85, 0.81), label: "Взять чай", text: "Налейте чай в столовой" },
      { kind: "give", at: "k", label: "Угостить", text: "Отнесите чай дяде Коле", says: "С мятой? Ох, спасибо! Посижу минутку." },
    ],
  },
  {
    id: "pie", title: "Подайте пирог к столу",
    steps: [
      { kind: "take", prop: "pie", at: hall(3.74, 11.9, 0.94), label: "Взять пирог", text: "Пирог стоит на кухне" },
      { kind: "give", leaves: "pie", at: hall(0.35, 13.65, 0.82), label: "Поставить", text: "Поставьте его на стол в столовой" },
    ],
  },
  {
    id: "attic", title: "Принесите игрушки с чердака",
    steps: [
      { kind: "take", prop: "box", at: attic(1.2, -0.7, 0.1), label: "Взять коробку", text: "Ёлочные игрушки лежат на чердаке. Туда ведёт железная лестница за церковью" },
      { kind: "give", leaves: "box", at: yard(15.2, 25.6, 0.23), label: "Поставить", text: "Отнесите коробку в беседку в саду" },
    ],
  },
  { id: "tinsel", title: "Развесьте фонарики в саду", steps: [{ kind: "use", leaves: "lantern", at: [yard(14.2, 22.2, 0.4), yard(16.3, 22.2, 0.4), yard(-9.6, 26.6, 0.4), yard(17.9, 22.6, 0.4)], label: "Поставить фонарик", text: "Поставьте четыре фонарика в саду за церковью" }] },
];
const studio = (x: number, z: number, y?: number): Place => ({ x, z, feet: -2.7, y });
const EDIK = "Эдик в студии на нижнем этаже: дверь у молодёжного зала";
const shot = (id: ThingId, y = 0): Place => {
  const t = thingsFor("").find((x) => x.id === id)!;
  return hall(t.x, t.z, t.y + y);
};
/** Студия Эдика на нижнем этаже */
export const STUDIO: readonly Errand[] = [
  {
    id: "report", title: "Снимите репортаж",
    steps: [
      { kind: "talk", at: "edik", label: "Поговорить", text: EDIK, says: "О, привет! Мне нужен оператор. Бери камеру с белого стола" },
      { kind: "gear", at: studio(CAMERAS[1].x, CAMERAS[1].z, 0.8), label: "", text: "Возьмите камеру с белого стола в студии" },
      { kind: "film", at: [shot("lights", 0.2), shot("manger"), shot("piano", 0.2)], label: "", text: "Снимите ёлку, ясли и рояль на сцене: нажмите «Снимать» и держите в кадре две секунды" },
      { kind: "talk", at: "edik", label: "Показать запись", text: "Вернитесь к Эдику и покажите запись", says: "Вот это кадры! Всё пойдёт в ролик" },
    ],
  },
  {
    id: "montage", title: "Смонтируйте ролик",
    steps: [
      { kind: "talk", at: "edik", label: "Поговорить", text: EDIK, says: "Садись за монтаж: собери кадры по порядку и положи музыку" },
      { kind: "use", at: [studio(-1.35, 11.95, 0.95)], opens: "montage", label: "Монтировать", text: "Смонтируйте ролик за компьютером в студии", says: "Ролик готов" },
    ],
  },
  {
    id: "script", title: "Запишите сценку",
    steps: [
      { kind: "talk", at: "edik", label: "Поговорить", text: EDIK, says: "Пишем сценку! Я покажу реплику, а ты повтори в микрофон" },
      { kind: "use", at: [studio(-2.3, 13, 1.35)], opens: "script", label: "К микрофону", text: "Подойдите к микрофону у зелёного экрана", says: "Снято! Отличный дубль" },
    ],
  },
  {
    id: "chroma", title: "Снимитесь на зелёном фоне",
    steps: [
      { kind: "talk", at: "edik", label: "Поговорить", text: EDIK, says: "Вставай к зелёному экрану, подберём фон" },
      { kind: "use", at: [studio(-2.75, 13.5, 1.3)], opens: "chroma", label: "Встать в кадр", text: "Встаньте у зелёного экрана", says: "Как настоящее кино" },
    ],
  },
];
export const ERRANDS: readonly Errand[] = [...STREET, ...GARDEN, ...CHURCH, ...STUDIO];
export const errandOf = (id: string) => ERRANDS.find((e) => e.id === id);
/** Поручения так, как их показывает список заданий */
export const quests = (list: readonly Errand[]): Quest[] => list.map((e) => ({ id: e.id, title: e.title, hint: e.steps[0].text, parts: [e.id] }));
/** Место, где ждёт житель церкви или прохожий, известно только сцене */
export const isNpc = (at: Place | Npc): at is Npc => typeof at === "string";
