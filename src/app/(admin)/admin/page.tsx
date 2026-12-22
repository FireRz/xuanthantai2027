import { salesVisible } from "@/server/services/viewer-sales";
import { SalesSwitch } from "./sales-switch";
export default async function AdminHomePage() {
  return (
    <div>
      <h1 className="text-xl font-semibold">Tổng quan</h1>
      <SalesSwitch enabled={await salesVisible()} />
    </div>
  );
}
