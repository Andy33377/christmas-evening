import { Box, Gift, ShieldCheck, UserRound } from "lucide-react";
import type { CommsState } from "@/lib/comms/service";
import type { FriendAdminState } from "@/lib/friend/service";
import { SEATS, TABLES } from "@/lib/hall-layout";
import { VENUE } from "@/lib/venue";
import { api } from "../api";
import { Group, Line, Loading, Switch, useAdmin, useData } from "../kit";
import { AccessGroup } from "./access";
import { QueueLine } from "./comms";
import { RuleLine } from "./friend";
import { OpenToAllLine, StateSwitch } from "./seating";

export function SettingsSection() {
  const { overview, run, go } = useAdmin();
  const friend = useData<FriendAdminState>("friend");
  const comms = useData<CommsState>("comms");
  if (!friend.data || !comms.data) return <Loading offline={friend.offline} />;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Group title="Рассадка" hint="Ожидание: зал можно посмотреть, занять место нельзя. Открыто: участники выбирают места. Закрыто: брони сохраняются, новые не принимаются.">
        <div className="p-3">
          <StateSwitch />
        </div>
        <OpenToAllLine />
        <Line Icon={UserRound} title="Имена на местах" text="Гости видят, кто занял место, и могут ему написать">
          <Switch label="Имена на местах" on={overview.showNames} onChange={(on) => run(() => api("state", "PATCH", { showNames: on }), on ? "Имена видны участникам" : "Имена скрыты")} />
        </Line>
      </Group>
      <Group title="Тайный друг" hint="Парню всегда достаётся девушка. Девушкам может достаться кто угодно.">
        <RuleLine data={friend.data} refresh={friend.refresh} />
        <Line Icon={Gift} title="Жеребьёвка и запреты" chevron onClick={() => go("friend")} />
      </Group>
      <Group title="Рассылки" hint="Когда очередь выключена, ни одно сообщение от UserBot не уходит.">
        <QueueLine data={comms.data} refresh={comms.refresh} />
      </Group>
      {overview.role === "SUPERADMIN" && <AccessGroup />}
      <Group title="О приложении" hint={VENUE.confirmed ? undefined : "Расстановка столов точная, а высота стен, сцены и двор вокруг церкви примерные."}>
        <Line Icon={ShieldCheck} title="Ваша роль" text={overview.role === "SUPERADMIN" ? "Все разделы, пары Тайного друга и выдача доступа" : "Все разделы и пары Тайного друга"} value={overview.role === "SUPERADMIN" ? "Главный" : "Администратор"} />
        <Line Icon={Box} title="Зал" value={`${TABLES.length} столов, ${SEATS.length} мест`} />
      </Group>
    </div>
  );
}
