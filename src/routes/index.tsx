import { createFileRoute } from "@tanstack/react-router";
import { SitrApp } from "@/components/sitr/app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <SitrApp />;
}
