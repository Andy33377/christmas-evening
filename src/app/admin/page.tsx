import { AdminApp } from "./admin-app";

export const metadata = { title: "Управление рассадкой" };

export default function AdminPage() {
  return <AdminApp botUsername={process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? ""} />;
}
