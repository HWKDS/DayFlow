import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getLocalDateKey } from "@/lib/date";
import { ensureUserSettings } from "@/services/bootstrap";
import {
  ensureRecurringOccurrencesForDate,
  listTasks,
} from "@/services/task.service";
import { TasksClient } from "@/components/tasks/TasksClient";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const settings = await ensureUserSettings(session.userId);
  const todayDate = getLocalDateKey(new Date(), settings.timezone);

  const [tasks, occurrences] = await Promise.all([
    listTasks(session.userId, { status: "all" }),
    settings.autoGenerateRecurring
      ? ensureRecurringOccurrencesForDate(session.userId, todayDate)
      : Promise.resolve([]),
  ]);

  return (
    <TasksClient
      initialTasks={tasks}
      initialOccurrences={occurrences}
      categories={settings.taskCategories}
      todayDate={todayDate}
    />
  );
}
