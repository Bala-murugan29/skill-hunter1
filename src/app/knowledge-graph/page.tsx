"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { SkillForceGraph } from "@/components/knowledge-graph/skill-force-graph";
import {
  buildSkillGraphModel,
  buildVisibleSkillGraph
} from "@/components/knowledge-graph/graph-transform";
import type { JobMatch, Resume } from "@/lib/db/types";

interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export default function KnowledgeGraphPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resume, setResume] = useState<Resume | null>(null);
  const [jobMatches, setJobMatches] = useState<JobMatch[]>([]);
  const [expandedSecondaryId, setExpandedSecondaryId] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const resumeId = params.get("resumeId");
    const userId = params.get("userId");

    if (!resumeId || !userId) {
      setError("Missing resumeId or userId in query params.");
      setLoading(false);
      return;
    }

    const fetchData = async () => {
      try {
        const resumeRes = await fetch(
          `/api/resumes?resumeId=${encodeURIComponent(resumeId)}&userId=${encodeURIComponent(userId)}`
        );

        const resumePayload = (await resumeRes.json()) as ApiResponse<Resume[]>;

        if (!resumeRes.ok || !resumePayload.success) {
          throw new Error(resumePayload.error ?? "Failed to load resume data.");
        }

        const selectedResume = resumePayload.data?.[0];
        if (!selectedResume) {
          throw new Error("No resume found for the provided resumeId and userId.");
        }

        setResume(selectedResume);

        const matchRes = await fetch(
          `/api/job-matches?resumeId=${encodeURIComponent(resumeId)}&userId=${encodeURIComponent(userId)}`
        );

        if (!matchRes.ok) {
          setJobMatches([]);
          return;
        }

        const matchPayload = (await matchRes.json()) as ApiResponse<JobMatch[]>;
        if (matchPayload.success && Array.isArray(matchPayload.data)) {
          setJobMatches(matchPayload.data);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load knowledge graph.");
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
  }, []);

  const graphModel = useMemo(() => {
    if (!resume) return null;
    return buildSkillGraphModel(resume, jobMatches);
  }, [resume, jobMatches]);

  useEffect(() => {
    if (!graphModel) {
      setExpandedSecondaryId(null);
      return;
    }

    if (expandedSecondaryId && graphModel.secondaryNodeIds.includes(expandedSecondaryId)) {
      return;
    }

    setExpandedSecondaryId(null);
  }, [graphModel, expandedSecondaryId]);

  const visibleGraph = useMemo(() => {
    if (!graphModel) return null;
    return buildVisibleSkillGraph(graphModel, expandedSecondaryId);
  }, [graphModel, expandedSecondaryId]);

  const secondarySkillNodes = useMemo(() => {
    if (!graphModel) return [];
    return graphModel.nodes.filter((node) => node.kind === "secondary");
  }, [graphModel]);

  const expandedBranchCount = useMemo(() => {
    if (!graphModel || !expandedSecondaryId) return 0;
    return graphModel.branchChildrenBySecondary[expandedSecondaryId]?.length ?? 0;
  }, [graphModel, expandedSecondaryId]);

  const expandedSkillLabel = useMemo(() => {
    if (!expandedSecondaryId || !graphModel) return "None selected";
    const node = graphModel.nodes.find((item) => item.id === expandedSecondaryId);
    return node?.label ?? "None selected";
  }, [expandedSecondaryId, graphModel]);

  const handleToggleSecondary = (nodeId: string) => {
    setExpandedSecondaryId((current) => (current === nodeId ? null : nodeId));
  };

  if (loading) {
    return (
      <section className="section-pad flex min-h-screen items-center justify-center bg-slate-950">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-600 border-t-cyan-400" />
          <p className="mt-4 text-slate-300">Building your skill graph...</p>
        </div>
      </section>
    );
  }

  if (error || !resume) {
    return (
      <section className="section-pad bg-slate-950">
        <div className="container-shell max-w-2xl">
          <Link href="/dashboard" className="inline-flex text-sm font-semibold text-cyan-300 hover:text-cyan-200 hover:underline">
            ← Back to Dashboard
          </Link>

          <div className="mt-6 rounded-xl border border-red-800 bg-red-950/40 p-6">
            <h1 className="font-heading text-xl font-bold text-red-200">Unable to Load Knowledge Graph</h1>
            <p className="mt-2 text-red-300">{error ?? "Resume data not found."}</p>
          </div>
        </div>
      </section>
    );
  }

  if (!graphModel || !visibleGraph) {
    return (
      <section className="section-pad bg-slate-950">
        <div className="container-shell max-w-2xl">
          <Link href="/dashboard" className="inline-flex text-sm font-semibold text-cyan-300 hover:text-cyan-200 hover:underline">
            ← Back to Dashboard
          </Link>
          <div className="mt-6 rounded-xl border border-slate-700 bg-slate-900 p-6">
            <h1 className="font-heading text-xl font-bold text-slate-100">Graph Data Is Not Available</h1>
            <p className="mt-2 text-slate-300">Please upload a resume with skill data to generate the graph.</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <section className="section-pad border-b border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950">
        <div className="container-shell">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <Link href="/dashboard" className="inline-flex text-sm font-semibold text-cyan-300 hover:text-cyan-200 hover:underline">
                ← Back to Dashboard
              </Link>
              <h1 className="mt-4 font-heading text-3xl font-bold text-slate-100 md:text-4xl">Skill Knowledge Graph</h1>
              <p className="mt-2 text-slate-300">
                Center node is your strongest skill. Click a secondary skill to reveal linked project and achievement evidence.
              </p>
            </div>
            <div className="rounded-xl border border-cyan-900/70 bg-slate-900 px-4 py-3 text-right shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-cyan-300">Candidate</p>
              <p className="text-xl font-bold text-slate-100">{resume.parsedData.personalInfo.name}</p>
              <p className="mt-1 text-xs text-slate-400">Quality {resume.aiAnalysis.overallQuality}/100</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section-pad pt-6">
        <div className="container-shell space-y-6">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Skill Nodes</p>
              <p className="mt-2 text-2xl font-bold text-slate-100">{graphModel.stats.totalSkills}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Project Nodes</p>
              <p className="mt-2 text-2xl font-bold text-slate-100">{graphModel.stats.totalProjects}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Achievement Nodes</p>
              <p className="mt-2 text-2xl font-bold text-slate-100">{graphModel.stats.totalAchievements}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Expanded Branch</p>
              <p className="mt-2 text-sm font-bold text-cyan-300">{expandedSkillLabel}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Visible Nodes</p>
              <p className="mt-2 text-2xl font-bold text-slate-100">{visibleGraph.nodes.length}</p>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
              <SkillForceGraph
                model={graphModel}
                expandedSecondaryId={expandedSecondaryId}
                onToggleSecondary={handleToggleSecondary}
              />
            </div>

            <aside className="space-y-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Secondary Skills</h2>
                <p className="mt-2 text-xs text-slate-400">Click a skill to reveal child nodes.</p>

                <div className="mt-3 space-y-2">
                  {secondarySkillNodes.map((node) => {
                    const isActive = node.id === expandedSecondaryId;
                    const branchSize = graphModel.branchChildrenBySecondary[node.id]?.length ?? 0;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => handleToggleSecondary(node.id)}
                        className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition ${
                          isActive
                            ? "border-cyan-500 bg-cyan-950/50 text-cyan-200"
                            : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500 hover:bg-slate-800"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{node.label}</span>
                          <span className="text-xs text-slate-400">{branchSize}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Interaction Mode</h3>
                <p className="mt-2 text-xs text-slate-400">Single branch expansion with stable bounce force physics.</p>
                <p className="mt-3 text-sm text-slate-200">
                  Expanded children: <span className="font-semibold text-cyan-300">{expandedBranchCount}</span>
                </p>
                <p className="mt-2 text-xs text-slate-400">Drag nodes to inspect local clusters. Click outside and re-click to collapse.</p>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </main>
  );
}
