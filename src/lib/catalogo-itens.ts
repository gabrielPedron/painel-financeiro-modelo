// Linha do catálogo (ml_items) a partir do detalhe do anúncio no ML, e o critério do anúncio que sumiu da lista.
//
// O /users/{id}/items/search não traz anúncio encerrado ou apagado (status "closed"). Sem reler esses por id, o
// anúncio ficava com o último status visto: em 25/11/2026, 11 anúncios apagados no ML seguiam "active" no finance
// desde 26/10. Depois de uma leitura completa da lista, o que ficou sem leitura há mais de SUMIDO_HORAS e ainda não
// está "closed" é relido pelo /items?ids=.

export type ItemDetail = {
  id?: string;
  title?: string;
  seller_custom_field?: string | null;
  status?: string | null;
  price?: number | null;
  thumbnail?: string | null;
  permalink?: string | null;
  category_id?: string | null;
  variations?: Array<{ seller_custom_field?: string | null }> | null;
};

export type LinhaItem = {
  account_id: string;
  item_id: string;
  title: string;
  seller_sku: string | null;
  status: string | null;
  category_id: string | null;
  price: number | null;
  permalink: string | null;
  thumbnail: string | null;
  synced_at: string;
};

/** Campos pedidos ao /items?ids= (a lista e a releitura usam os mesmos). */
export const ITEM_ATTRS =
  "id,title,seller_custom_field,status,price,thumbnail,permalink,available_quantity,variations,category_id";

/** Anúncio sem leitura há mais que isto, depois de uma leitura completa, é relido por id. */
export const SUMIDO_HORAS = 12;
/** Teto de anúncios relidos por rodada (25 chamadas de 20); o resto fica para a próxima. */
export const SUMIDOS_POR_RODADA = 500;

export function linhaDoItem(accountId: string, it: ItemDetail & { id: string }, agora: string): LinhaItem {
  const sku =
    (it.seller_custom_field && String(it.seller_custom_field).trim()) ||
    (Array.isArray(it.variations)
      ? it.variations.find((v) => v?.seller_custom_field && String(v.seller_custom_field).trim())?.seller_custom_field ?? null
      : null) ||
    null;
  return {
    account_id: accountId,
    item_id: it.id,
    title: it.title ?? it.id,
    seller_sku: sku,
    status: it.status ?? null,
    category_id: it.category_id ?? null,
    price: it.price == null ? null : Number(it.price),
    permalink: it.permalink ?? null,
    thumbnail: it.thumbnail ?? null,
    synced_at: agora,
  };
}

/** Resposta do /items?ids= → linhas. Só entra o que veio com 200 e id; o resto (404, 403) fica como estava. */
export function linhasDoMultiget(accountId: string, resposta: unknown, agora: string): LinhaItem[] {
  const arr = Array.isArray(resposta) ? (resposta as Array<{ code?: number; body?: ItemDetail }>) : [];
  return arr
    .filter((e) => e.code === 200 && e.body?.id)
    .map((e) => linhaDoItem(accountId, e.body as ItemDetail & { id: string }, agora));
}

/** Resposta de um GET ao ML, como a do mlGet. */
export type RespostaMl = { status: number; body: unknown };

/**
 * Detalhe de até 20 anúncios → linhas do catálogo. Tenta o lote (/items?ids=); se o ML recusar o lote com 403, lê
 * um por um (/items/{id}). Desde 17/11/2026 o lote responde 403 "Resource deprecated - client no longer allowed to
 * consume this resource" ao acaso, até só com anúncios da própria conta (em 26/11, 3 a 5 de cada 24 chamadas): é o
 * ML desligando o recurso aos poucos. Em 26/11 o job do catálogo terminou em erro por isso, e os 23 anúncios da
 * lista, lidos um por um, deram 200. Um por um, o 404 (anúncio que não existe mais no ML) fica como estava; outro
 * erro sobe, e o worker tenta de novo (429 e 5xx contam como passageiros).
 */
export async function lerItens(
  accountId: string,
  ids: string[],
  get: (caminho: string) => Promise<RespostaMl>,
  agora: string,
): Promise<LinhaItem[]> {
  if (ids.length === 0) return [];
  const lote = await get(`/items?ids=${ids.join(",")}&attributes=${ITEM_ATTRS}`);
  if (lote.status === 200) return linhasDoMultiget(accountId, lote.body, agora);
  if (lote.status !== 403) throw new Error(`Items multiget: HTTP ${lote.status}`);
  const linhas: LinhaItem[] = [];
  for (const id of ids) {
    const r = await get(`/items/${encodeURIComponent(id)}?attributes=${ITEM_ATTRS}`);
    if (r.status === 404) continue;
    if (r.status !== 200) throw new Error(`Items ${id}: HTTP ${r.status}`);
    const it = r.body as ItemDetail | null;
    if (it?.id) linhas.push(linhaDoItem(accountId, it as ItemDetail & { id: string }, agora));
  }
  return linhas;
}

/** Data-limite do anúncio sumido: lido antes dela e fora da lista desta rodada. */
export function limiteDosSumidos(agoraMs: number): string {
  return new Date(agoraMs - SUMIDO_HORAS * 3_600_000).toISOString();
}
