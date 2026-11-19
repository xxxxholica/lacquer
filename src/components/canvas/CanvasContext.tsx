"use client";

import { createContext, useContext } from "react";

interface CanvasActionsContextValue {
  readOnly: boolean;
  onSelectTrack: (nodeId: string) => void;
  onCutNextFromNode: (parentNodeId: string) => void;
  onEditNode: (nodeId: string) => void;
  onEditEdge: (edgeId: string) => void;
  onOpenAddRoot: () => void;
}

const CanvasActionsContext = createContext<CanvasActionsContextValue | null>(
  null
);

export function CanvasActionsProvider({
  value,
  children,
}: {
  value: CanvasActionsContextValue;
  children: React.ReactNode;
}) {
  return (
    <CanvasActionsContext.Provider value={value}>
      {children}
    </CanvasActionsContext.Provider>
  );
}

export function useCanvasActions(): CanvasActionsContextValue {
  const ctx = useContext(CanvasActionsContext);
  if (!ctx) {
    throw new Error(
      "useCanvasActions must be used inside CanvasActionsProvider"
    );
  }
  return ctx;
}
