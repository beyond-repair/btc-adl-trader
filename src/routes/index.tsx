import { createFileRoute } from "@tanstack/react-router";
import { Terminal } from "@/components/trading/Terminal";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <Terminal />;
}
