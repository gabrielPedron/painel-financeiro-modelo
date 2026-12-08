# Contexto do projeto para a IA

> O Claude Code lê este arquivo pelo AGENTS.md. Onde o sistema roda e como publicar estão no AGENTS.md.

---

## O que é o sistema

Painel financeiro para vendedores de marketplace. Conecta na conta do Mercado Livre e mostra, venda a venda, a receita real, tudo que o marketplace descontou (comissão, frete, parcelamento, processamento), o imposto, o custo do produto e a publicidade, chegando ao resultado líquido. O objetivo é responder "essa venda deu lucro?", não apenas "quanto eu faturei?".

Público: donos de operação de e-commerce, sem conhecimento técnico.

## Stack

- **TanStack Start** (framework full-stack com rotas em arquivo, em `src/routes`)
- **React** + **TypeScript**
- **Tailwind CSS** (tokens de tema em `src/styles.css`; tema escuro é o principal)
- **Supabase** para banco de dados (PostgreSQL) e autenticação
- Integração com as **APIs do Mercado Livre e do Mercado Pago**
- Lógica de servidor em `createServerFn` e em rotas de API sob `src/routes/api`

## Principais tabelas

| Tabela | O que guarda |
| --- | --- |
| `ml_orders` | Os pedidos vendidos: número do pedido, data, valor, status (inclusive cancelados). |
| `ml_order_items` | Os itens de cada pedido: qual anúncio, qual SKU, quantidade e preço. |
| `mp_payments` | Os pagamentos recebidos: valor bruto, tarifas, valor líquido e a data em que o dinheiro é liberado. |
| `ml_billing_details` | As cobranças que o Mercado Livre faz: comissão, frete, parcelamento, taxa de processamento, bônus. |
| `ml_ads_daily` | O gasto com publicidade, por anúncio e por dia. |
| `product_skus` | Os produtos e seus custos, incluindo kits (compostos por outros produtos). |
| `account_tax_rates` | A alíquota de imposto da empresa, com data de início e fim de vigência. |
| `marketplace_accounts` | As contas de marketplace conectadas, com o estado da integração. |
| `ajuste_preco` | Por anúncio: o preço cheio de partida do aumento gradual (`cheio_base`, `data_base`) e a última leitura de preço do ML (cheio, promoção ativa, fim). Só o servidor grava, por `ajuste_preco_gravar_leitura`. |

## Principais funções do banco

| Função | O que faz |
| --- | --- |
| `mp_reconciliation` | Monta a conciliação venda a venda: receita, cada tarifa, imposto, custo do produto, publicidade rateada e resultado. É a fonte de verdade do cálculo. |
| `mp_reconciliation_summary` | Totais do período; consome a `mp_reconciliation`, não recalcula por conta própria. |
| `ml_metrics` | Indicadores agregados da operação de Mercado Livre. |
| `dashboard_kpis` | Os números principais do Dashboard. |
| `dashboard_dre_tree` | A estrutura de receitas e despesas em formato de DRE para o Dashboard. |
| `anuncios_margem` | Margem por anúncio, usada na tela de Anúncios. |
| `anuncios_preco_alvo` | Preço-alvo por anúncio (tela Ajuste de preço): o preço praticado em que a margem da `anuncios_margem` chega à mínima e o cheio equivalente com o desconto da promoção ativa. Estimativa linear; não muda a margem. |
| `conc_recebimentos` | O que já foi liberado, o que ainda vai cair e o que foi estornado. |
| `conc_divergencias` | Casos que não fecham: tarifa de pedido cancelado, tarifa sem venda, venda com faturamento pendente, venda sem custo. |

---

## REGRAS DE OURO — respeite ao alterar este projeto

1. **Nunca chamar a API do Mercado Livre pelo navegador.** Chaves, segredos e tokens só existem no servidor. Toda chamada externa passa por função de servidor ou rota de API.
2. **Nunca apagar dados de faturamento para reinserir.** A gravação usa identificador único e faz *upsert* (atualiza se existe, insere se não existe). Uma coleta incompleta jamais pode destruir dado bom que já estava salvo.
3. **Nunca somar a mesma tarifa vinda de duas fontes.** Cada custo entra uma única vez: do faturamento quando existe lançamento daquele componente; do pagamento apenas quando não existe lançamento nenhum. Nunca os dois somados.
4. **A receita de cada venda é derivada do líquido recebido mais as tarifas** (`net_received_amount + fee_total`), porque cupons muitas vezes são bancados pelo Mercado Livre e não pelo vendedor. **Não use o valor pago pelo comprador (`total_paid_amount`) como receita** — ele subestima o resultado.
5. **Custo de produto é versionado por data.** Para mudar um custo, crie uma nova vigência. Nunca sobrescreva o valor antigo, senão a margem de meses passados é reescrita e os relatórios históricos mudam sozinhos. O custo é sempre o **preço cheio** do fornecedor: o desconto que o vendedor ganha pagando por Pix não entra no DRE. No registro manual a vigência começa em `registrado_em` (`custo_unit_na_data`), e antes do primeiro registro vale o primeiro. O "editar" da tela de Custos (`update_cost_history`) corrige o valor de uma vigência e põe o início dela na data escolhida (desde 04/12/2026; antes, ignorava a data e movia a vigência para o dia da edição, o que fazia os meses entre o início e a edição caírem no registro anterior). Reajuste do fornecedor vale para todos os SKUs do produto, inclusive kits e SKUs antigos do mesmo produto: cada um ganha a sua vigência. Imposto que a nota do fornecedor soma ao preço, como a substituição tributária, entra no custo a partir da data da nota que passa a cobrá-lo.
6. **Quando faltar dado, mostre traço ou aviso — nunca zero.** Zero parece um número verdadeiro e leva o usuário a decidir errado. Vendas sem custo cadastrado ficam sinalizadas, não viram custo zero. O custo da venda vem do SKU do item do pedido; pedido sem SKU (anúncio sem SKU no Mercado Livre) usa o SKU ligado ao anúncio em `sku_item_links` (desde 07/12/2026). Sem SKU e sem vínculo, a venda segue sem custo e sinalizada. Não há tela para os vínculos: o certo é pôr o SKU no anúncio do Mercado Livre.
7. **Não crie, altere ou apague tabelas sem pedir confirmação** ao usuário antes.

---

## Coisas que já foram resolvidas e não devem ser refeitas

- **Taxa de processamento:** o `CVVPRC` do faturamento e o `mp_fee` do pagamento são a mesma taxa vista por duas fontes. Já são tratados como um único custo; não somar os dois.
- **Taxa de recebimento:** o `CVVFNU` do faturamento ("Taxa de recebimento", que vai para a cobrança) e a `mp_financing_1x_fee` do pagamento (guardada em `installment_fee`) também são a mesma taxa. Quando o pedido não tem parcelamento no faturamento, a troca para o pagamento desconta a taxa de recebimento que o faturamento já trouxe (desde 03/12/2026, apuração de outubro). Antes ela entrava também no parcelamento. Com isso, comissão + cobrança + parcelamento batem com o que o Mercado Pago descontou, já abatida a tarifa devolvida.
- **Frete:** em parte das vendas o frete não aparece no faturamento e só existe no pagamento. Já existe um *fallback* por componente que usa o pagamento apenas nesse caso.
- **Data de liberação do dinheiro:** vem do campo de *release* do pagamento (`money_release_date`). O campo `released` não é confiável e não deve ser usado como critério.
- **Pedidos cancelados** ficam fora de todos os cálculos; `partially_refunded` entra abatendo o valor reembolsado. O cancelamento de pedido de outro dia chega pela reconsulta de 7 dias a cada 3 horas (`ml-recheck-7d-3h`, desde 17/11/2026) e pela de 30 dias da madrugada: o `/orders/search` não filtra por data de atualização.
- **Preço médio (tela Anúncios)** = `valor_produto` ÷ unidades (Σ preço unitário × quantidade, sem frete). Não use receita ÷ unidades: a receita traz o frete pago pelo comprador. No pedido em carrinho, o Mercado Pago desconta do vendedor o frete cheio, inclusive a parte que o comprador pagou fora do pedido; essa parte volta ao vendedor num pagamento só do envio (abaixo).
- **Frete pago pelo comprador fora do pedido** (desde 03/12/2026, apuração de outubro): o Mercado Pago cria um pagamento só do envio (`description` = `marketplace_shipment`), com o número do ENVIO no `order_id` do `mp_payments`, e o libera ao vendedor ("Liberação de dinheiro" no extrato). A `mp_reconciliation` soma esse pagamento à receita de um pedido do envio (o de menor número, não cancelado). Antes ficava fora de todas as telas e o frete saía maior do que o vendedor pagou.
- **Estorno na visão de caixa (Conciliação > Recebimentos):** o pagamento estornado é liberado e depois descontado no extrato ("Débito por dívida", com as tarifas devolvidas): o saldo fica igual ou quase. Por isso fica fora do líquido do período (desde 03/12/2026); o card "Estornado" só informa o valor. O estorno coberto pela Compra Garantida (`status_detail` = `bpp_covered`) não é cobrado do vendedor: o extrato só traz a liberação, e ele conta como liberado (desde 03/12/2026). Na competência (DRE, Anúncios) esses pedidos seguem cancelados e fora de tudo, embora o dinheiro tenha ficado com o vendedor e o faturamento do ML cobre comissão e frete deles como venda.
- **Preço cheio do anúncio:** o `price` do `/items` é o preço cheio (standard), não o da promoção, mas `ml_items` só muda uma vez por dia: a auditoria diária (`ml-audit-daily`) enfileira o catálogo de cada conta conectada, e o worker o processa nos minutos seguintes (desde 19/11/2026; antes, só o "Sincronizar agora" o atualizava). A lista do ML (`/users/{id}/items/search`) não traz anúncio encerrado ou apagado: no fim da leitura, o que ficou sem leitura há mais de 12 h e não está `closed` é relido por id (`releSumidos`, critério em `src/lib/catalogo-itens.ts`; desde 25/11/2026, quando anúncios apagados seguiam `active`). O lote `/items?ids=` está sendo desligado pelo ML: desde 17/11/2026 responde 403 "ResourceDeprecated" ao acaso, até com anúncios da própria conta. O catálogo tenta o lote e, se der 403, lê um por um pelo `/items/{id}` (`lerItens`, desde 26/11/2026, quando o job terminou em erro por isso). O cheio e a promoção de agora vêm do `/items/{id}/prices` (e do `/sale_price`, que diz a campanha) e ficam em `ajuste_preco`: a tela Ajuste de preço relê ao abrir (se passou de 1 hora) e a auditoria diária relê todo dia.
- **Preço-alvo (Ajuste de preço):** `p = (f − (1 − m)·e) ÷ ((1 − m) − k)`, com `k` = (comissão + imposto + Ads) ÷ valor do produto, `f` = (CMV + frete + rateio) por unidade e `e` = frete pago pelo comprador por unidade (receita − valor do produto). No preço médio de hoje devolve exatamente a margem da `anuncios_margem`. Acima ou abaixo de R$ 79 o frete e a tarifa fixa mudam, e a tela avisa quando o caminho cruza essa faixa.
- **Publicidade (ADS):** por pedido e por anúncio a fonte é `ml_ads_daily`, rateada por unidade vendida do anúncio no dia. O `MCLICS` do faturamento é excluído para não duplicar. No total do período (DRE) vale o maior entre o faturado e o diário (`ml_ads_periodo`), e a tela Anúncios multiplica o diário por esse fator: o faturado traz campanhas que o diário não vê, como a Publicidade de Seguidores (`CDLIT`, com o cancelamento em `BDLIT`). O ML fecha o custo do dia depois que ele acaba: além da leitura de hora em hora do dia corrente, as reconsultas de 7 dias (a cada 3 horas) e de 30 dias (madrugada) releem o ADS (desde 03/12/2026; antes o ADS do mês ficava abaixo da API).
- **Alertas do Telegram** (desde 25/11/2026, ticket 30) usam a margem das telas: venda pelo `resultado` da Conciliação (`telegram_vendas` → `mp_reconciliation`, com ADS, frete e imposto) e anúncio pela tela Anúncios (`telegram_anuncios` → `anuncios_margem`, 30 dias até ontem). Saem num resumo por dia fechado, às 7h, porque o ADS do dia só fecha no fim do dia; venda sem custo ou sem alíquota fica só na contagem, e nunca entram vendas anteriores à ativação. As duas funções são só do servidor e recebem o dono (o agendamento roda sem usuário).
- **Cashback Mercado Pago (DRE):** transferência do Mercado Livre para o vendedor sem pedido (`mp_payments` aprovado, `operation_type` = `money_transfer`, `order_id` nulo): reembolso de reclamação (referência `ISSUE_`), Programa de Proteção e acertos pequenos. O extrato chama todas de "Cashback Mercado Pago". Desde 03/12/2026 entram como linha própria em ENTRADAS > E-commerce, no mês em que foram aprovadas, e somam nas entradas, na margem e no resultado (`ml_cashback_competencia_mes`). Faturamento, pedidos e ticket médio (`dashboard_ecom_metrics`) seguem só com as vendas.
- **Alíquota do Simples:** vale para o mês inteiro, porque a apuração é mensal; a vigência em `account_tax_rates` começa sempre no dia 1º. O DAS pode vir acima do imposto do sistema quando a contabilidade tributa também a venda cancelada, que aqui fica fora de todos os cálculos.
