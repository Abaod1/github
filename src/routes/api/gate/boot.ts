import { createFileRoute } from "@tanstack/react-router";
import { handleBoot } from "@/lib/sitr/gate.server";

export const Route = createFileRoute("/api/gate/boot")({
  server: {
    handlers: {
      GET: ({ request }) => handleBoot(request),
    },
  },
});
