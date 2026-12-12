import LandingPage from "./pages/LandingPage";

// Cached and rebuilt at most every 5 minutes (ISR) instead of rendering for
// every visitor. Admin saves refresh it immediately (lib/revalidateSite).
export const revalidate = 300;

export default function Home() {
  return <LandingPage />;
}
