import { createFileRoute } from "@tanstack/react-router";
import { cronAutorizado } from "@/lib/segredo";

// Dispara os alertas do Telegram. Chamado pelo pg_cron:
//  - 1x por dia com {"mode":"daily"}: resumo dos dias fechados (vendas pela Conciliação, anúncios pela tela Anúncios)
//  - a cada 5 min com {"mode":"sales"}: só reenvia o que ficou pendente ou falhou (o nome ficou de quando era
//    uma mensagem por venda)
export const Route = createFileRoute("/api/public/hooks/telegram-alerts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!(await cronAutorizado(request))) {
          return new Response("unauthorized", { status: 401 });
        }

        let mode: "sales" | "daily" = "sales";
        try {
          const text = await request.text();
          const body = text ? (JSON.parse(text) as { mode?: string }) : null;
          if (body?.mode === "daily") mode = "daily";
        } catch {
          mode = "sales";
        }

        const { runTelegramAlerts } = await import("@/lib/telegram-alerts.server");
        try {
          return Response.json(await runTelegramAlerts(mode));
        } catch (e) {
          return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
        }
      },
    },
  },
});
