// Motor de alertas do Telegram (canal de SAÍDA).
// Uma mensagem por dia (agendamento diário), com as vendas da véspera pela Conciliação (telegram_vendas →
// mp_reconciliation) e os anúncios que ficaram negativos na tela Anúncios (telegram_anuncios → anuncios_margem):
// os mesmos números das telas, lidos como servidor (ticket 30: int-01, int-02, int-05). O agendamento de 5 em 5
// minutos só reenvia o que falhou. Regras: venda sem custo nunca vira alerta de margem, cada dia sai uma vez
// (deduplicado no banco), só conta vendas depois da ativação, respeita o teto por hora e tenta de novo até 6 vezes.

import type { SupabaseClient } from "@supabase/supabase-js";
import { destinoTelegram } from "./telegram-destino.ts";
import {
  anunciosNegativos,
  classificarVendas,
  diaSP,
  diasDaJanela,
  mensagemDoDia,
  somarDias,
  type AnuncioDia,
  type AnunciosDoDia,
  type EstadoAnuncio,
  type VendaDia,
} from "./telegram-resumo.ts";

/** Tipo gravado em telegram_alert_log; os quatro antigos ficam só no histórico. */
export type AlertType = "resumo_diario" | "margem_baixa" | "prejuizo" | "anuncio_negativo" | "sem_custo_resumo";

type Config = {
  owner_id: string;
  is_active: boolean;
  allowed_chat_id: string | null;
  alert_chat_id: string | null;
  alert_margem_baixa: boolean;
  alert_prejuizo: boolean;
  alert_anuncio_negativo: boolean;
  alert_sem_custo_resumo: boolean;
  margem_minima_pct: number;
  max_alertas_hora: number;
  alerts_started_at: string | null;
};

const TG_API = "https://api.telegram.org";
/** Janela da tela Anúncios no filtro "30 dias": de ontem − 29 a ontem. */
const DIAS_ANUNCIOS = 30;

function botToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TELEGRAM_KEY || null;
}

async function tgSend(chatId: string, text: string): Promise<void> {
  const token = botToken();
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN não configurado");
  // "-100…:146" manda ao tópico 146 do grupo (telegram-destino.ts).
  const destino = destinoTelegram(chatId);
  if (!destino) throw new Error("Destino do Telegram inválido: use o ID do chat, ou ID:tópico (ex.: -1001234567890:146)");
  const res = await fetch(`${TG_API}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...destino,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  const body = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  if (!res.ok || !body?.ok) {
    throw new Error(`Telegram ${res.status}: ${body?.description ?? "falha no envio"}`);
  }
}

async function loadConfigs(db: SupabaseClient): Promise<Config[]> {
  const { data, error } = await db
    .from("telegram_config")
    .select(
      "owner_id, is_active, allowed_chat_id, alert_chat_id, alert_margem_baixa, alert_prejuizo, alert_anuncio_negativo, alert_sem_custo_resumo, margem_minima_pct, max_alertas_hora, alerts_started_at",
    )
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as Config[];
}

function chatOf(cfg: Config): string | null {
  return cfg.alert_chat_id || cfg.allowed_chat_id || null;
}

function hojeSP(): string {
  return diaSP(new Date());
}

/** Vendas da Conciliação dos dias pedidos (servidor, sem usuário: o custo vem do dono da conta). */
async function vendasDosDias(db: SupabaseClient, cfg: Config, de: string, ate: string): Promise<VendaDia[]> {
  const { data, error } = await db.rpc("telegram_vendas", {
    _owner_id: cfg.owner_id,
    _from: de,
    _to: ate,
    _since: cfg.alerts_started_at,
  });
  if (error) throw new Error(`telegram_vendas: ${error.message}`);
  return (data ?? []) as unknown as VendaDia[];
}

/** Anúncios da tela Anúncios (30 dias até ontem) contra o que já foi avisado. Não grava nada. */
async function anunciosDoDia(db: SupabaseClient, cfg: Config, ontem: string): Promise<AnunciosDoDia> {
  const { data, error } = await db.rpc("telegram_anuncios", {
    _owner_id: cfg.owner_id,
    _from: somarDias(ontem, -(DIAS_ANUNCIOS - 1)),
    _to: ontem,
  });
  if (error) throw new Error(`telegram_anuncios: ${error.message}`);
  const { data: estados, error: erroEstado } = await db
    .from("telegram_ad_alert_state")
    .select("account_id, item_id, is_negative")
    .eq("owner_id", cfg.owner_id);
  if (erroEstado) throw new Error(`estado dos anúncios: ${erroEstado.message}`);
  return anunciosNegativos((data ?? []) as unknown as AnuncioDia[], (estados ?? []) as EstadoAnuncio[]);
}

/**
 * Enfileira o resumo de cada dia fechado ainda sem resumo (até 7 dias, nunca antes da ativação). Todo dia
 * processado fica registrado: com mensagem, "pendente"; sem nada a avisar, "suprimido". Assim um dia não é
 * resumido duas vezes. Os anúncios entram só no resumo de ontem.
 */
async function queueResumoDiario(db: SupabaseClient, cfg: Config): Promise<number> {
  if (!cfg.alerts_started_at) return 0;
  const querVendas = cfg.alert_prejuizo || cfg.alert_margem_baixa || cfg.alert_sem_custo_resumo;
  if (!querVendas && !cfg.alert_anuncio_negativo) return 0;

  const hoje = hojeSP();
  const ontem = somarDias(hoje, -1);
  const janela = diasDaJanela(hoje, cfg.alerts_started_at);
  if (!janela.length) return 0;
  const { data: feitos, error: erroFeitos } = await db
    .from("telegram_alert_log")
    .select("ref_key")
    .eq("owner_id", cfg.owner_id)
    .eq("alert_type", "resumo_diario")
    .in("ref_key", janela);
  if (erroFeitos) throw new Error(`resumos feitos: ${erroFeitos.message}`);
  const jaFeitos = new Set((feitos ?? []).map((f) => (f as { ref_key: string }).ref_key));
  const dias = janela.filter((d) => !jaFeitos.has(d));
  if (!dias.length) return 0;

  const porDia = new Map<string, VendaDia[]>(dias.map((d) => [d, []]));
  if (querVendas) {
    for (const v of await vendasDosDias(db, cfg, dias[0], dias[dias.length - 1])) porDia.get(diaSP(v.order_date))?.push(v);
  }
  const anuncios = cfg.alert_anuncio_negativo && dias.includes(ontem) ? await anunciosDoDia(db, cfg, ontem) : null;
  const janelaAnuncios = { de: somarDias(ontem, -(DIAS_ANUNCIOS - 1)), ate: ontem };

  const linhas = dias.map((dia) => {
    const vendas = querVendas ? classificarVendas(porDia.get(dia) ?? [], cfg) : null;
    const doDia = dia === ontem ? anuncios : null;
    const message = mensagemDoDia({ dia, vendas, anuncios: doDia, cfg, desde: cfg.alerts_started_at, janelaAnuncios });
    const tipo: AlertType = "resumo_diario";
    return {
      owner_id: cfg.owner_id,
      alert_type: tipo,
      ref_key: dia,
      status: message ? "pendente" : "suprimido",
      last_error: message ? null : "Nada a avisar",
      message,
      payload: {
        vendas: vendas?.total ?? null,
        prejuizo: vendas?.prejuizo.map((v) => String(v.order_id)) ?? [],
        margem_baixa: vendas?.margemBaixa.map((v) => String(v.order_id)) ?? [],
        sem_custo: vendas?.semCusto.vendas ?? null,
        sem_aliquota: vendas?.semAliquota ?? null,
        anuncios_negativos: doDia?.novos.map((a) => a.item_id) ?? [],
      },
    };
  });

  const { data: inserted, error: insErr } = await db
    .from("telegram_alert_log")
    .upsert(linhas, { onConflict: "owner_id,alert_type,ref_key", ignoreDuplicates: true })
    .select("id, status");
  if (insErr) throw new Error(`enfileirar resumo: ${insErr.message}`);

  // O estado dos anúncios só muda depois que o resumo de ontem ficou gravado: se a gravação falhar,
  // o anúncio ainda é avisado na próxima rodada.
  // Duas gravações: num lote misto o supabase-js manda nulo na coluna que falta e apagaria o last_alert_at.
  if (anuncios && anuncios.estados.length) {
    const agora = new Date().toISOString();
    const novos = new Set(anuncios.novos.map((a) => `${a.account_id}|${a.item_id}`));
    const avisados = anuncios.estados.filter((e) => novos.has(`${e.account_id}|${e.item_id}`));
    const outros = anuncios.estados.filter((e) => !novos.has(`${e.account_id}|${e.item_id}`));
    for (const lote of [
      avisados.map((e) => ({ owner_id: cfg.owner_id, ...e, last_alert_at: agora })),
      outros.map((e) => ({ owner_id: cfg.owner_id, ...e })),
    ]) {
      if (!lote.length) continue;
      const { error: erroEstado } = await db
        .from("telegram_ad_alert_state")
        .upsert(lote, { onConflict: "owner_id,account_id,item_id" });
      if (erroEstado) throw new Error(`estado dos anúncios: ${erroEstado.message}`);
    }
  }
  return (inserted ?? []).filter((r) => (r as { status: string }).status === "pendente").length;
}

/** Envia o que está pendente (ou falhou) respeitando o teto por hora; o que passar fica para a hora seguinte. */
async function flushPending(
  db: SupabaseClient,
  cfg: Config,
): Promise<{ enviados: number; erros: number }> {
  const chatId = chatOf(cfg);
  if (!chatId) return { enviados: 0, erros: 0 };

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: sentLastHour, error: erroConta } = await db
    .from("telegram_alert_log")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", cfg.owner_id)
    .eq("status", "enviado")
    .gte("sent_at", hourAgo);
  if (erroConta) throw new Error(erroConta.message);

  const budget = Math.max(0, Number(cfg.max_alertas_hora ?? 20) - (sentLastHour ?? 0));
  if (budget <= 0) return { enviados: 0, erros: 0 };

  const { data: pend, error } = await db
    .from("telegram_alert_log")
    .select("id, alert_type, message, attempts")
    .eq("owner_id", cfg.owner_id)
    .in("status", ["pendente", "erro"])
    .lt("attempts", 6)
    .order("ref_key", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(budget);
  if (error) throw new Error(error.message);
  const rows = (pend ?? []) as Array<{ id: string; alert_type: string; message: string | null; attempts: number }>;

  let enviados = 0;
  let erros = 0;
  for (const r of rows) {
    // Reserva a linha antes de enviar: às 7h o agendamento diário e o de 5 minutos rodam juntos, e só um
    // deles pode mandar o resumo. Quem não conseguiu reservar (a tentativa já mudou) pula a linha.
    const { data: reservada, error: erroReserva } = await db
      .from("telegram_alert_log")
      .update({ attempts: r.attempts + 1 })
      .eq("id", r.id)
      .eq("attempts", r.attempts)
      .in("status", ["pendente", "erro"])
      .select("id");
    if (erroReserva) throw new Error(`reservar envio: ${erroReserva.message}`);
    if (!reservada?.length) continue;
    try {
      await tgSend(chatId, r.message ?? labelTipo(r.alert_type));
      await db
        .from("telegram_alert_log")
        .update({ status: "enviado", sent_at: new Date().toISOString(), last_error: null })
        .eq("id", r.id);
      enviados += 1;
    } catch (e) {
      erros += 1;
      await db
        .from("telegram_alert_log")
        .update({ status: "erro", last_error: (e as Error).message.slice(0, 300) })
        .eq("id", r.id);
    }
  }
  return { enviados, erros };
}

function labelTipo(t: string): string {
  if (t === "resumo_diario") return "Resumo diário de margem";
  if (t === "prejuizo") return "Vendas com prejuízo";
  if (t === "margem_baixa") return "Vendas com margem baixa";
  if (t === "anuncio_negativo") return "Anúncios com MC negativa";
  if (t === "sem_custo_resumo") return "Vendas sem custo cadastrado";
  return t;
}

export type AlertsRunResult = {
  ok: true;
  mode: "sales" | "daily";
  owners: number;
  enfileirados: number;
  enviados: number;
  erros: number;
  detalhes: string[];
};

/**
 * "daily" (agendamento das 7h de Brasília e o botão "Verificar agora"): monta o resumo dos dias fechados e envia.
 * "sales" (agendamento de 5 em 5 minutos; o nome ficou do tempo em que era uma mensagem por venda):
 * só reenvia o que ficou pendente ou falhou.
 */
export async function runTelegramAlerts(mode: "sales" | "daily" = "sales"): Promise<AlertsRunResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;

  const cfgs = await loadConfigs(db);
  let enfileirados = 0;
  let enviados = 0;
  let erros = 0;
  const detalhes: string[] = [];

  for (const cfg of cfgs) {
    if (!chatOf(cfg)) {
      detalhes.push(`${cfg.owner_id}: sem chat de destino`);
      continue;
    }
    if (mode === "daily") {
      try {
        enfileirados += await queueResumoDiario(db, cfg);
      } catch (e) {
        detalhes.push(`resumo: ${(e as Error).message}`);
      }
    }
    try {
      const f = await flushPending(db, cfg);
      enviados += f.enviados;
      erros += f.erros;
    } catch (e) {
      detalhes.push(`envio: ${(e as Error).message}`);
    }
  }

  return { ok: true, mode, owners: cfgs.length, enfileirados, enviados, erros, detalhes };
}

/** Mensagem de teste manual, a partir do painel de Configurações. */
export async function sendTelegramTest(ownerId: string): Promise<{ ok: boolean; error?: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const { data } = await db
    .from("telegram_config")
    .select("owner_id, alert_chat_id, allowed_chat_id")
    .eq("owner_id", ownerId)
    .maybeSingle();
  const chat =
    (data as { alert_chat_id?: string | null; allowed_chat_id?: string | null } | null)
      ?.alert_chat_id ||
    (data as { allowed_chat_id?: string | null } | null)?.allowed_chat_id ||
    null;
  if (!chat) return { ok: false, error: "Configure o chat de destino primeiro." };
  try {
    await tgSend(
      chat,
      "✅ <b>Painel Financeiro</b>\nCanal de alertas configurado corretamente.",
    );
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
