"use client";

import { useEffect, ViewTransition } from "react";
import { useRouter } from "next/navigation";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";
import { formatCreatedDiscPath, formatNewDiscPath } from "@/lib/handle";
import { localStorageDiscRepository } from "@/lib/repository/discRepository";

export default function StudioRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    const created = localStorageDiscRepository.listCreatedDiscs();
    const targetPath =
      created.length > 0
        ? formatCreatedDiscPath(created[0].id)
        : formatNewDiscPath();
    router.replace(targetPath);
  }, [router]);

  return (
    <ViewTransition enter="page-fade" exit="page-fade" default="none">
      <DiscLoadingScreen label="OPENING YOUR MASTER DISC..." />
    </ViewTransition>
  );
}
