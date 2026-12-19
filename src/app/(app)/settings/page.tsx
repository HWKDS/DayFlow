import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ensureUserSettings } from "@/services/bootstrap";
import { SettingsClient } from "@/components/settings/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const settings = await ensureUserSettings(session.userId);

  return (
    <SettingsClient
      initialSettings={{
        dailyDsaTarget: settings.dailyDsaTarget,
        timezone: settings.timezone,
        theme: settings.theme,
        autoScheduleDsa: settings.autoScheduleDsa,
        topicOrder: settings.topicOrder,
        taskCategories: settings.taskCategories,
        defaultPriority: settings.defaultPriority,
        autoGenerateRecurring: settings.autoGenerateRecurring,
      }}
    />
  );
}
