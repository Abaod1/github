import { createFileRoute } from "@tanstack/react-router";
import { handlePulse } from "@/lib/sitr/gate.server";

export const Route = createFileRoute("/api/gate/pulse")({
  server: {
    handlers: {
      GET: ({ request }) => handlePulse(request),
    },
  },
});
