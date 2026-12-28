/**
 * Голос на прогулке, как рация: пока держат кнопку, пишется кусок до восьми секунд, отпустили — он уходит всем в зале.
 * Ничего не хранится: сервер сразу пересылает, телефоны проигрывают один раз.
 */
export const VOICE_MS = 8000;
/** Короче этого — случайное касание, не отправляем */
const LEAST_MS = 350;
/** Столько знаков base64 принимает сервер */
export const VOICE_MAX = 120_000;
export type VoiceMime = "audio/mp4" | "audio/webm";

let stream: MediaStream | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

/** Отпустить микрофон */
export function closeMic() {
  clearTimeout(idle);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

const base64 = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });

/** Начать запись. Возвращает, как её закончить; бросает, если микрофон не дали */
export async function talk(send: (mime: VoiceMime, data: string) => void): Promise<() => void> {
  clearTimeout(idle);
  if (!stream?.active) stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mime: VoiceMime = MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "audio/webm";
  const recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 24_000 });
  const parts: Blob[] = [];
  const from = Date.now();
  recorder.ondataavailable = (e) => void parts.push(e.data);
  recorder.onstop = () => {
    // телефон держит значок микрофона, пока дорожка жива: не говорят — отпускаем
    idle = setTimeout(closeMic, 20_000);
    if (Date.now() - from < LEAST_MS) return;
    void base64(new Blob(parts, { type: mime })).then((data) => data && data.length <= VOICE_MAX && send(mime, data));
  };
  recorder.start();
  const stop = () => {
    clearTimeout(limit);
    if (recorder.state !== "inactive") recorder.stop();
  };
  const limit = setTimeout(stop, VOICE_MS);
  return stop;
}
