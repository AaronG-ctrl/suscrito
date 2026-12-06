import { headers } from "next/headers";
import { WelcomeFlow } from "@/components/landing/WelcomeFlow";

export default async function HomePage() {
  const headerStore = await headers();
  const autoRedirect = headerStore.get("x-suscrito-authenticated") === "1";

  return <WelcomeFlow autoRedirect={autoRedirect} />;
}
