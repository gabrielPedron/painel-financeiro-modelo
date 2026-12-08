# Painel Financeiro

Painel financeiro para quem vende em marketplace. Este repositório é um **modelo**: você copia,
instala nas suas contas e passa a ser dono do seu sistema.

## Comece aqui

Você não precisa programar. São três passos; do terceiro em diante, quem te guia é o Claude.

1. **Crie as contas** (uns 30 minutos, sozinho): GitHub, Cloudflare, Supabase e a aplicação no
   Mercado Livre, que pode levar até 10 dias para ser liberada. A lista com os links está em
   [Antes da call](PASSO-A-PASSO.md#antes-da-call-sozinho-uns-30-minutos).
2. **Copie este modelo:** botão verde **Use this template > Create a new repository**, marque
   **Private** e crie. Copie o endereço do seu repositório novo, na barra do navegador.
3. **Chame o Claude:** crie uma pasta vazia no computador (por exemplo, "Sistemas" em Documentos),
   abra o app do Claude na aba **Code**, escolha essa pasta e mande a mensagem abaixo, trocando o
   endereço pelo do **seu** repositório (o do passo 2, não o deste modelo):

```text
Oi, Claude. Tenho uma loja no Mercado Livre e participo de uma mentoria para montar meu próprio sistema financeiro. Não sou programador: fale comigo sem termos técnicos e me peça só os cliques que dependem de mim.

Copiei o modelo de painel financeiro para o meu GitHub: https://github.com/SEU-USUARIO/SEU-REPOSITORIO

Como o sistema funciona (antes de começar, me explique isso em poucas linhas, com as suas palavras):
- GitHub guarda o código do sistema e o histórico de cada mudança. É a minha cópia do modelo, privada.
- Cloudflare deixa o sistema no ar: é o endereço que eu abro no navegador. A cada mudança, você publica uma versão nova lá.
- Supabase é o banco de dados e o login: guarda vendas, custos e usuários.
- Mercado Livre: o sistema só lê a minha conta e puxa vendas, tarifas e publicidade sozinho, de tempos em tempos.
- Você, Claude, no meu computador: muda o código quando eu peço, guarda no GitHub e publica na Cloudflare.

O que fazer:
1. Clone esse repositório nesta pasta. Pode abrir uma janela do GitHub pedindo que eu entre na minha conta: espere eu autorizar. Depois leia o CLAUDE.md, o AGENTS.md e o README.md dele antes de qualquer outra coisa.
2. Se o sistema ainda não estiver instalado, siga o INSTALAR.md do começo ao fim. Depois de instalado e com o Mercado Livre conectado, a primeira tarefa é validar os números (APURACAO.md).
3. Daqui em diante, este repositório é a base do meu sistema financeiro. Tudo o que eu pedir de novo (telas, relatórios, ajustes) é feito em cima dele, seguindo o AGENTS.md.

Regras que valem sempre:
- Senha, chave secreta e token nunca passam por este chat. Abra o arquivo para eu colar, ou me diga em que tela colar.
- O sistema só lê a minha conta do Mercado Livre. Nada que altere preço, estoque, anúncio ou mensagem sem eu pedir com todas as letras.
- Antes de apagar dado ou mexer no banco, faça uma cópia, me mostre o que muda e espere o meu "sim".

Comece conferindo se o repositório que você clonou é o meu, e não o modelo, e me diga em que ponto estamos.
```

Daqui em diante, o Claude instala o sistema com você, valida os números e faz as mudanças que você
pedir. Ele te pede só os cliques que dependem de você.

## O que você pode fazer com ele

- Ver, **venda por venda**, se deu lucro depois de comissão, frete, imposto, custo e publicidade.
- Ver a margem de cada anúncio e o resultado do mês.
- Conferir se o dinheiro que o Mercado Livre devia pagar chegou.
- Controlar custos da empresa e contas a pagar.
- Pedir ao Claude, em português, telas, relatórios e ajustes novos: o sistema é seu.

## Como funciona

```text
você pede  →  Claude, no seu computador, muda o código
           →  GitHub guarda o código
           →  Cloudflare deixa o sistema no ar (o endereço que você abre)
           →  Supabase guarda os dados e o login
Mercado Livre  →  o sistema só lê a sua conta, sozinho, de tempos em tempos
```

## O que é

O sistema se conecta à sua conta do Mercado Livre e mostra, **venda por venda**, quanto entrou,
o que o marketplace descontou e quanto sobrou.

O vendedor enxerga o faturamento, mas não enxerga o lucro. Entre o preço do anúncio e o dinheiro
que cai na conta existem comissão, frete, taxa de parcelamento, taxa de processamento, imposto,
custo do produto e publicidade. O sistema junta tudo e responde: **essa venda deu lucro?**

Ele só **lê** a sua conta do Mercado Livre. Não altera anúncio, preço, estoque nem mensagem.

## Telas

| Tela | O que faz |
| --- | --- |
| **Dashboard** | Visão do período: quanto vendeu, quanto gastou, quanto sobrou. |
| **Mercado Livre** | Situação da conexão e botão para sincronizar agora. |
| **Anúncios** | Margem por anúncio: receita, tarifas, imposto, custo, publicidade e resultado. |
| **Conciliação** | Cada venda com receita, comissão, frete, imposto, custo, publicidade e resultado. Abas de recebimentos e divergências. |
| **Produtos / SKUs** | Cadastro dos produtos e do custo de cada um, com planilha de importação. |
| **Custos Empresa** | Despesas da empresa por mês. |
| **Contas a Pagar** | Contas em aberto, vencimentos e faturas de cartão. |
| **Outras receitas** e **Locação** | Entradas que não vêm de marketplace. Se não usa, deixe vazio. |
| **Shopee** | Espaço reservado, ainda sem integração. |
| **Configurações** | Usuários, Integrações, Empresas, Regras, Auditoria, Telegram e Preferências. |

## O que este sistema usa

| Serviço | Para quê | Custo |
| --- | --- | --- |
| GitHub | Guarda o código | Gratuito |
| Cloudflare Workers | Roda o app | Plano pago, cerca de US$ 5 por mês |
| Supabase | Banco de dados e login | Gratuito para começar |
| Mercado Livre (DevCenter) | Autoriza a leitura da sua conta | Gratuito |

As contas são **suas**. Senhas e chaves ficam com você: ninguém mais precisa delas, nem quem
está te ajudando a instalar.

## Como instalar

Siga o **`PASSO-A-PASSO.md`**. Resumo:

1. **Antes da call**, sozinho: contas no GitHub, na Cloudflare (plano pago do Workers), no
   Supabase e a aplicação no Mercado Livre, que pode levar dias para ser liberada. No computador,
   o app do Claude e o Node.js.
2. **Na call**, uns 35 minutos: você copia este modelo com **Use this template** e manda ao Claude
   a mensagem de [Comece aqui](#comece-aqui). A IA faz toda a parte técnica e te pede, em poucas
   listas curtas, os cliques que só você pode dar.

Senhas e chaves ficam só com você: nem o mentor nem o chat precisam delas.

## Primeiros dias

Faça nesta ordem:

1. **Espere a primeira sincronização.** Pedidos, pagamentos, cobranças e publicidade chegam em
   minutos ou horas, conforme o volume. Acompanhe em Configurações > Integrações.
2. **Valide os números de um mês fechado** com a IA (`APURACAO.md`): ela cruza o sistema com o
   Mercado Livre e com o extrato do Mercado Pago antes de você confiar em qualquer resultado.
3. **Cadastre o custo dos produtos.** Em Produtos / SKUs, exporte a planilha, preencha o custo e
   importe de volta. Os produtos aparecem sozinhos conforme as vendas chegam.
4. **Cadastre a alíquota de imposto** da empresa, em Configurações.

Enquanto faltar custo ou alíquota, o resultado aparece **maior do que é**. O sistema avisa
quantas vendas estão sem custo, para você não decidir com número inflado.

## Como mudar o sistema

Peça à IA, com a pasta do sistema aberta no Claude (aba **Code**). É a pasta com o nome do seu
repositório, que o Claude criou dentro da pasta que você escolheu na instalação. Ela lê o `AGENTS.md` (onde o sistema roda, como
publicar, o que é segredo) e o `CONTEXTO-IA.md` (tabelas e regras do cálculo).

## Problemas comuns

**A conta do Mercado Livre desconectou.** A autorização cai se ficar muito tempo sem uso ou se
você trocar a senha. Em Configurações > Integrações, conecte de novo. Os dados já baixados ficam.

**Os dados não aparecem.** Confira, nesta ordem: a conta está "conectada"? O período do filtro
cobre datas com venda? Ainda há itens na fila em Configurações > Integrações? Se a fila estiver
vazia, use **Sincronizar agora**.

**A margem parece alta demais.** Quase sempre é custo de produto faltando. Confira também a alíquota.

**A sincronização parece travada.** O sistema tenta de novo sozinho a cada poucos minutos. Se um
item ficar parado por mais de uma hora, use **Sincronizar agora** na tela Mercado Livre. Erros
de "sem campanha de Product Ads" em datas antigas são esperados: não havia anúncio patrocinado naquele dia.
