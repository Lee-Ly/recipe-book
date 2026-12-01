import { redirect } from "next/navigation";
import AccessSettings from "@/components/AccessSettings";
import PasswordGate from "@/components/PasswordGate";
import { getAccess } from "@/lib/access";
import { getRole } from "@/lib/auth";

export default async function AccessPage() {
  const role = await getRole();
  if (role !== "owner") {
    if (role === "guest") redirect("/");
    return <PasswordGate />;
  }
  const access = await getAccess();
  return (
    <>
      <AccessSettings initial={{ enabled: access.enabled, password: access.password }} />
    </>
  );
}
