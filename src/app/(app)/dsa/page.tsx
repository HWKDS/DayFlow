import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getLocalDateKey } from "@/lib/date";
import { ensureUserSettings } from "@/services/bootstrap";
import {
  getProblemsWithProgress,
  getTopicsSummary,
} from "@/services/dsa.service";
import { getAnalyticsData } from "@/services/analytics.service";
import { DSAClient } from "@/components/dsa/DSAClient";

export const dynamic = "force-dynamic";

export default async function DSAPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const settings = await ensureUserSettings(session.userId);
  const todayDate = getLocalDateKey(new Date(), settings.timezone);

  const [topicsSummary, problems, analytics] = await Promise.all([
    getTopicsSummary(session.userId),
    getProblemsWithProgress(session.userId),
    getAnalyticsData(session.userId),
  ]);

  return (
    <DSAClient
      initialTopics={topicsSummary.topics}
      initialProblems={problems}
      initialActiveTopic={topicsSummary.activeTopic}
      initialTotalSolved={topicsSummary.totalSolved}
      initialTotalProblems={topicsSummary.totalProblems}
      initialHeatmap={analytics.dsa.heatmap}
      initialDifficulty={analytics.dsa.difficulty}
      initialStreak={analytics.streak.current}
      todayDate={todayDate}
    />
  );
}
