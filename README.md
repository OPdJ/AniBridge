<div align="center">

<img src="icons/icon-192.png" width="96" alt="ícone AniBridge">

# AniBridge

**Do AniList para o Youcine em um toque.**

Escolha um anime nas suas listas, nos favoritos ou numa busca filtrada do AniList, toque em
**Youcine**, e o celular abre o Youcine já pesquisando aquele título.

[**Abrir o AniBridge**](https://statuesque-meringue-baa808.netlify.app/) ·
[Como funciona](#como-funciona) ·
[Configuração](#configuração) ·
[Privacidade](#privacidade) ·
[Problemas comuns](#problemas-comuns)

![PWA](https://img.shields.io/badge/PWA-instalável-5A0FC8)
![Android](https://img.shields.io/badge/plataforma-Android-3DDC84)
![Sem build](https://img.shields.io/badge/HTML%2FCSS%2FJS-sem%20build-F7DF1E)
![Sem servidor](https://img.shields.io/badge/backend-nenhum-lightgrey)

<img src="docs/demo.gif" width="300" alt="demonstração do AniBridge">

</div>

---

## Sumário

- [O problema](#o-problema)
- [Como funciona](#como-funciona)
- [Privacidade](#privacidade)
- [Configuração](#configuração)
  - [1. Escolher onde o site roda](#1-escolher-onde-o-site-roda)
  - [2. Criar o client no AniList](#2-criar-o-client-no-anilist)
  - [3. Entrar no AniBridge](#3-entrar-no-anibridge)
  - [4. Criar a macro no MacroDroid](#4-criar-a-macro-no-macrodroid)
    ([ou importar a pronta](#atalho-importar-a-macro-pronta))
  - [5. Calibrar a posição da lupa](#5-calibrar-a-posição-da-lupa-x-y)
  - [6. Instalar como app](#6-instalar-como-app)
- [Uso](#uso)
- [Problemas comuns](#problemas-comuns)
- [Limitações](#limitações)
- [Desenvolvimento](#desenvolvimento)

---

## O problema

- O **AniList** tem ótimos filtros (gênero, ano, temporada, formato, nota) e guarda suas
  listas e seus **favoritos**, mas não tem onde assistir.
- O **Youcine** tem o catálogo, mas a busca é só um campo de texto. Toda vez é: abrir o
  AniList, decorar o nome, trocar de app, achar a lupa, digitar.
- Favoritar no AniList é rápido, então é comum ter anime favoritado que **nunca entrou em
  nenhuma lista**, e o AniList não oferece filtro nenhum na tela de favoritos.
- O Youcine **não tem atalho de busca**: deep link (`sxl://www.youcine.com/search?...`) e
  extras de intent são ignorados, e o APK é criptografado (Ijiami), então não há API interna
  conhecida.

## Como funciona

| Parte | Papel |
|---|---|
| **AniBridge** (este PWA) | Login no AniList; mostra suas listas (aba **Todos** + cada status), **Favoritos com filtros** (inclusive "fora da lista") e **Descobrir** com os filtros do AniList. Cada card tem um botão **Youcine**. |
| **MacroDroid** (app Android grátis) | Recebe o título por webhook e faz no Youcine o que você faria: abre o app, toca na lupa, cola o título e toca em Buscar. |

```
AniBridge ── https://trigger.macrodroid.com/<id>/yc?title=Naruto&x=1010&y=126 ──▶ MacroDroid
                                                                                      │
                     Youcine: abre → toca na lupa (x,y) → cola "Naruto" → Buscar ◀────┘
```

**O ponto delicado é a lupa.** Ela não tem identificador na tela do Youcine, então a macro
toca numa **coordenada X,Y**, e cada celular tem uma resolução diferente. Por isso a
coordenada não fica fixa na macro: o AniBridge envia `x` e `y` junto com o título, e você
calibra uma vez em **Config → Posição da lupa**. O resto (campo de busca e botão Buscar) é
encontrado por ID, que é igual em qualquer celular.

## Privacidade

> [!IMPORTANT]
> **Nenhuma informação sua é armazenada por ninguém além de você**, inclusive na versão
> hospedada em `statuesque-meringue-baa808.netlify.app`. O fato de o site ser mantido pelo
> autor não dá a ele acesso a nada.

Por quê:

- **Não existe backend.** O Netlify só entrega arquivos estáticos (`index.html`, `app.js`,
  `styles.css`). Não há banco de dados, API própria, analytics nem cookies.
- **O token do AniList nunca passa pelo servidor.** O login usa o fluxo *implicit* do AniList:
  o token volta no fragmento da URL (`#access_token=…`), e navegadores não enviam o fragmento
  ao servidor. O app lê o token e o guarda no `localStorage` do **seu** navegador.
- **Listas, favoritos e configurações** ficam no mesmo `localStorage`, no seu aparelho.
  *Config → Sair* apaga tudo.
- **As chamadas saem direto do seu navegador** para `graphql.anilist.co` (dados do AniList) e
  para `trigger.macrodroid.com` (webhook com o título do anime e a coordenada da lupa).
  Nenhuma delas passa pelo site.

Quer garantia total? Todo o código está neste repositório, é JS puro sem build e pode ser
auditado em minutos. Se preferir não depender da versão hospedada, publique a sua cópia
(opção B do passo 1).

---

## Configuração

Feita uma vez, leva cerca de 10 a 15 minutos.

```
1. Onde o site roda  →  2. Client no AniList  →  3. Entrar no AniBridge
                     →  4. Macro no MacroDroid  →  5. Calibrar a lupa  →  6. Instalar
```

### 1. Escolher onde o site roda

O login do AniList exige **HTTPS** e um endereço fixo.

#### A) Usar a versão pronta (recomendado)

Não precisa publicar nada. Use:

```
https://statuesque-meringue-baa808.netlify.app/
```

Esse é o endereço que vai como **Redirect URL** no passo 2 (com a `/` no final).

> [!NOTE]
> A versão pronta é mantida pelo autor em conta gratuita do Netlify. Se um dia ela sair do
> ar, basta publicar a sua (opção B) e trocar a Redirect URL do seu client no AniList.

#### B) Publicar a sua própria cópia

<details>
<summary><b>GitHub Pages</b> (grátis e permanente)</summary>

1. Faça **Fork** deste repositório.
2. No seu fork: **Settings → Pages**.
3. *Source*: **Deploy from a branch** → branch `main`, pasta `/ (root)` → **Save**.
4. Aguarde ~1 min. O endereço aparece no topo da página, ex.:
   `https://SEU-USUARIO.github.io/AniBridge/`

</details>

<details>
<summary><b>Netlify Drop</b> (sem GitHub)</summary>

1. Baixe o repositório (**Code → Download ZIP**) e descompacte.
2. Abra <https://app.netlify.com/drop> e arraste a pasta.
3. Crie a conta grátis quando pedir (sem conta o site expira).
4. Em *Site configuration → Access & security*, deixe o site **público** (sem senha).

</details>

### 2. Criar o client no AniList

1. Abra <https://anilist.co/settings/developer> → **Create New Client**.
2. **Name**: `AniBridge`.
3. **Redirect URL**: o endereço do passo 1, **exatamente igual**, com a barra no final.
   Na versão pronta: `https://statuesque-meringue-baa808.netlify.app/`
4. **Save** e copie o **ID** (um número, ex. `12345`). O *Secret* não é usado.

> [!TIP]
> Erro `invalid redirect` no login = a URL do client está diferente da URL aberta
> (falta a `/` final, `http` em vez de `https`, ou foi aberto `.../index.html`).
> A tela inicial do AniBridge tem um botão para copiar a Redirect URL certa.

### 3. Entrar no AniBridge

1. No **Chrome do celular**, abra o endereço do passo 1.
2. Cole o **Client ID** → **Entrar com AniList** → **Authorize**.
3. Você volta ao app já logado (o token vale 1 ano).

### 4. Criar a macro no MacroDroid

1. Instale o **MacroDroid** pela Play Store (a versão grátis permite 5 macros).
2. Aceite o pedido de **acessibilidade** (é o que permite tocar em outro app).
   Em Xiaomi/Redmi, também: *Configurações → Apps → MacroDroid → Economia de bateria →
   Sem restrições* e ative *Início automático*.

Depois, escolha um caminho: **importar a macro pronta** (mais simples) ou **montar à mão**
(passos 4.1 a 4.3).

#### Atalho: importar a macro pronta

O arquivo [`macrodroid/Youcine_Busca.macro`](macrodroid/Youcine_Busca.macro) já traz
variáveis, gatilho e ações configurados. Não contém nenhum dado pessoal: a variável `title`
vem vazia e a URL do webhook é gerada no seu aparelho.

1. **Baixar no celular:** abra o link acima no navegador do celular e toque no ícone de
   download (**⤓ Download raw file**). Se o arquivo abrir como texto, use o menu ⋮ do Chrome →
   **Baixar**. Confirme que o nome termina em `.macro`.
2. **Importar:** no MacroDroid, tela inicial → **Exportar/Importar** → **Importar** e escolha
   `Youcine_Busca.macro` em *Downloads*. Outra opção é tocar no arquivo baixado e abrir com o
   MacroDroid.
3. **Conferir depois de importar:**
   - Abra a macro e toque no gatilho **Webhook** para ver e **copiar a URL** (ex.
     `https://trigger.macrodroid.com/abcd1234-…/yc`). Ela é única do seu aparelho e vai no
     AniBridge no passo 5.
   - Se a ação **Abrir YouCine** aparecer com aviso, toque nela e selecione o Youcine de novo.
   - Garanta que a macro está **ativada** (chave ligada na lista de macros).
4. Siga para o [passo 5](#5-calibrar-a-posição-da-lupa-x-y). Os valores de `x` e `y` que
   vêm na macro (`1011, 127`) são só o ponto de partida; o AniBridge envia os do seu celular.

> [!NOTE]
> Se a importação falhar (versão do MacroDroid muito antiga, por exemplo), atualize o app
> pela Play Store ou monte a macro à mão pelos passos abaixo.

#### Montar à mão

Em **Adicionar macro**, nome `Youcine Busca`, e siga 4.1 a 4.3.

#### 4.1 Variáveis locais

Na macro, painel *Variáveis Locais* → `+`. Nomes **minúsculos e exatos**:

| Nome | Tipo | Valor inicial |
|---|---|---|
| `title` | Texto (String) | vazio |
| `x` | Inteiro | `1010` |
| `y` | Inteiro | `126` |
| `ok` | Booleano | falso |

O webhook preenche `title`, `x` e `y` com os valores da URL, **mas só se a variável já
existir**. Sem ela, o MacroDroid cola o texto literal `[title]`.

#### 4.2 Gatilho

*Conectividade → Webhook (URL)*, identificador `yc`. O MacroDroid mostra a URL, ex.
`https://trigger.macrodroid.com/abcd1234-…/yc`. **Copie a URL inteira**; ela vai no
AniBridge no passo 5.

#### 4.3 Ações

Nesta ordem (os recuos são o conteúdo do laço/condição):

| # | Ação no MacroDroid | Configuração |
|---|---|---|
| 1 | Aplicativos → **Abrir aplicativo** | Youcine |
| 2 | **Esperar** | 3 s |
| 3 | Laços → **Repetir** | *20 vezes* |
| 4 | &nbsp;&nbsp;Interação com UI → **Clique** | *Localização X,Y* → variáveis `x` e `y` |
| 5 | &nbsp;&nbsp;**Esperar** | 1 s |
| 6 | &nbsp;&nbsp;Interação com UI → **Clique** | *View id* `searchEt` · *Click Result*: **bloquear e salvar** em `ok` |
| 7 | &nbsp;&nbsp;Condições → **Se** | `ok` = Verdadeiro |
| 8 | &nbsp;&nbsp;&nbsp;&nbsp;Laços → **Parada do loop** | |
| 9 | &nbsp;&nbsp;**Terminar se** | |
| 10 | **Fim do loop** | |
| 11 | **Esperar** | 500 ms |
| 12 | Interação com UI → **Colar** | *Texto personalizado* `{lv=title}` · marque *definir texto diretamente* e *limpar conteúdo existente* |
| 13 | Interação com UI → **Clique** | *View id* `mTvSearch` (botão Buscar) |

Resultado esperado no MacroDroid:

<p align="center">
  <img src="docs/macrodroid-acoes-1.jpg" width="280" alt="Macro: gatilho, abrir Youcine, laço de 20 tentativas clicando na lupa e no campo searchEt">
  &nbsp;&nbsp;
  <img src="docs/macrodroid-acoes-2.jpg" width="280" alt="Macro: fim do laço, colar {lv=title}, clique em mTvSearch, e variáveis locais ok, title, x, y">
</p>

**Por que o laço:** o Youcine às vezes mostra splash ou anúncio antes da home. Em vez de uma
espera fixa longa, a macro tenta tocar na lupa até o campo de busca (`searchEt`) aparecer, e
só então cola o título.

> [!TIP]
> - Para inserir `{lv=title}`, toque no botão **…** ao lado do campo → *Variáveis locais* →
>   `title`. Não use `{clipboard}`: no Android 10+ apps em segundo plano não leem a área de
>   transferência.
> - Não existe ação "Definir texto". O certo é **Colar**, que só funciona com o campo focado;
>   por isso o clique no `searchEt` antes.
> - Se *View id* não achar o elemento, use *Identificar no app*: o MacroDroid abre o Youcine
>   e você toca no elemento.
> - O ▶ (testar) do MacroDroid roda com `title` vazio. Teste pelo AniBridge ou pelo navegador:
>   `https://trigger.macrodroid.com/<seu-id>/yc?title=Naruto&x=1010&y=126`

### 5. Calibrar a posição da lupa (X, Y)

No AniBridge, abra **Config**:

1. Em **MacroDroid**, cole a **URL inteira** do webhook (o app separa o ID e o `yc`) → Salvar.
2. Em **Posição da lupa do Youcine**, toque em **Usar sugestão**. O valor é calculado pela
   tela do seu celular a partir de um aparelho de referência (Redmi Note 10: `1010, 126`).
3. **Testar envio.** Se o Youcine abrir e cair na busca, pronto.

<details>
<summary><b>Não acertou? Meça a posição exata</b></summary>

1. *Configurações → Sobre o telefone →* toque 7× em *Número da versão* (ou *Versão MIUI*)
   para liberar as **Opções do desenvolvedor**.
2. *Opções do desenvolvedor →* ative **Localização do ponteiro**.
3. Abra o Youcine e encoste o dedo na **lupa** (canto superior direito da home). O topo da
   tela mostra algo como `X:1010.5 Y:126.3`.
4. Digite os números (sem decimais) em X e Y no AniBridge → Salvar → Testar.
5. Desative *Localização do ponteiro*.

</details>

### 6. Instalar como app

**Config → Instalar como app** (ou menu ⋮ do Chrome → *Instalar app* / *Adicionar à tela
inicial*). Em MIUI, se o ícone não aparecer: *Configurações → Apps → Chrome → Permissões →
Atalhos na tela inicial*.

---

## Uso

| Tela | Recursos |
|---|---|
| **Listas** | Aba **Todos** + Assistindo, Reassistindo, Planejado, Concluído, Pausado, Dropado. Busca, gênero, ano, ordem. *Copiar títulos* da aba atual. |
| **Favoritos** | Favoritos do AniList **com filtros**: *Todos / Fora da lista / Na lista*, gênero, ano, formato e ordem. "Fora da lista" mostra o que foi favoritado e nunca adicionado. |
| **Descobrir** | Catálogo do AniList: texto, gêneros, ano, temporada, formato, situação, nota mínima, ordem. |
| **Config** | Webhook do MacroDroid, posição da lupa, idioma do título (inglês costuma bater melhor com o Youcine), remover sufixos como "Season 2", instalar, sair. |

Tocar na capa abre os detalhes (sinopse, estúdio, gêneros). O botão **Youcine** envia o
título; sem MacroDroid configurado, o app copia o título e abre o Youcine para você colar.

**O Youcine não achou?** Nos detalhes do anime aparece *Buscar como:* com os outros nomes
conhecidos (inglês, romaji, sinônimos e recortes como o trecho antes de ":"). Ex.: o AniList
chama de *Tsuyokute New Saga*, mas no Youcine está como *New Saga*. Tocar num nome envia a
busca e deixa esse nome salvo para aquele anime, então o botão **Youcine** já usa ele nas
próximas vezes.

## Problemas comuns

| Sintoma | Causa e solução |
|---|---|
| Cola `[title]` ou `{lv=title}` literal | Falta a variável local `title` (passo 4.1) ou o nome está diferente. |
| Youcine abre e fica na home | X,Y errado para o seu celular → passo 5. |
| Nada acontece | Acessibilidade do MacroDroid desligou (MIUI desliga ao limpar memória). Reative e deixe a bateria *Sem restrições*. |
| Busca vazia ou anime não encontrado | O nome no Youcine é outro. Abra os detalhes e use *Buscar como:* (fica salvo por anime), troque o idioma do título em Config ou use *Copiar*. |
| Login: `invalid redirect` | Redirect URL do client ≠ endereço aberto (passo 2). |
| "Muitas buscas em pouco tempo" | Limite do AniList (~90 req/min). Espere 1 min. |
| Reinstalou o MacroDroid | O ID do webhook muda. Cole a nova URL em Config. |

## Limitações

- **Um título por vez:** quando o Youcine abre, o Chrome congela o AniBridge em segundo plano,
  então uma fila automática não é confiável. Para vários, use *Copiar títulos*.
- **Depende da tela do Youcine:** se uma atualização mudar a lupa ou os IDs
  `searchEt`/`mTvSearch`, a macro precisa de ajuste.
- **Precisa de internet:** o webhook passa pelo servidor do MacroDroid.
- **Só Android:** MacroDroid e Youcine são Android.

---

## Desenvolvimento

```
index.html  styles.css  app.js     o app (HTML/CSS/JS puro, sem build)
sw.js  manifest.webmanifest        instalação e cache (network-first)
icons/                             ícones (192, 512, maskable, apple-touch, favicon)
_headers                           cabeçalhos HTTP no Netlify
docs/                              demonstração e prints da macro
macrodroid/Youcine_Busca.macro     macro pronta para importar no MacroDroid
```

Rodar local: qualquer servidor estático, ex. `npx serve .`. O login do AniList só funciona no
endereço cadastrado como Redirect URL; em `localhost` crie um segundo client ou use
*Já tenho um token de acesso* na tela inicial.

Contribuições são bem-vindas via issue ou pull request.

## Créditos

Feito com a API GraphQL pública do [AniList](https://anilist.co) e o
[MacroDroid](https://www.macrodroid.com).
Projeto independente, sem relação oficial com AniList, MacroDroid ou Youcine.
