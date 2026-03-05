"use client";

import * as d3 from "d3";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  GRAPH_COLORS,
  GRAPH_PHYSICS,
  GRAPH_RADIUS
} from "@/components/knowledge-graph/graph-constants";
import { buildVisibleSkillGraph } from "@/components/knowledge-graph/graph-transform";
import type {
  NodeKind,
  SkillGraphLink,
  SkillGraphModel,
  SkillGraphNode
} from "@/components/knowledge-graph/graph-types";

interface SkillForceGraphProps {
  model: SkillGraphModel;
  expandedSecondaryId: string | null;
  onToggleSecondary: (nodeId: string) => void;
}

interface HoveredNode {
  x: number;
  y: number;
  label: string;
  kind: NodeKind;
  details?: string;
}

function getNodeRadius(node: SkillGraphNode, expandedSecondaryId: string | null): number {
  if (node.kind === "center") return GRAPH_RADIUS.center;
  if (node.kind === "secondary") {
    return node.id === expandedSecondaryId ? GRAPH_RADIUS.secondary + 3 : GRAPH_RADIUS.secondary;
  }
  if (node.kind === "project") return GRAPH_RADIUS.project;
  return GRAPH_RADIUS.achievement;
}

function getNodeFill(node: SkillGraphNode): string {
  switch (node.kind) {
    case "center":
      return GRAPH_COLORS.centerFill;
    case "secondary":
      return GRAPH_COLORS.secondaryFill;
    case "project":
      return GRAPH_COLORS.projectFill;
    default:
      return GRAPH_COLORS.achievementFill;
  }
}

function getNodeStroke(node: SkillGraphNode): string {
  switch (node.kind) {
    case "center":
      return GRAPH_COLORS.centerStroke;
    case "secondary":
      return GRAPH_COLORS.secondaryStroke;
    case "project":
      return GRAPH_COLORS.projectStroke;
    default:
      return GRAPH_COLORS.achievementStroke;
  }
}

function shortLabel(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 3)}...` : value;
}

export function SkillForceGraph({
  model,
  expandedSecondaryId,
  onToggleSecondary
}: SkillForceGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 960, height: 600 });
  const [hovered, setHovered] = useState<HoveredNode | null>(null);
  const lastPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());

  const visibleGraph = useMemo(
    () => buildVisibleSkillGraph(model, expandedSecondaryId),
    [model, expandedSecondaryId]
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const updateSize = () => {
      const width = Math.max(320, Math.round(element.clientWidth));
      const height = Math.max(430, Math.round(width * 0.62));
      setSize({ width, height });
    };

    updateSize();

    const observer = new ResizeObserver(() => {
      updateSize();
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const svgElement = svgRef.current;
    if (!svgElement) return;

    const { width, height } = size;
    const nodes: SkillGraphNode[] = visibleGraph.nodes.map((node) => ({ ...node }));
    const links: SkillGraphLink[] = visibleGraph.links.map((link) => ({ ...link }));

    const previousPositions = lastPositionsRef.current;
    const nodeById = new Map(nodes.map((node) => [node.id, node]));

    const centerNode = nodeById.get(model.centerNodeId);
    if (centerNode) {
      centerNode.fx = width / 2;
      centerNode.fy = height / 2;
      centerNode.x = width / 2;
      centerNode.y = height / 2;
    }

    const secondaryNodes = nodes.filter((node) => node.kind === "secondary");

    secondaryNodes.forEach((node, index) => {
      const last = previousPositions.get(node.id);
      if (last) {
        node.x = last.x;
        node.y = last.y;
        return;
      }

      const angle = (Math.PI * 2 * index) / Math.max(1, secondaryNodes.length);
      const orbit = Math.min(width, height) * 0.28;
      node.x = width / 2 + orbit * Math.cos(angle);
      node.y = height / 2 + orbit * Math.sin(angle);
    });

    nodes.forEach((node) => {
      if (node.kind === "project" || node.kind === "achievement") {
        const last = previousPositions.get(node.id);
        if (last) {
          node.x = last.x;
          node.y = last.y;
          return;
        }

        const parent = node.branchId ? nodeById.get(node.branchId) : undefined;
        node.x = (parent?.x ?? width / 2) + (Math.random() - 0.5) * 90;
        node.y = (parent?.y ?? height / 2) + (Math.random() - 0.5) * 90;
      }
    });

    const svg = d3.select(svgElement);
    svg.selectAll("*").remove();
    svg.attr("viewBox", `0 0 ${width} ${height}`);

    const root = svg.append("g").attr("class", "kg-root");

    const linkLayer = root.append("g").attr("class", "kg-links");
    const nodeLayer = root.append("g").attr("class", "kg-nodes");

    const linkSelection = linkLayer
      .selectAll<SVGLineElement, SkillGraphLink>("line")
      .data(links, (d) => d.id)
      .join("line")
      .attr("stroke", (d) => (d.kind === "primary" ? GRAPH_COLORS.linkPrimary : GRAPH_COLORS.linkSecondary))
      .attr("stroke-width", (d) => (d.kind === "primary" ? 2.2 : 1.6))
      .attr("stroke-opacity", (d) => (d.kind === "primary" ? 0.8 : 0.65));

    const nodeSelection = nodeLayer
      .selectAll<SVGGElement, SkillGraphNode>("g")
      .data(nodes, (d) => d.id)
      .join("g")
      .attr("class", "kg-node")
      .style("cursor", (d) => (d.kind === "secondary" ? "pointer" : "default"));

    nodeSelection
      .append("circle")
      .attr("r", (d) => getNodeRadius(d, expandedSecondaryId))
      .attr("fill", (d) => getNodeFill(d))
      .attr("stroke", (d) => getNodeStroke(d))
      .attr("stroke-width", (d) =>
        d.kind === "secondary" && d.id === expandedSecondaryId ? 4 : d.kind === "center" ? 3 : 2
      )
      .attr("opacity", 0.96);

    nodeSelection
      .append("text")
      .text((d) => {
        if (d.kind === "center") return shortLabel(d.label, 20);
        if (d.kind === "secondary") return shortLabel(d.label, 16);
        return shortLabel(d.label, 14);
      })
      .attr("text-anchor", "middle")
      .attr("dy", (d) =>
        d.kind === "center" || d.kind === "secondary"
          ? getNodeRadius(d, expandedSecondaryId) + 15
          : getNodeRadius(d, expandedSecondaryId) + 13
      )
      .attr("fill", (d) => (d.kind === "center" || d.kind === "secondary" ? GRAPH_COLORS.labelPrimary : GRAPH_COLORS.labelSecondary))
      .attr("font-size", (d) => (d.kind === "center" ? 12 : 11))
      .attr("font-weight", (d) => (d.kind === "center" || d.kind === "secondary" ? 700 : 500));

    const dragBehavior = d3
      .drag<SVGGElement, SkillGraphNode>()
      .on("start", (event, d) => {
        if (d.kind === "center") return;
        if (!event.active) {
          simulation.alphaTarget(0.2).restart();
        }
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", (event, d) => {
        if (d.kind === "center") return;
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (d.kind === "center") return;
        if (!event.active) {
          simulation.alphaTarget(0);
        }
        d.fx = null;
        d.fy = null;
      });

    nodeSelection.call(dragBehavior);

    nodeSelection
      .attr("tabindex", (d) => (d.kind === "secondary" ? 0 : -1))
      .attr("role", (d) => (d.kind === "secondary" ? "button" : null))
      .attr("aria-label", (d) => {
        if (d.kind !== "secondary") return null;
        return `${d.label}, ${d.id === expandedSecondaryId ? "collapse" : "expand"}`;
      })
      .on("click", (_event, d) => {
        if (d.kind === "secondary") {
          onToggleSecondary(d.id);
        }
      })
      .on("keydown", (event, d) => {
        if (d.kind !== "secondary") return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onToggleSecondary(d.id);
        }
      })
      .on("mouseenter", (event, d) => {
        setHovered({
          x: event.clientX,
          y: event.clientY,
          label: d.label,
          kind: d.kind,
          details:
            d.kind === "secondary"
              ? "Click to expand or collapse this branch"
              : d.kind === "project"
                ? "Project evidence for selected skill"
                : d.kind === "achievement"
                  ? "Achievement evidence for selected skill"
                  : "Highest weighted skill in your profile"
        });
      })
      .on("mousemove", (event) => {
        setHovered((prev) => (prev ? { ...prev, x: event.clientX, y: event.clientY } : prev));
      })
      .on("mouseleave", () => {
        setHovered(null);
      });

    const simulation = d3
      .forceSimulation(nodes)
      .force(
        "link",
        d3
          .forceLink<SkillGraphNode, SkillGraphLink>(links)
          .id((d) => d.id)
          .distance((d) => (d.kind === "primary" ? GRAPH_PHYSICS.primaryDistance : GRAPH_PHYSICS.tertiaryDistance))
          .strength((d) => (d.kind === "primary" ? 0.7 : 0.82))
      )
      .force(
        "charge",
        d3.forceManyBody<SkillGraphNode>().strength((node) => {
          if (node.kind === "center") return GRAPH_PHYSICS.chargeCenter;
          if (node.kind === "secondary") return GRAPH_PHYSICS.chargeSecondary;
          return GRAPH_PHYSICS.chargeLeaf;
        })
      )
      .force(
        "collision",
        d3
          .forceCollide<SkillGraphNode>()
          .radius((node) => getNodeRadius(node, expandedSecondaryId) + 12)
          .iterations(2)
      )
      .force("x", d3.forceX(width / 2).strength(GRAPH_PHYSICS.centerForceStrength))
      .force("y", d3.forceY(height / 2).strength(GRAPH_PHYSICS.centerForceStrength))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .velocityDecay(GRAPH_PHYSICS.velocityDecay)
      .alphaDecay(GRAPH_PHYSICS.alphaDecay)
      .alphaMin(GRAPH_PHYSICS.alphaMin)
      .alpha(0.95);

    simulation.on("tick", () => {
      if (centerNode) {
        centerNode.fx = width / 2;
        centerNode.fy = height / 2;
      }

      linkSelection
        .attr("x1", (d) => (d.source as SkillGraphNode).x ?? width / 2)
        .attr("y1", (d) => (d.source as SkillGraphNode).y ?? height / 2)
        .attr("x2", (d) => (d.target as SkillGraphNode).x ?? width / 2)
        .attr("y2", (d) => (d.target as SkillGraphNode).y ?? height / 2);

      nodeSelection.attr("transform", (d) => `translate(${d.x ?? width / 2}, ${d.y ?? height / 2})`);
    });

    return () => {
      simulation.stop();
      nodes.forEach((node) => {
        if (typeof node.x === "number" && typeof node.y === "number") {
          previousPositions.set(node.id, { x: node.x, y: node.y });
        }
      });
      if (previousPositions.size > 180) {
        const keep = new Map(Array.from(previousPositions.entries()).slice(-180));
        lastPositionsRef.current = keep;
      }
    };
  }, [size, visibleGraph, expandedSecondaryId, onToggleSecondary, model.centerNodeId]);

  return (
    <div className="relative">
      <div
        ref={containerRef}
        className="min-h-[430px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950"
      >
        <svg
          ref={svgRef}
          className="h-full w-full"
          aria-label="Skill relationship graph"
        />
      </div>

      {hovered && (
        <div
          className="pointer-events-none fixed z-50 max-w-xs rounded-lg border border-slate-700 bg-slate-900/95 px-3 py-2 text-xs text-slate-100 shadow-xl"
          style={{ left: hovered.x + 12, top: hovered.y + 12 }}
        >
          <p className="font-semibold text-slate-100">{hovered.label}</p>
          <p className="mt-1 text-slate-300">{hovered.kind}</p>
          {hovered.details && <p className="mt-1 text-slate-400">{hovered.details}</p>}
        </div>
      )}
    </div>
  );
}
