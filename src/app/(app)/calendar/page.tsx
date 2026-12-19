import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getLocalDateKey } from "@/lib/date";
import { ensureUserSettings } from "@/services/bootstrap";
import { getCalendarMonth } from "@/services/calendar.service";
import { getTaskHistory } from "@/services/task.service";
import { CalendarClient } from "@/components/calendar/CalendarClient";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const settings = await ensureUserSettings(session.userId);
  const today = getLocalDateKey(new Date(), settings.timezone);
  const [year, month] = today.split("-").map(Number);

  const [calendar, history] = await Promise.all([
    getCalendarMonth(session.userId, year, month),
    getTaskHistory(session.userId, 100),
  ]);

  return (
    <CalendarClient
      initialYear={calendar.year}
      initialMonth={calendar.month}
      initialToday={calendar.today}
      initialDays={calendar.days}
      historyOccurrences={history.occurrences}
      historyCompletedTasks={history.completedOneTimeTasks}
    />
  );
}
