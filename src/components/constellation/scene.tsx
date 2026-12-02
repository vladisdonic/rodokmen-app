"use client";

import { memo } from "react";
import { motion, type Transition } from "motion/react";
import type { EdgeKind, LayoutNode } from "@/lib/constellation-layout";
import type { LifeStatus } from "@/lib/people";
import { C, SANS, SERIF } from "./theme";

export type NodeView = {
  node: LayoutNode;
  name: string;
  shortName: string;
  initials: string;
  role: string;
  lifespan: string;
  place: string;
  status: LifeStatus;
  needsName: boolean;
  /** Partner na tej istej dráhe ako jeho manžel/ka (teta, bratranec…) – meno až v Detaile. */
  sideInLaw: boolean;
};

type LineStyle = {
  stroke: string;
  strokeWidth: number;
  opacity: number;
  strokeLinecap?: "round";
  strokeDasharray?: string;
};

const EDGE_STYLE: Record<Exclude<EdgeKind, "partner">, LineStyle> = {
  parent: { stroke: C.parent, strokeWidth: 1.2, opacity: 0.5 },
  child: { stroke: C.child, strokeWidth: 2, strokeLinecap: "round", strokeDasharray: "0.1 6", opacity: 0.9 },
  sibling: { stroke: C.ink3, strokeWidth: 1, strokeDasharray: "5 5", opacity: 0.6 },
};

type EdgeProps = {
  from: { x: number; y: number };
  to: { x: number; y: number };
  kind: EdgeKind;
  ring: number;
  dim: boolean;
  transition: Transition;
};

export const Edge = memo(function Edge({ from, to, kind, ring, dim, transition }: EdgeProps) {
  const points = { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
  const fade = (ring >= 3 ? 0.55 : 1) * (dim ? 0.2 : 1);
  // --ring riadi oneskorenie intra (čiary sa dokresľujú po dráhach).
  const introStyle = { "--ring": ring } as React.CSSProperties;

  if (kind === "partner") {
    // Dvojitá žltá čiara: široký ťah a v ňom tenký vo farbe pozadia.
    return (
      <g className="edge" opacity={fade} style={{ ...introStyle, transition: "opacity 200ms ease-out" }}>
        <motion.line initial={false} animate={points} transition={transition} stroke={C.spouse} strokeWidth={4.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <motion.line initial={false} animate={points} transition={transition} stroke={C.night} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
      </g>
    );
  }
  const { opacity, ...style } = EDGE_STYLE[kind];
  return (
    <motion.line
      initial={false}
      animate={points}
      transition={transition}
      {...style}
      opacity={opacity * fade}
      vectorEffect="non-scaling-stroke"
      className="edge"
      style={{ ...introStyle, transition: "opacity 200ms ease-out" }}
    />
  );
});

/** Kde je popis voči bodu – podľa uhla, aby texty smerovali von zo stredu. */
function labelPlacement(node: LayoutNode) {
  if (node.ring === 0) return "below" as const;
  const angle = ((node.angle % 360) + 540) % 360 - 180;
  if (angle <= -35 && angle >= -145) return "above" as const;
  if (node.ring === 1 || (angle >= 35 && angle <= 145)) return "below" as const;
  return Math.abs(angle) < 90 ? ("right" as const) : ("left" as const);
}

/** Druhý riadok pod menom: rola voči pohľadu a roky, ďalej od stredu menej. */
function subtitle(view: NodeView, ring: number, isCenter: boolean, compact: boolean) {
  const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");
  if (compact) return ring <= 1 ? view.role : "";
  if (isCenter) return join(view.role, view.lifespan, view.place);
  if (ring <= 1) return join(view.role, view.needsName ? "doplniť meno" : view.lifespan);
  if (view.needsName) return "doplniť meno";
  return ring === 2 ? view.lifespan : "";
}

const ROLE_COLOR: Partial<Record<EdgeKind, string>> = { partner: C.spouse, child: C.child };

type StarProps = {
  view: NodeView;
  isCenter: boolean;
  isSelected: boolean;
  dim: boolean;
  transition: Transition;
  onSelect: (id: number) => void;
  onCenter: (id: number) => void;
  onHover: (id: number | null) => void;
};

export const Star = memo(function Star({ view, isCenter, isSelected, dim, transition, onSelect, onCenter, onHover }: StarProps) {
  const { node } = view;
  const ring = node.ring;
  const radius = isCenter ? 11 : ring === 1 ? 7 : ring === 2 ? 5 : ring === 3 ? 3.8 : 2.6;
  const label = `${view.name}${view.role ? `, ${view.role}` : ""}${view.lifespan ? `, ${view.lifespan.replace(" – ", "–")}` : ""}`;

  return (
    <motion.g initial={false} animate={{ x: node.x, y: node.y }} transition={transition}>
      <g
        className="star"
        style={{ "--ring": ring } as React.CSSProperties}
        data-dim={dim || undefined}
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-pressed={isSelected}
        onClick={() => onSelect(node.id)}
        onDoubleClick={() => onCenter(node.id)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect(node.id);
          }
        }}
        onPointerEnter={() => onHover(node.id)}
        onPointerLeave={() => onHover(null)}
        onFocus={() => onHover(node.id)}
        onBlur={() => onHover(null)}
      >
        <circle r={Math.max(radius + 10, 16)} fill="transparent" />
        <g className="dot">
          {isCenter && (
            <g fill={C.accent}>
              <circle r={46} opacity={0.06} />
              <circle r={28} opacity={0.14} />
            </g>
          )}
          {isSelected && !isCenter && <circle r={radius * 3.1} fill={C.accent} opacity={0.16} />}
          <g className={ring <= 3 ? "not-detail" : undefined}>
            <Dot status={view.status} radius={radius} isCenter={isCenter} isSelected={isSelected} ring={ring} />
          </g>
          {ring <= 3 && (
            <g className="detail-only">
              <circle
                r={isCenter ? 22 : 15}
                fill={isCenter ? C.accent : C.raised}
                stroke={isSelected ? C.accent : view.status === "alive" ? C.ink : C.edge3}
                strokeWidth={1.5}
                strokeDasharray={view.status === "unknown" ? "3 3" : undefined}
              />
              <text
                textAnchor="middle"
                y={isCenter ? 7 : 4.5}
                fontFamily={SERIF}
                fontSize={isCenter ? 19 : 13}
                fill={isCenter ? C.night : C.portrait}
              >
                {view.initials}
              </text>
            </g>
          )}
        </g>
        {/* Obe varianty v DOM, prepína ich CSS podľa šírky – bez preblesknutia po načítaní na mobile. */}
        <StarLabel view={view} isCenter={isCenter} radius={radius} compact={false} />
        <StarLabel view={view} isCenter={isCenter} radius={radius} compact />
      </g>
    </motion.g>
  );
});

/** Mobil (`compact`): krstné mená, len rola, mená od 3. dráhy až pri priblížení. */
function StarLabel({ view, isCenter, radius, compact }: { view: NodeView; isCenter: boolean; radius: number; compact: boolean }) {
  const { node } = view;
  const ring = node.ring;
  const placement = labelPlacement(node);
  const nameSize = compact
    ? isCenter ? 20 : ring === 1 ? 15 : 11
    : isCenter ? 24 : ring === 1 ? 17 : ring === 2 ? 15 : 11;
  const nameFont = (compact ? ring >= 2 : ring >= 3) && !isCenter ? SANS : SERIF;
  const nameColor = ring >= 3 ? C.ink3 : C.ink;
  const roleColor = isCenter ? C.accent : (node.kind && ROLE_COLOR[node.kind]) ?? C.ink3;
  // Z diaľky (úroveň Rodina) len mená bližšej rodiny; partneri tiet a bratrancov až v Detaile.
  const far = ring >= 4 || (ring === 3 && (compact || !node.direct)) || view.sideInLaw ? "far" : "";

  const sub = subtitle(view, ring, isCenter, compact);
  const detailSub = compact ? "" : [view.lifespan, view.place].filter(Boolean).join(" · ");

  const gap = radius + 12;
  const anchor = placement === "left" ? "end" : placement === "right" ? "start" : "middle";
  const nameX = placement === "left" ? -gap : placement === "right" ? gap : 0;
  const nameY =
    placement === "above" ? -gap - (sub ? 2 : 0) : placement === "below" ? gap + nameSize * 0.75 : nameSize * 0.32;
  const subY = placement === "above" ? nameY - nameSize * 0.85 : nameY + 16;

  return (
    <g
      className={`lbl ${compact ? "lbl-compact" : "lbl-wide"} ${far}`}
      textAnchor={anchor}
      style={{ paintOrder: "stroke" }}
      stroke={C.night}
      strokeWidth={4}
      strokeLinejoin="round"
    >
      <text x={nameX} y={nameY} fontFamily={nameFont} fontSize={nameSize} fill={nameColor}>
        {compact ? view.shortName : view.name}
      </text>
      {sub && (
        <text x={nameX} y={subY} fontFamily={SANS} fontSize={isCenter ? 12 : 11} fill={view.needsName && !isCenter ? C.ink3 : roleColor}>
          {sub}
        </text>
      )}
      {!sub && detailSub && (
        <text className="detail-only" x={nameX} y={subY} fontFamily={SANS} fontSize={10} fill={C.ink3}>
          {detailSub}
        </text>
      )}
    </g>
  );
}

function Dot({
  status,
  radius,
  isCenter,
  isSelected,
  ring,
}: {
  status: LifeStatus;
  radius: number;
  isCenter: boolean;
  isSelected: boolean;
  ring: number;
}) {
  if (isCenter) return <circle r={radius} fill={C.accent} />;
  if (isSelected) return <circle r={radius} fill={C.night} stroke={C.accent} strokeWidth={2} />;
  if (ring >= 4) return <circle r={radius} fill={C.parent} opacity={0.6} />;
  const stroke = ring >= 3 ? C.ink2 : C.ink;
  if (status === "alive") return <circle r={radius} fill={C.ink} />;
  return (
    <circle
      r={radius}
      fill="none"
      stroke={stroke}
      strokeWidth={1.5}
      strokeDasharray={status === "unknown" ? "2 2" : undefined}
    />
  );
}
