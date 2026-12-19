import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getProblemsWithProgress } from "@/services/dsa.service";
import { listVisualizerSolutions } from "@/services/visualizer.service";
import { VisualizerClient } from "@/components/visualizer/VisualizerClient";

export const dynamic = "force-dynamic";

export default async function VisualizerPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const sp = await searchParams;
  const [problems, solutions] = await Promise.all([
    getProblemsWithProgress(session.userId),
    listVisualizerSolutions(session.userId),
  ]);

  return (
    <VisualizerClient
      problems={problems}
      initialSolutions={solutions}
      initialSlug={sp.slug}
    />
  );
}
