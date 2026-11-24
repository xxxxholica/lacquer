"use client";

import { useEffect, ViewTransition } from "react";
import { useRouter } from "next/navigation";
import { DEFAULT_MY_USERNAME } from "@/constants/catalogDiscs";
import { formatProfilePath } from "@/lib/handle";
import {
  hasSubstantiveDisc,
  localStorageDiscRepository,
} from "@/lib/repository/discRepository";

export default function StudioRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    const existing = localStorageDiscRepository.loadMyDisc();
    const targetUsername =
      existing && hasSubstantiveDisc(existing)
        ? existing.username
        : DEFAULT_MY_USERNAME;
    router.replace(formatProfilePath(targetUsername));
  }, [router]);

  return (
    <ViewTransition enter="page-fade" exit="page-fade" default="none">
      <div className="h-dvh w-full bg-[#FAFAFA] flex items-center justify-center font-mono text-xs text-[#666666]">
        OPENING YOUR MASTER DISC...
      </div>
    </ViewTransition>
  );
}
