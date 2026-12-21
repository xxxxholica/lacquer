import { ViewTransition } from "react";
import { IntroducePage } from "@/components/intro/IntroducePage";

export default function HomePage() {
  return (
    <ViewTransition enter="page-fade" exit="page-fade" default="none">
      <IntroducePage />
    </ViewTransition>
  );
}
