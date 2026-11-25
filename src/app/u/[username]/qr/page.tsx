import { Suspense, ViewTransition } from "react";
import { ShareCdPage } from "@/components/disc/ShareCdPage";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";
import {
  CURATED_DISCS,
  getCuratedDiscByUsername,
} from "@/constants/catalogDiscs";

export async function generateStaticParams() {
  return CURATED_DISCS.map((disc) => ({
    username: disc.username,
  }));
}

async function UserQrRouteContent({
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
      key={`qr-${decodedUsername}`}
      enter="page-fade"
      exit="page-fade"
      default="none"
    >
      <ShareCdPage
        routeUsername={decodedUsername}
        initialCatalogDisc={curated}
      />
    </ViewTransition>
  );
}

export default function UserQrPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  return (
    <Suspense
      fallback={
        <ViewTransition exit="page-fade" default="none">
          <DiscLoadingScreen />
        </ViewTransition>
      }
    >
      <UserQrRouteContent params={params} />
    </Suspense>
  );
}
