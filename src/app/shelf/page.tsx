import { ViewTransition } from "react";
import { TopGalleryPage } from "@/components/gallery/TopGalleryPage";

export default function ShelfPage() {
  return (
    <ViewTransition enter="page-fade" exit="page-fade" default="none">
      <TopGalleryPage />
    </ViewTransition>
  );
}
