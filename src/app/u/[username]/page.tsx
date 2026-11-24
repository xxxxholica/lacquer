import { Suspense, ViewTransition } from "react";
import { DiscWorkspace } from "@/components/disc/DiscWorkspace";
import {
  CURATED_DISCS,
  getCuratedDiscByUsername,
} from "@/constants/catalogDiscs";

export async function generateStaticParams() {
  return CURATED_DISCS.map((disc) => ({
    username: disc.username,
  }));
}

async function UserDiscRouteContent({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username: rawUsername } = await params;
  let decodedUsername = rawUsername;
  try {
    decodedUsername = decodeURIComponent(rawUsername);
  } catch {
    decodedUsername = rawUsername;
  }

  const curated = getCuratedDiscByUsername(decodedUsername);

  return (
    <ViewTransition
      key={decodedUsername}
      enter="page-fade"
      exit="page-fade"
      default="none"
    >
      <DiscWorkspace
        routeUsername={decodedUsername}
        initialCatalogDisc={curated}
      />
    </ViewTransition>
  );
}

export default function UserDiscPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  return (
    <Suspense
      fallback={
        <ViewTransition exit="page-fade" default="none">
          <div className="h-dvh w-full bg-[#FAFAFA] flex items-center justify-center font-mono text-xs text-[#666666]">
            LOADING DISC...
          </div>
        </ViewTransition>
      }
    >
      <UserDiscRouteContent params={params} />
    </Suspense>
  );
}
