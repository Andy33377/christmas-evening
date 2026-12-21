import { VENUE } from "@/lib/venue";
import { api } from "../api";
import { Btn, Card, Segmented, useAdmin } from "../kit";
import { StateSwitch } from "./seating";

export function SettingsSection() {
  const { overview, run, go } = useAdmin();
  return (
    <>
      <Card title="Рассадка" hint="Ожидание: зал можно посмотреть, бронировать нельзя. Открыто: участники выбирают места. Закрыто: брони сохраняются, новые не принимаются.">
        <StateSwitch />
      </Card>
      <Card title="Имена на занятых местах" hint="Когда имена скрыты, участники видят только, что место занято. Включайте, если гости согласны, что их имя увидят остальные.">
        <Segmented
          label="Имена на занятых местах"
          value={overview.showNames ? "on" : "off"}
          options={[
            { id: "off", label: "Скрыты" },
            { id: "on", label: "Показаны" },
          ]}
          onChange={(v) => run(() => api("state", "PATCH", { showNames: v === "on" }), v === "on" ? "Имена видны участникам" : "Имена скрыты")}
        />
      </Card>
      <Card title="3D-зал" hint={VENUE.confirmed ? "Размеры зала подтверждены." : "Расстановка столов точная, а высота стен, сцены и оформление примерные. Уточнить их можно по фотографиям и замерам зала."} />
      <Card title="Права" hint={overview.role === "SUPERADMIN" ? "Вы главный администратор: можете раскрыть пары Тайного друга." : "Вы администратор. Пары Тайного друга видит только главный администратор."}>
        <Btn onClick={() => go("friend")}>Открыть «Тайный друг»</Btn>
      </Card>
    </>
  );
}
