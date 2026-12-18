import { Suspense, ViewTransition } from "react";
import { StaticDiscRouteView } from "@/components/disc/StaticDiscRouteView";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";

export default function DiscPage() {
  return (
    <Suspense
      fallback={
        <ViewTransition exit="page-fade" default="none">
          <DiscLoadingScreen />
        </ViewTransition>
      }
    >
      <ViewTransition enter="page-fade" exit="page-fade" default="none">
        <StaticDiscRouteView mode="disc" />
      </ViewTransition>
    </Suspense>
  );
}
