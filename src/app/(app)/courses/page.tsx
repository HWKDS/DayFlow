import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getLocalDateKey } from "@/lib/date";
import { ensureUserSettings } from "@/services/bootstrap";
import { listCourses } from "@/services/course.service";
import { CoursesClient } from "@/components/courses/CoursesClient";

export const dynamic = "force-dynamic";

export default async function CoursesPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const settings = await ensureUserSettings(session.userId);
  const todayDate = getLocalDateKey(new Date(), settings.timezone);
  const courses = await listCourses(session.userId);

  return <CoursesClient initialCourses={courses} todayDate={todayDate} />;
}
