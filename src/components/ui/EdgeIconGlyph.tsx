"use client";

import {
  AudioLines,
  CloudRain,
  Dices,
  Disc3,
  Film,
  Flame,
  GitBranch,
  Heart,
  Mic,
  Moon,
  Sparkles,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { EdgeIconId } from "@/lib/edgeIcon";

const EDGE_ICON_COMPONENTS: Record<EdgeIconId, LucideIcon> = {
  roots: GitBranch,
  sound: AudioLines,
  voice: Mic,
  mood: Sparkles,
  night: Moon,
  rain: CloudRain,
  impact: Zap,
  heat: Flame,
  heart: Heart,
  chance: Dices,
  memory: Film,
  dig: Disc3,
};

interface EdgeIconGlyphProps {
  icon: EdgeIconId;
  className?: string;
  strokeWidth?: number;
}

export function EdgeIconGlyph({
  icon,
  className = "w-3.5 h-3.5",
  strokeWidth = 1.85,
}: EdgeIconGlyphProps) {
  const Icon = EDGE_ICON_COMPONENTS[icon];
  return <Icon aria-hidden="true" className={className} strokeWidth={strokeWidth} />;
}
