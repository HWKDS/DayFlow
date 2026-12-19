import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAnalyticsData } from "@/services/analytics.service";
import { AnalyticsClient } from "@/components/analytics/AnalyticsClient";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const data = await getAnalyticsData(session.userId);
  return <AnalyticsClient data={data} />;
}
