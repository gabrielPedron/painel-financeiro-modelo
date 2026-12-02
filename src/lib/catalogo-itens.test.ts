// Rodar: bun run test (Node 24 lê TypeScript direto).
import { test } from "node:test";
import assert from "node:assert/strict";
import { SUMIDO_HORAS, lerItens, limiteDosSumidos, linhasDoMultiget, type RespostaMl } from "./catalogo-itens.ts";

// ML falso: responde por caminho e guarda as chamadas na ordem.
function mlFalso(respostas: Record<string, RespostaMl>) {
  const chamadas: string[] = [];
  const get = async (caminho: string): Promise<RespostaMl> => {
    const rota = caminho.split("?")[0];
    const chave = rota === "/items" ? "lote" : rota;
    chamadas.push(chave);
    if (!respostas[chave]) throw new Error(`chamada inesperada: ${caminho}`);
    return respostas[chave];
  };
  return { get, chamadas };
}

const AGORA = "2026-11-25T13:00:00.000Z";

test("anúncio apagado no ML volta do /items?ids= como closed e vira linha closed", () => {
  const linhas = linhasDoMultiget("rp", [
    { code: 200, body: { id: "MLB7566538598", title: "Manta 18kg", status: "closed", price: 519 } },
  ], AGORA);
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0].status, "closed");
  assert.equal(linhas[0].price, 519);
  assert.equal(linhas[0].synced_at, AGORA);
});

test("resposta sem 200 ou sem id não vira linha: o anúncio fica como estava", () => {
  const linhas = linhasDoMultiget("rp", [
    { code: 404, body: { id: "MLB1" } },
    { code: 200, body: {} },
    { code: 200, body: { id: "MLB2", status: "active" } },
  ], AGORA);
  assert.deepEqual(linhas.map((l) => l.item_id), ["MLB2"]);
  assert.deepEqual(linhasDoMultiget("rp", null, AGORA), []);
});

test("o SKU vem do anúncio ou, sem ele, da primeira variação com SKU", () => {
  const [a, b] = linhasDoMultiget("rp", [
    { code: 200, body: { id: "MLB1", seller_custom_field: " TINTA-01 " } },
    { code: 200, body: { id: "MLB2", seller_custom_field: "", variations: [{ seller_custom_field: null }, { seller_custom_field: "KIT-02" }] } },
  ], AGORA);
  assert.equal(a.seller_sku, "TINTA-01");
  assert.equal(b.seller_sku, "KIT-02");
  assert.equal(b.title, "MLB2");
});

test("o limite do sumido é SUMIDO_HORAS antes de agora", () => {
  assert.equal(SUMIDO_HORAS, 12);
  assert.equal(limiteDosSumidos(Date.parse(AGORA)), "2026-11-25T01:00:00.000Z");
});

test("lote com 200: uma chamada só, com vírgula e os campos do catálogo", async () => {
  const caminhos: string[] = [];
  const linhas = await lerItens("rp", ["MLB1", "MLB2"], async (c) => {
    caminhos.push(c);
    return { status: 200, body: [{ code: 200, body: { id: "MLB1", status: "active" } }, { code: 404, body: { id: "MLB2" } }] };
  }, AGORA);
  assert.deepEqual(linhas.map((l) => l.item_id), ["MLB1"]);
  assert.equal(caminhos.length, 1);
  assert.match(caminhos[0], /^\/items\?ids=MLB1,MLB2&attributes=id,title,/);
});

test("lote recusado com 403 (ResourceDeprecated, 26/11/2026): lê um por um e o 404 fica como estava", async () => {
  const ml = mlFalso({
    lote: { status: 403, body: { error: "ResourceDeprecated" } },
    "/items/MLB1": { status: 200, body: { id: "MLB1", status: "paused", price: 249.49 } },
    "/items/MLB2": { status: 404, body: { error: "not_found" } },
    "/items/MLB3": { status: 200, body: { id: "MLB3", status: "closed" } },
  });
  const linhas = await lerItens("rp", ["MLB1", "MLB2", "MLB3"], ml.get, AGORA);
  assert.deepEqual(ml.chamadas, ["lote", "/items/MLB1", "/items/MLB2", "/items/MLB3"]);
  assert.deepEqual(linhas.map((l) => [l.item_id, l.status, l.price]), [["MLB1", "paused", 249.49], ["MLB3", "closed", null]]);
  assert.equal(linhas[0].synced_at, AGORA);
});

test("um por um, erro que não é 404 sobe com o código, para o worker tentar de novo", async () => {
  const ml = mlFalso({ lote: { status: 403, body: null }, "/items/MLB1": { status: 429, body: null } });
  await assert.rejects(lerItens("rp", ["MLB1"], ml.get, AGORA), /Items MLB1: HTTP 429/);
});

test("lote com outro erro (500, 401) não cai para um por um: sobe como antes", async () => {
  const ml = mlFalso({ lote: { status: 500, body: null } });
  await assert.rejects(lerItens("rp", ["MLB1", "MLB2"], ml.get, AGORA), /Items multiget: HTTP 500/);
  assert.deepEqual(ml.chamadas, ["lote"]);
});

test("sem ids, nenhuma chamada", async () => {
  const ml = mlFalso({});
  assert.deepEqual(await lerItens("rp", [], ml.get, AGORA), []);
  assert.deepEqual(ml.chamadas, []);
});
