// Resumo diário do Telegram (ticket 30): lógica pura, sem banco nem rede, para dar para testar.
// Os números vêm prontos do banco: vendas da Conciliação (telegram_vendas → mp_reconciliation) e
// anúncios da tela Anúncios (telegram_anuncios → anuncios_margem). Aqui só se escolhe o que avisar
// e se monta o texto; nenhuma margem é calculada.

export type VendaDia = {
  account_id: string;
  account_nickname: string | null;
  order_id: number | string;
  order_date: string;
  title: string | null;
  sku: string | null;
  receita: number | null;
  cmv_missing: boolean;
  imposto_missing: boolean;
  resultado: number | null;
  resultado_pct: number | null;
};

export type AnuncioDia = {
  account_id: string;
  account_nickname: string | null;
  item_id: string;
  titulo: string | null;
  receita: number | null;
  custo_faltando: boolean;
  margem: number | null;
  margem_pct: number | null;
};

export type ConfigResumo = {
  alert_prejuizo: boolean;
  alert_margem_baixa: boolean;
  alert_anuncio_negativo: boolean;
  alert_sem_custo_resumo: boolean;
  margem_minima_pct: number;
};

/** Dias fechados que o resumo cobre no máximo, para trás de ontem (pega um dia em que o envio falhou). */
export const JANELA_DIAS = 7;
/** Linhas por lista na mensagem; o resto vira "… e mais N". O Telegram corta em 4.096 caracteres. */
const MAX_VENDAS = 10;
const MAX_MARGEM_BAIXA = 5;
const MAX_ANUNCIOS = 10;

const FUSO = "America/Sao_Paulo";

/** AAAA-MM-DD do instante no fuso de São Paulo. */
export function diaSP(instante: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(typeof instante === "string" ? new Date(instante) : instante);
}

/** Soma dias a um AAAA-MM-DD (dia de calendário, sem fuso). */
export function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Dias fechados a resumir, do mais antigo a ontem: nunca antes do dia da ativação nem além da janela. */
export function diasDaJanela(hoje: string, ativadoEm: string, janela = JANELA_DIAS): string[] {
  const ontem = somarDias(hoje, -1);
  let dia = diaSP(ativadoEm);
  const limite = somarDias(ontem, -(janela - 1));
  if (dia < limite) dia = limite;
  const dias: string[] = [];
  for (; dia <= ontem; dia = somarDias(dia, 1)) dias.push(dia);
  return dias;
}

export type VendasDoDia = {
  prejuizo: VendaDia[];
  margemBaixa: VendaDia[];
  semCusto: { vendas: number; receita: number };
  semAliquota: number;
  total: number;
};

/**
 * Separa as vendas de um dia como a tela Conciliação mostra: sem custo ou sem alíquota a tela mostra traço,
 * então essas nunca entram como prejuízo nem margem baixa, só nas contagens.
 */
export function classificarVendas(vendas: VendaDia[], cfg: ConfigResumo): VendasDoDia {
  const r: VendasDoDia = { prejuizo: [], margemBaixa: [], semCusto: { vendas: 0, receita: 0 }, semAliquota: 0, total: vendas.length };
  for (const v of vendas) {
    if (v.cmv_missing) {
      r.semCusto.vendas += 1;
      r.semCusto.receita += Number(v.receita ?? 0);
      continue;
    }
    if (v.imposto_missing) {
      r.semAliquota += 1;
      continue;
    }
    const resultado = Number(v.resultado ?? 0);
    const pct = v.resultado_pct == null ? null : Number(v.resultado_pct);
    if (resultado < 0) {
      if (cfg.alert_prejuizo) r.prejuizo.push(v);
    } else if (cfg.alert_margem_baixa && pct != null && pct < Number(cfg.margem_minima_pct)) {
      r.margemBaixa.push(v);
    }
  }
  const pior = (a: VendaDia, b: VendaDia) => Number(a.resultado ?? 0) - Number(b.resultado ?? 0);
  r.prejuizo.sort(pior);
  r.margemBaixa.sort((a, b) => Number(a.resultado_pct ?? 0) - Number(b.resultado_pct ?? 0));
  return r;
}

export type EstadoAnuncio = { account_id: string; item_id: string; is_negative: boolean };

export type AnunciosDoDia = {
  /** Ficaram negativos desde a última verificação: estes são avisados. */
  novos: AnuncioDia[];
  /** Já estavam negativos e já foram avisados. */
  seguem: number;
  /** Estado a gravar em telegram_ad_alert_state. */
  estados: EstadoAnuncio[];
};

/**
 * Anúncio com margem negativa na tela Anúncios avisa uma vez, quando fica negativo. Sem custo não avisa nem
 * muda o estado. Anúncio que saiu da janela de 30 dias (sem venda) deixa de contar como negativo.
 */
export function anunciosNegativos(anuncios: AnuncioDia[], antes: EstadoAnuncio[]): AnunciosDoDia {
  const chave = (a: { account_id: string; item_id: string }) => `${a.account_id}|${a.item_id}`;
  const eraNegativo = new Map(antes.map((e) => [chave(e), e.is_negative]));
  const naJanela = new Set(anuncios.map(chave));
  const r: AnunciosDoDia = { novos: [], seguem: 0, estados: [] };
  for (const a of anuncios) {
    if (a.custo_faltando) continue;
    const k = chave(a);
    const negativo = Number(a.margem ?? 0) < 0;
    if (negativo && !eraNegativo.get(k)) r.novos.push(a);
    else if (negativo) r.seguem += 1;
    r.estados.push({ account_id: a.account_id, item_id: a.item_id, is_negative: negativo });
  }
  for (const e of antes) {
    if (e.is_negative && !naJanela.has(chave(e))) {
      r.estados.push({ account_id: e.account_id, item_id: e.item_id, is_negative: false });
    }
  }
  r.novos.sort((a, b) => Number(a.margem ?? 0) - Number(b.margem ?? 0));
  return r;
}

function brl(n: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
}

function pct(n: number | null | undefined): string {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toFixed(1).replace(".", ",")}%`;
}

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function curto(s: string, max = 42): string {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function ddmm(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

function horaSP(instante: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(new Date(instante));
}

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

type Produto = { vendas: VendaDia[]; resultado: number; receita: number };

/**
 * Vendas do mesmo produto (conta + SKU, ou título) numa linha só, a do pior resultado somado primeiro.
 * O % do grupo é o resultado somado sobre a receita somada, como o total da tela Conciliação.
 */
export function porProduto(vendas: VendaDia[], ordem: "resultado" | "pct"): Produto[] {
  const grupos = new Map<string, Produto>();
  for (const v of vendas) {
    const k = `${v.account_id}|${(v.sku ?? "").trim() || v.title || v.order_id}`;
    const g = grupos.get(k) ?? { vendas: [], resultado: 0, receita: 0 };
    g.vendas.push(v);
    g.resultado += Number(v.resultado ?? 0);
    g.receita += Number(v.receita ?? 0);
    grupos.set(k, g);
  }
  const pctDe = (g: Produto) => (g.receita > 0 ? (g.resultado / g.receita) * 100 : 0);
  return [...grupos.values()].sort((a, b) => (ordem === "pct" ? pctDe(a) - pctDe(b) : a.resultado - b.resultado));
}

function linhaProduto(g: Produto, comConta: boolean): string {
  const v = g.vendas[0];
  const nome = esc(curto(v.title ?? v.sku ?? `Pedido ${v.order_id}`));
  const conta = comConta && v.account_nickname ? ` · ${esc(v.account_nickname)}` : "";
  if (g.vendas.length === 1) {
    return `• <b>${brl(g.resultado)}</b> (${pct(v.resultado_pct)}) · ${nome} · <code>${v.order_id}</code>${conta}`;
  }
  const p = g.receita > 0 ? (g.resultado / g.receita) * 100 : null;
  return `• <b>${brl(g.resultado)}</b> (${pct(p)}) · ${g.vendas.length} vendas · ${nome}${conta}`;
}

function linhaAnuncio(a: AnuncioDia, comConta: boolean): string {
  const nome = esc(curto(a.titulo ?? a.item_id));
  const conta = comConta && a.account_nickname ? ` · ${esc(a.account_nickname)}` : "";
  return `• MC <b>${brl(Number(a.margem ?? 0))}</b> (${pct(a.margem_pct)}) · ${nome} · <code>${esc(a.item_id)}</code>${conta}`;
}

function lista<T>(itens: T[], max: number, linha: (x: T) => string, onde: string): string[] {
  const linhas = itens.slice(0, max).map(linha);
  if (itens.length > max) linhas.push(`• … e mais ${itens.length - max} (${onde})`);
  return linhas;
}

/**
 * Mensagem do dia, ou null quando não há nada a avisar. Respeita as chaves da configuração.
 * `desde` é a ativação, quando cai no próprio dia (o resumo daquele dia só conta dali em diante).
 */
export function mensagemDoDia(args: {
  dia: string;
  vendas: VendasDoDia | null;
  anuncios: AnunciosDoDia | null;
  cfg: ConfigResumo;
  desde?: string | null;
  janelaAnuncios?: { de: string; ate: string };
}): string | null {
  const { dia, vendas, anuncios, cfg } = args;
  const contas = new Set<string>();
  for (const v of [...(vendas?.prejuizo ?? []), ...(vendas?.margemBaixa ?? [])]) contas.add(v.account_id);
  for (const a of anuncios?.novos ?? []) contas.add(a.account_id);
  const comConta = contas.size > 1;

  const blocos: string[][] = [];
  if (vendas && cfg.alert_prejuizo && vendas.prejuizo.length > 0) {
    const soma = vendas.prejuizo.reduce((s, v) => s + Number(v.resultado ?? 0), 0);
    blocos.push([
      `🔴 <b>${plural(vendas.prejuizo.length, "venda com prejuízo", "vendas com prejuízo")}</b> · ${brl(soma)}`,
      ...lista(porProduto(vendas.prejuizo, "resultado"), MAX_VENDAS, (g) => linhaProduto(g, comConta), "Conciliação"),
    ]);
  }
  if (vendas && cfg.alert_margem_baixa && vendas.margemBaixa.length > 0) {
    blocos.push([
      `🟡 <b>${plural(vendas.margemBaixa.length, "venda", "vendas")} abaixo de ${pct(cfg.margem_minima_pct)}</b>`,
      ...lista(porProduto(vendas.margemBaixa, "pct"), MAX_MARGEM_BAIXA, (g) => linhaProduto(g, comConta), "Conciliação"),
    ]);
  }
  if (anuncios && cfg.alert_anuncio_negativo && anuncios.novos.length > 0) {
    const janela = args.janelaAnuncios ? ` · ${ddmm(args.janelaAnuncios.de)} a ${ddmm(args.janelaAnuncios.ate)}` : "";
    const bloco = [
      `📉 <b>${plural(anuncios.novos.length, "anúncio ficou", "anúncios ficaram")} com margem negativa</b>${janela}`,
      ...lista(anuncios.novos, MAX_ANUNCIOS, (a) => linhaAnuncio(a, comConta), "Anúncios"),
    ];
    if (anuncios.seguem > 0) bloco.push(`Já avisados e ainda negativos: ${anuncios.seguem}.`);
    blocos.push(bloco);
  }
  if (vendas && cfg.alert_sem_custo_resumo) {
    const avisos: string[] = [];
    if (vendas.semCusto.vendas > 0) {
      avisos.push(
        `⚠️ ${plural(vendas.semCusto.vendas, "venda sem custo", "vendas sem custo")} (${brl(vendas.semCusto.receita)} de receita) ficou fora da conta. Cadastre o custo em Produtos / SKUs.`,
      );
    }
    if (vendas.semAliquota > 0) {
      avisos.push(`⚠️ ${plural(vendas.semAliquota, "venda sem alíquota", "vendas sem alíquota")} do imposto ficou fora da conta.`);
    }
    if (avisos.length > 0) blocos.push(avisos);
  }
  if (blocos.length === 0) return null;

  const desde = args.desde && diaSP(args.desde) === dia ? ` (desde ${horaSP(args.desde)})` : "";
  const cabeca = [`📊 <b>Margem · ${ddmm(dia)}</b>${desde}`];
  if (vendas) cabeca.push(`Vendas do dia na Conciliação: ${vendas.total}.`);
  return [cabeca.join("\n"), ...blocos.map((b) => b.join("\n"))].join("\n\n");
}
