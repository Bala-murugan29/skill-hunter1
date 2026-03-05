import type { SimulationLinkDatum, SimulationNodeDatum } from "d3";

export type NodeKind = "center" | "secondary" | "project" | "achievement";
export type LinkKind = "primary" | "project" | "achievement";

export interface SkillGraphNode extends SimulationNodeDatum {
  id: string;
  label: string;
  kind: NodeKind;
  depth: 0 | 1 | 2;
  weight: number;
  branchId?: string;
  sourceRef?: string;
}

export interface SkillGraphLink extends SimulationLinkDatum<SkillGraphNode> {
  id: string;
  source: string | SkillGraphNode;
  target: string | SkillGraphNode;
  kind: LinkKind;
  branchId?: string;
}

export interface SkillGraphStats {
  totalSkills: number;
  totalProjects: number;
  totalAchievements: number;
  totalNodes: number;
  totalLinks: number;
}

export interface SkillGraphModel {
  nodes: SkillGraphNode[];
  links: SkillGraphLink[];
  centerNodeId: string;
  secondaryNodeIds: string[];
  branchChildrenBySecondary: Record<string, string[]>;
  stats: SkillGraphStats;
}

export interface VisibleSkillGraph {
  nodes: SkillGraphNode[];
  links: SkillGraphLink[];
}
