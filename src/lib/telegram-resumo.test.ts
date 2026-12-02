// Rodar: bun run test (Node 24 lê TypeScript direto).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anunciosNegativos,
  classificarVendas,
  diaSP,
  diasDaJanela,
  mensagemDoDia,
  somarDias,
  type AnuncioDia,
  type ConfigResumo,
  type VendaDia,
} from "./telegram-resumo.ts";

const cfg: ConfigResumo = {
  alert_prejuizo: true,
  alert_margem_baixa: false,
  alert_anuncio_negativo: true,
  alert_sem_custo_resumo: true,
  margem_minima_pct: 8,
};

function venda(p: Partial<VendaDia>): VendaDia {
  return {
    account_id: "c1",
    account_nickname: "Meli RP",
    order_id: 1,
    order_date: "2026-11-25T15:00:00Z",
    title: "Produto",
    sku: "SKU",
    receita: 100,
    cmv_missing: false,
    imposto_missing: false,
    resultado: 10,
    resultado_pct: 10,
    ...p,
  };
}

function anuncio(p: Partial<AnuncioDia>): AnuncioDia {
  return {
    account_id: "c1",
    account_nickname: "Meli RP",
    item_id: "MLB1",
    titulo: "Anúncio",
    receita: 1000,
    custo_faltando: false,
    margem: 50,
    margem_pct: 5,
    ...p,
  };
}

test("dia em São Paulo e soma de dias de calendário", () => {
  assert.equal(diaSP("2026-11-26T02:30:00Z"), "2026-11-25");
  assert.equal(diaSP("2026-11-26T03:00:00Z"), "2026-11-26");
  assert.equal(somarDias("2026-03-01", -1), "2026-02-28");
  assert.equal(somarDias("2026-12-31", 1), "2027-01-01");
});

test("janela: de ontem para trás, nunca antes da ativação nem além de 7 dias", () => {
  // Ativado em 24/11 às 15:12 de Brasília; hoje 26/11 → 24 e 25.
  assert.deepEqual(diasDaJanela("2026-11-26", "2026-11-24T18:12:08Z"), ["2026-11-24", "2026-11-25"]);
  // Ativado hoje: nada fechado ainda.
  assert.deepEqual(diasDaJanela("2026-11-26", "2026-11-26T10:00:00Z"), []);
  // Ativado há meses: só os últimos 7 dias fechados.
  const dias = diasDaJanela("2026-11-26", "2026-08-13T23:52:05Z");
  assert.equal(dias.length, 7);
  assert.equal(dias[0], "2026-11-19");
  assert.equal(dias.at(-1), "2026-11-25");
});

test("venda: prejuízo pela Conciliação; sem custo e sem alíquota nunca viram alerta", () => {
  const r = classificarVendas(
    [
      venda({ order_id: 1, resultado: -57.47, resultado_pct: -12.3 }),
      venda({ order_id: 2, resultado: -5, resultado_pct: -1 }),
      venda({ order_id: 3, resultado: 3, resultado_pct: 3 }),
      venda({ order_id: 4, cmv_missing: true, resultado: -100, receita: 80 }),
      venda({ order_id: 5, imposto_missing: true, resultado: -100 }),
    ],
    cfg,
  );
  assert.deepEqual(r.prejuizo.map((v) => v.order_id), [1, 2]);
  assert.deepEqual(r.margemBaixa, []); // margem baixa desligada
  assert.deepEqual(r.semCusto, { vendas: 1, receita: 80 });
  assert.equal(r.semAliquota, 1);
  assert.equal(r.total, 5);

  const comBaixa = classificarVendas([venda({ order_id: 3, resultado: 3, resultado_pct: 3 })], { ...cfg, alert_margem_baixa: true });
  assert.deepEqual(comBaixa.margemBaixa.map((v) => v.order_id), [3]);
  const semPrejuizo = classificarVendas([venda({ resultado: -1, resultado_pct: -1 })], { ...cfg, alert_prejuizo: false, alert_margem_baixa: true });
  assert.deepEqual(semPrejuizo.prejuizo, []);
  assert.deepEqual(semPrejuizo.margemBaixa, []); // prejuízo não vira margem baixa
});

test("anúncio: avisa uma vez quando fica negativo; sem custo não mexe; fora da janela volta a zero", () => {
  const antes = [
    { account_id: "c1", item_id: "MLB2", is_negative: true },
    { account_id: "c1", item_id: "MLB3", is_negative: true },
    { account_id: "c1", item_id: "MLB9", is_negative: true },
  ];
  const r = anunciosNegativos(
    [
      anuncio({ item_id: "MLB1", margem: -467.01 }),
      anuncio({ item_id: "MLB2", margem: -10 }),
      anuncio({ item_id: "MLB3", margem: 20 }),
      anuncio({ item_id: "MLB4", margem: -30, custo_faltando: true }),
      anuncio({ item_id: "MLB9", margem: -5, custo_faltando: true }),
    ],
    antes,
  );
  assert.deepEqual(r.novos.map((a) => a.item_id), ["MLB1"]);
  assert.equal(r.seguem, 1);
  const estado = Object.fromEntries(r.estados.map((e) => [e.item_id, e.is_negative]));
  assert.deepEqual(estado, { MLB1: true, MLB2: true, MLB3: false });

  const saiu = anunciosNegativos([], antes);
  assert.deepEqual(saiu.estados.map((e) => [e.item_id, e.is_negative]), [["MLB2", false], ["MLB3", false], ["MLB9", false]]);
});

test("mensagem: só o que há para avisar, escapada, com o dia e a ativação", () => {
  const vendas = classificarVendas(
    [venda({ order_id: 2000018684164262, title: "Tinta <Telha> & Cia", resultado: -57.47, resultado_pct: -12.3 }), venda({})],
    cfg,
  );
  const anuncios = anunciosNegativos([anuncio({ item_id: "MLB6242886566", margem: -467.01, margem_pct: -20.1 })], []);
  const msg = mensagemDoDia({
    dia: "2026-11-24",
    vendas,
    anuncios,
    cfg,
    desde: "2026-11-24T18:12:08Z",
    janelaAnuncios: { de: "2026-10-26", ate: "2026-11-24" },
  });
  assert.ok(msg);
  assert.match(msg, /Margem · 24\/11<\/b> \(desde 15:12\)/);
  assert.match(msg, /Vendas do dia na Conciliação: 2\./);
  assert.match(msg, /1 venda com prejuízo/);
  assert.match(msg, /-R\$\s57,47<\/b> \(-12,3%\) · Tinta &lt;Telha&gt; &amp; Cia · <code>2000018684164262<\/code>/);
  assert.match(msg, /1 anúncio ficou com margem negativa<\/b> · 26\/10 a 24\/11/);
  assert.doesNotMatch(msg, /Meli RP/); // uma conta só: sem o nome
  assert.ok(msg.length < 4096);

  // Nada a avisar: sem mensagem.
  assert.equal(mensagemDoDia({ dia: "2026-11-25", vendas: classificarVendas([venda({})], cfg), anuncios: null, cfg }), null);
  // Chave desligada não aparece.
  assert.equal(mensagemDoDia({ dia: "2026-11-25", vendas, anuncios, cfg: { ...cfg, alert_prejuizo: false, alert_anuncio_negativo: false } }), null);
  // Ativação em outro dia: sem "desde".
  assert.doesNotMatch(mensagemDoDia({ dia: "2026-11-25", vendas, anuncios: null, cfg, desde: "2026-11-24T18:12:08Z" }) ?? "", /desde/);
});

test("mensagem: listas longas cortam em 10 e ficam abaixo do limite do Telegram", () => {
  const muitas = Array.from({ length: 40 }, (_, i) =>
    venda({ order_id: 2000000000000000 + i, sku: `SKU-${i}`, title: "X".repeat(200), resultado: -i - 1, resultado_pct: -50 }),
  );
  const msg = mensagemDoDia({ dia: "2026-11-25", vendas: classificarVendas(muitas, cfg), anuncios: null, cfg });
  assert.ok(msg);
  assert.match(msg, /40 vendas com prejuízo/);
  assert.match(msg, /… e mais 30 \(Conciliação\)/);
  assert.match(msg, /prejuízo<\/b> · -R\$\s820,00\n• <b>-R\$\s40,00/); // a pior primeiro
  assert.ok(msg.length < 4096, `mensagem com ${msg.length} caracteres`);
});

test("mensagem: vendas do mesmo produto numa linha, com o resultado somado", () => {
  // 24/11/2026: 5 pedidos do Selante, cada um num envio com R$ 96,80 de frete, todos com −R$ 43,43.
  const selante = Array.from({ length: 5 }, (_, i) =>
    venda({ order_id: 2000019759667170 + i, sku: "selante-5kg", title: "Selante Elástico Spartex 5 Kg", receita: 197.58, resultado: -43.43, resultado_pct: -21.98 }),
  );
  const vendas = classificarVendas(
    [...selante, venda({ order_id: 2000019755957854, sku: "selante-1.5", title: "Selante Acrílico 1.5 Kg", receita: 39, resultado: -0.47, resultado_pct: -1.2 })],
    cfg,
  );
  const msg = mensagemDoDia({ dia: "2026-11-24", vendas, anuncios: null, cfg }) ?? "";
  assert.match(msg, /6 vendas com prejuízo<\/b> · -R\$\s217,62/);
  assert.match(msg, /• <b>-R\$\s217,15<\/b> \(-22,0%\) · 5 vendas · Selante Elástico Spartex 5 Kg\n/);
  assert.match(msg, /• <b>-R\$\s0,47<\/b> \(-1,2%\) · Selante Acrílico 1.5 Kg · <code>2000019755957854<\/code>$/);
});

test("sem custo e sem alíquota: aviso do dia", () => {
  const vendas = classificarVendas([venda({ cmv_missing: true, receita: 300 }), venda({ imposto_missing: true })], cfg);
  const msg = mensagemDoDia({ dia: "2026-11-25", vendas, anuncios: null, cfg }) ?? "";
  assert.match(msg, /1 venda sem custo \(R\$\s300,00 de receita\)/);
  assert.match(msg, /1 venda sem alíquota/);
  assert.equal(mensagemDoDia({ dia: "2026-11-25", vendas, anuncios: null, cfg: { ...cfg, alert_sem_custo_resumo: false } }), null);
});
