import type { JobMatch, Resume } from "@/lib/db/types";

import {
  MAX_ACHIEVEMENT_CHILDREN_PER_SKILL,
  MAX_PROJECT_CHILDREN_PER_SKILL,
  MAX_SECONDARY_SKILLS
} from "@/components/knowledge-graph/graph-constants";
import type {
  SkillGraphLink,
  SkillGraphModel,
  SkillGraphNode,
  VisibleSkillGraph
} from "@/components/knowledge-graph/graph-types";

interface SkillAggregate {
  name: string;
  normalized: string;
  score: number;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]/g, " ").replace(/\s+/g, " ").trim();
}

function slugify(value: string): string {
  return normalizeToken(value).replace(/\s+/g, "-") || "node";
}

function toTitleCase(value: string): string {
  return value
    .split(" ")
    .map((segment) => (segment ? segment[0].toUpperCase() + segment.slice(1) : segment))
    .join(" ");
}

function uniqueByNormalized(values: string[]): string[] {
  const map = new Map<string, string>();

  for (const value of values) {
    const trimmed = value.trim();
    const normalized = normalizeToken(trimmed);
    if (!trimmed || !normalized || map.has(normalized)) {
      continue;
    }

    map.set(normalized, trimmed);
  }

  return Array.from(map.values());
}

function skillBaseWeight(proficiency: string): number {
  switch (proficiency) {
    case "expert":
      return 3;
    case "intermediate":
      return 2;
    default:
      return 1;
  }
}

function containsNormalizedTerm(haystack: string, term: string): boolean {
  const normalizedHaystack = normalizeToken(haystack);
  return normalizedHaystack.includes(term);
}

function collectSkillAggregates(resume: Resume, jobMatches: JobMatch[]): SkillAggregate[] {
  const scoreMap = new Map<string, SkillAggregate>();

  for (const skill of resume.parsedData.skills) {
    const normalized = normalizeToken(skill.skillName);
    if (!normalized) continue;

    const existing = scoreMap.get(normalized);
    const boost = skillBaseWeight(skill.proficiency);

    if (existing) {
      existing.score += boost;
      continue;
    }

    scoreMap.set(normalized, {
      name: skill.skillName.trim(),
      normalized,
      score: boost
    });
  }

  for (const project of resume.parsedData.projects) {
    const technologies = project.technologies.map(normalizeToken).filter(Boolean);
    for (const technology of technologies) {
      const existing = scoreMap.get(technology);
      if (existing) {
        existing.score += 1.4;
      }
    }
  }

  const achievements = resume.parsedData.experience.flatMap((experience) => experience.achievements);

  for (const aggregate of scoreMap.values()) {
    for (const achievement of achievements) {
      if (containsNormalizedTerm(achievement, aggregate.normalized)) {
        aggregate.score += 0.65;
      }
    }
  }

  for (const match of jobMatches) {
    for (const matchedSkill of match.matchedSkills) {
      const normalized = normalizeToken(matchedSkill);
      const existing = scoreMap.get(normalized);
      if (existing) {
        existing.score += 0.9;
      }
    }
  }

  if (scoreMap.size === 0) {
    const fallback = uniqueByNormalized([
      ...resume.aiAnalysis.suggestedJobRoles,
      ...jobMatches.flatMap((item) => item.matchedSkills),
      ...jobMatches.flatMap((item) => item.missingSkills)
    ]);

    for (const value of fallback.slice(0, MAX_SECONDARY_SKILLS + 1)) {
      const normalized = normalizeToken(value);
      if (!normalized) continue;

      scoreMap.set(normalized, {
        name: toTitleCase(value),
        normalized,
        score: 1
      });
    }
  }

  return Array.from(scoreMap.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.name.localeCompare(b.name);
  });
}

function safeLabel(value: string, max = 58): string {
  return value.length <= max ? value : `${value.slice(0, max - 3)}...`;
}

export function buildSkillGraphModel(resume: Resume, jobMatches: JobMatch[]): SkillGraphModel {
  const aggregates = collectSkillAggregates(resume, jobMatches);

  const centerSkill = aggregates[0] ?? {
    name: "Core Skill",
    normalized: "core-skill",
    score: 1
  };

  const secondaryAggregates = aggregates.slice(1, MAX_SECONDARY_SKILLS + 1);

  const centerNodeId = `center:${slugify(centerSkill.name)}`;
  const nodes: SkillGraphNode[] = [
    {
      id: centerNodeId,
      label: centerSkill.name,
      kind: "center",
      depth: 0,
      weight: centerSkill.score
    }
  ];

  const links: SkillGraphLink[] = [];
  const secondaryNodeIds: string[] = [];
  const branchChildrenBySecondary: Record<string, string[]> = {};

  for (const [index, aggregate] of secondaryAggregates.entries()) {
    const secondaryNodeId = `secondary:${slugify(aggregate.name)}:${index}`;
    secondaryNodeIds.push(secondaryNodeId);

    nodes.push({
      id: secondaryNodeId,
      label: aggregate.name,
      kind: "secondary",
      depth: 1,
      weight: aggregate.score,
      branchId: secondaryNodeId,
      sourceRef: aggregate.normalized
    });

    links.push({
      id: `link:${centerNodeId}:${secondaryNodeId}`,
      source: centerNodeId,
      target: secondaryNodeId,
      kind: "primary"
    });

    const childIds: string[] = [];

    const matchedProjects = resume.parsedData.projects.filter((project) => {
      const hasTechMatch = project.technologies.some(
        (technology) => normalizeToken(technology) === aggregate.normalized
      );

      if (hasTechMatch) return true;

      const desc = `${project.name} ${project.description}`;
      return containsNormalizedTerm(desc, aggregate.normalized);
    });

    for (const [projectIndex, project] of matchedProjects.slice(0, MAX_PROJECT_CHILDREN_PER_SKILL).entries()) {
      const nodeId = `project:${secondaryNodeId}:${slugify(project.name)}:${projectIndex}`;
      childIds.push(nodeId);

      nodes.push({
        id: nodeId,
        label: safeLabel(project.name, 44),
        kind: "project",
        depth: 2,
        weight: 1,
        branchId: secondaryNodeId,
        sourceRef: project.name
      });

      links.push({
        id: `link:${secondaryNodeId}:${nodeId}`,
        source: secondaryNodeId,
        target: nodeId,
        kind: "project",
        branchId: secondaryNodeId
      });
    }

    const achievementPool = resume.parsedData.experience.flatMap((experience) =>
      experience.achievements.map((achievement) => ({
        text: achievement,
        company: experience.company,
        position: experience.position
      }))
    );

    const matchedAchievements = achievementPool.filter((achievement) =>
      containsNormalizedTerm(achievement.text, aggregate.normalized)
    );

    for (const [achievementIndex, achievement] of matchedAchievements
      .slice(0, MAX_ACHIEVEMENT_CHILDREN_PER_SKILL)
      .entries()) {
      const rawLabel = `${achievement.text} (${achievement.company})`;
      const nodeId = `achievement:${secondaryNodeId}:${slugify(rawLabel)}:${achievementIndex}`;
      childIds.push(nodeId);

      nodes.push({
        id: nodeId,
        label: safeLabel(rawLabel),
        kind: "achievement",
        depth: 2,
        weight: 1,
        branchId: secondaryNodeId,
        sourceRef: achievement.text
      });

      links.push({
        id: `link:${secondaryNodeId}:${nodeId}`,
        source: secondaryNodeId,
        target: nodeId,
        kind: "achievement",
        branchId: secondaryNodeId
      });
    }

    branchChildrenBySecondary[secondaryNodeId] = childIds;
  }

  const totalProjects = nodes.filter((node) => node.kind === "project").length;
  const totalAchievements = nodes.filter((node) => node.kind === "achievement").length;

  return {
    nodes,
    links,
    centerNodeId,
    secondaryNodeIds,
    branchChildrenBySecondary,
    stats: {
      totalSkills: 1 + secondaryNodeIds.length,
      totalProjects,
      totalAchievements,
      totalNodes: nodes.length,
      totalLinks: links.length
    }
  };
}

export function buildVisibleSkillGraph(
  model: SkillGraphModel,
  expandedSecondaryId: string | null
): VisibleSkillGraph {
  const visibleNodeIds = new Set<string>([model.centerNodeId, ...model.secondaryNodeIds]);

  if (expandedSecondaryId && model.branchChildrenBySecondary[expandedSecondaryId]) {
    for (const childId of model.branchChildrenBySecondary[expandedSecondaryId]) {
      visibleNodeIds.add(childId);
    }
  }

  const nodes = model.nodes.filter((node) => visibleNodeIds.has(node.id));
  const links = model.links.filter((link) => {
    if (link.kind === "primary") {
      return true;
    }

    if (!expandedSecondaryId) {
      return false;
    }

    return link.branchId === expandedSecondaryId;
  });

  return { nodes, links };
}
