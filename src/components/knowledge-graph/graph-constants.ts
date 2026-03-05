export const MAX_SECONDARY_SKILLS = 12;
export const MAX_PROJECT_CHILDREN_PER_SKILL = 4;
export const MAX_ACHIEVEMENT_CHILDREN_PER_SKILL = 5;

export const GRAPH_COLORS = {
  background: "#020617",
  linkPrimary: "#334155",
  linkSecondary: "#1e293b",
  centerFill: "#0ea5e9",
  centerStroke: "#bae6fd",
  secondaryFill: "#10b981",
  secondaryStroke: "#a7f3d0",
  projectFill: "#3b82f6",
  projectStroke: "#bfdbfe",
  achievementFill: "#f59e0b",
  achievementStroke: "#fde68a",
  labelPrimary: "#e2e8f0",
  labelSecondary: "#94a3b8"
} as const;

export const GRAPH_RADIUS = {
  center: 34,
  secondary: 22,
  project: 16,
  achievement: 14
} as const;

export const GRAPH_PHYSICS = {
  primaryDistance: 150,
  tertiaryDistance: 92,
  chargeCenter: -780,
  chargeSecondary: -340,
  chargeLeaf: -160,
  velocityDecay: 0.32,
  alphaDecay: 0.08,
  alphaMin: 0.015,
  centerForceStrength: 0.04
} as const;
