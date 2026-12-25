/**
 * Какая фигурка сидит на месте в 3D: парень или девушка — по имени на нём. Так попросил организатор.
 * Это только картинка: нигде не сохраняется, в «Тайном друге» и списках не используется.
 */
export type Figure = "man" | "woman" | "any";

const set = (s: string) => new Set(s.split(" "));
const MEN = set(
  "александр алексей анатолий андрей антон аркадий арсений артем артемий артур богдан борис вадим валентин валерий валера василий вася виктор виталий витя влад владимир владислав володя вова всеволод вячеслав гавриил геннадий гена георгий герман глеб гриша григорий давид дан даниил данил данила даниэль денис дима дмитрий евгений егор елисей ефим захар иван ваня игнат игорь илья иосиф ион кирилл коля константин костя лев леня леонид леша лука макар максим марк матвей миша михаил мирон назар никита николай олег павел паша петр петя платон ренат рома роман ростислав руслан савва савелий самуил святослав семен сергей сережа слава станислав стас степан стефан тарас тимофей тима тимур федор федя филипп эдуард эдик эмиль эрик юра юрий яков ярослав толя леха серега " +
    "alex alexandr alexei alexey andrei andrey anton artur artiom bogdan boris daniel daniil david denis dima dmitri dmitry dumitru eduard evgeni gheorghe ghenadie grigore ilie ilia ilya ion iurie ivan john kirill konstantin leonid lev luca maxim maksim mark matvei michael mihai mihail misha nichita nikita nicolae nikolai oleg pavel petru petr radu roman ruslan samuel sergei sergey sergiu stanislav stefan stepan timofei timur vadim valentin vasile victor viktor vitalie vitalii vlad vladimir vladislav yuri yaroslav",
);
const WOMEN = set(
  "аделина агата аделя аида алевтина александра алена алеся алина алиса алла альбина амалия анастасия ангелина анжела анжелика анна аня антонина арина ася валентина валерия варвара варя василиса вера вероника вика виктория виолетта виталина галина галя дана даниэла дарина дарья даша диана дина ева евгения евдокия екатерина катя елена лена елизавета лиза есения жанна злата зоя инга инна ира ирина карина каролина кира клавдия кристина ксения ксюша лада лариса лера лидия лида лика лилия лиля любовь люба людмила люда мадлен маргарита рита марина мария маша марта мила милана милена мирослава надежда надя наталия наталья наташа ника нина нелли нонна оксана олеся ольга оля полина раиса рая регина римма роза руфь сабина светлана света серафима снежана софия софья соня стефания таисия тамара таня татьяна тома ульяна устинья эвелина элина элла эльвира эмилия эмма эсфирь юлия юля яна ярослава настя рахиль николь мишель " +
    "alexandra alina alice alisa ana anastasia angela anna arina cristina daria diana doina ecaterina ekaterina elena elizabeth emilia eva evelina galina inna irina iulia julia karina kristina ksenia lidia ludmila lilia maria marina mariana natalia natalya nicole nina olesea olga oxana polina sofia svetlana tamara tatiana veronica victoria viktoria yana yulia",
);
/** Не один человек, а несколько: пусть за столом сидят и парни, и девушки */
const MANY = /^(семь[яиею]|команд|групп|гост|стол|друз|родител|дет[ия]|молод|музыкант|хор|служ|организат|резерв|для$|family|team)/;

const surname = (w: string): Figure | null =>
  /(ова|ева|ина|ына|ская|цкая|ная|ova|eva|ina|skaya|scaia)$/.test(w) ? "woman" : /(ов|ев|ин|ын|ский|цкий|ской|ный|ov|ev|in|sky|skii|schi)$/.test(w) ? "man" : null;

export function figureFor(name: string | undefined): Figure {
  const words = (name ?? "").toLowerCase().replaceAll("ё", "е").match(/\p{L}+/gu) ?? [];
  if (!words.length || words.some((w) => MANY.test(w))) return "any";
  const only = (found: (Figure | null)[]): Figure | null => {
    const kinds = new Set(found.filter(Boolean));
    return kinds.size === 1 ? [...kinds][0] : kinds.size ? "any" : null;
  };
  return (
    only(words.map((w) => (MEN.has(w) ? "man" : WOMEN.has(w) ? "woman" : null))) ??
    // редкое имя: «Саша Петрова» понятно по фамилии, «Мелания Кац» — по окончанию имени
    only(words.map(surname)) ??
    (words.some((w) => /^(саш|жен|вал)[аяи]$/.test(w)) || words.some((w) => /(ых|их)$/.test(w)) ? "any" : /[ая]$|a$/.test(words[0]!) ? "woman" : /[бвгджзйклмнпрстфхцчшщ]$|[bcdfghklmnprstvxz]$/.test(words[0]!) ? "man" : "any")
  );
}

/** Кто сидит на каждом занятом и подписанном месте */
export const seatFigures = (seats: { id: string; status: string; name?: string; reservedFor?: string; note?: string }[]) => {
  const m: Record<string, Figure> = {};
  for (const s of seats) {
    const who = s.status === "reserved" ? (s.reservedFor ?? s.note) : s.status === "taken" ? s.name : undefined;
    if (who || s.status === "taken") m[s.id] = figureFor(who);
  }
  return m;
};
