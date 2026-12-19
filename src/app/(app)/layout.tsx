import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ensureUserSettings } from "@/services/bootstrap";
import { AppShell } from "@/components/layout/AppShell";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const settings = await ensureUserSettings(session.userId);

  return (
    <AppShell
      userEmail={session.email}
      userName={session.name}
      taskCategories={settings.taskCategories}
      defaultPriority={settings.defaultPriority}
    >
      {children}
    </AppShell>
  );
}
