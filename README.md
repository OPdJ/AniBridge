# AniBridge

<img src="icons/icon-192.png" width="72" align="right" alt="ícone AniBridge">

Ponte entre o **AniList** (onde você organiza o que assiste) e o **Youcine** (onde você assiste).
Escolha um anime nas suas listas, favoritos ou numa busca filtrada e toque em **Youcine**:
o celular abre o Youcine já pesquisando aquele título.

![demonstração](docs/demo.gif)

---

## O problema

- O AniList tem ótimos filtros (gênero, ano, temporada, formato, nota) e guarda suas listas
  (Assistindo, Reassistindo, Planejado…) e seus **favoritos**. Mas não tem onde assistir.
- O Youcine tem o catálogo, mas a busca é só um campo de texto. Toda vez é: abrir o AniList,
  decorar o nome, trocar de app, achar a lupa, digitar.
- Favoritar no AniList é rápido, então é comum ter anime favoritado que **nunca entrou em
  nenhuma lista**, e o AniList não oferece filtro nenhum na tela de favoritos.
- O Youcine **não tem atalho de busca**: testamos deep link (`sxl://www.youcine.com/search?...`)
  e extras de intent, e ele ignora tudo e abre a home. O APK é criptografado (Ijiami), então
  não dá para descobrir uma API interna.

## A proposta

| Parte | O que faz |
|---|---|
| **AniBridge** (este site, PWA) | Login no AniList, mostra suas listas (aba **Todos** + cada status), **Favoritos com filtros** (inclusive "fora da lista") e **Descobrir** com os filtros do AniList. Cada card tem botão **Youcine**. |
| **MacroDroid** (app Android grátis) | Recebe o título por um webhook e faz no Youcine o que você faria: abre o app, toca na lupa, cola o título e toca em Buscar. |

```
AniBridge ── https://trigger.macrodroid.com/<id>/yc?title=Naruto&x=1010&y=126 ──▶ MacroDroid
                                                                                      │
                     Youcine: abre → toca na lupa (x,y) → cola "Naruto" → Buscar ◀────┘
```

**O ponto delicado é a lupa.** Ela não tem identificador na tela do Youcine, então a macro
toca numa **coordenada X,Y**, e cada celular tem uma resolução diferente. Por isso a coordenada
não fica fixa na macro: o AniBridge manda `x` e `y` junto com o título, e você calibra uma vez
em **Config → Posição da lupa** (há um botão *Usar sugestão* e um jeito de medir, no passo 5).
O resto (campo de busca e botão Buscar) é achado por ID, que é igual em qualquer celular.

Nada vai para servidor próprio: token e listas ficam no `localStorage` do seu navegador.
O único terceiro é o webhook do MacroDroid, que recebe o título do anime.

---

## Roteiro de configuração (uma vez, ~15 min)

```
1. Publicar o site  →  2. Client no AniList  →  3. Entrar no AniBridge
                    →  4. Macro no MacroDroid  →  5. Calibrar a lupa  →  6. Instalar
```

### 1. Publicar o site

O login do AniList exige **HTTPS** e um endereço fixo. Escolha uma opção:

**A) GitHub Pages (recomendado, grátis e permanente)**

1. Faça **Fork** deste repositório (botão no topo do GitHub).
2. No seu fork: **Settings → Pages**.
3. *Source*: **Deploy from a branch** → Branch `main`, pasta `/ (root)` → **Save**.
4. Aguarde ~1 min. O endereço aparece no topo da página, ex.:
   `https://SEU-USUARIO.github.io/anibridge/`

**B) Netlify Drop (sem GitHub)**

1. Baixe este repositório (**Code → Download ZIP**) e descompacte.
2. Abra <https://app.netlify.com/drop> e arraste a pasta.
3. Crie a conta grátis quando ele pedir (sem conta o site expira).
4. Em *Site configuration → Access & security*, deixe o site **público** (sem senha de visitante).

Anote o endereço final. Ele é a sua **Redirect URL** do próximo passo.

### 2. Criar o client no AniList

1. Abra <https://anilist.co/settings/developer> → **Create New Client**.
2. **Name**: `AniBridge`.
3. **Redirect URL**: o endereço do passo 1, **exatamente igual**, com a barra no final.
   Ex.: `https://SEU-USUARIO.github.io/anibridge/`
4. **Save**. Copie o **ID** (um número, ex. `12345`). Não precisa do *Secret*.

> Se o login voltar com erro `invalid redirect`, a URL do client está diferente da URL que
> você abriu (falta a `/` final, `http` vs `https`, ou você abriu `.../index.html`).

### 3. Entrar no AniBridge

1. No **Chrome do celular**, abra o endereço do passo 1.
2. Cole o **Client ID** → **Entrar com AniList** → **Authorize**.
3. Você volta ao app já logado (o token vale 1 ano).

### 4. Criar a macro no MacroDroid

1. Instale o **MacroDroid** pela Play Store (a versão grátis permite 5 macros).
2. Abra e aceite o pedido de **acessibilidade** (é o que deixa ele tocar em outro app).
   Em celulares Xiaomi/Redmi, também: *Configurações → Apps → MacroDroid → Economia de
   bateria → Sem restrições* e ative *Início automático*.
3. **Adicionar macro**, nome `Youcine Busca`.

**4.1 Variáveis locais** (seção *Variáveis locais* da macro → `+`). Nomes minúsculos, exatos:

| Nome | Tipo | Valor inicial |
|---|---|---|
| `title` | Texto (String) | vazio |
| `x` | Inteiro | `1010` |
| `y` | Inteiro | `126` |
| `ok` | Booleano | falso |

O webhook preenche `title`, `x` e `y` com os valores da URL, **mas só se a variável já
existir**. Sem ela, o MacroDroid cola o texto literal `[title]`.

**4.2 Gatilho**: *Conectividade → Webhook (URL)*.

- Identificador: `yc`
- O MacroDroid mostra a URL, ex.: `https://trigger.macrodroid.com/abcd1234-…/yc`.
  **Copie a URL inteira**, você vai colar no AniBridge.

**4.3 Ações** (nesta ordem, os recuos são o conteúdo do laço/condição):

| # | Ação no MacroDroid | Configuração |
|---|---|---|
| 1 | Aplicativos → **Iniciar aplicativo** | Youcine |
| 2 | **Aguardar** | 3 s |
| 3 | Laços → **Repetir ações** | *Repetir 20 vezes* |
| 4 | &nbsp;&nbsp;Interação UI → **Clique** | *Localização X,Y* → use as **variáveis** `x` e `y` |
| 5 | &nbsp;&nbsp;**Aguardar** | 1 s |
| 6 | &nbsp;&nbsp;Interação UI → **Clique** | *View id*: `searchEt` · *Click Result*: **bloquear e salvar** em `ok` |
| 7 | &nbsp;&nbsp;Condições → **Se** | `ok` = verdadeiro |
| 8 | &nbsp;&nbsp;&nbsp;&nbsp;Laços → **Sair do laço** | |
| 9 | &nbsp;&nbsp;**Fim Se** | |
| 10 | **Fim do laço** | |
| 11 | **Aguardar** | 500 ms |
| 12 | Interação UI → **Colar** | *Texto personalizado*: `{lv=title}` · marque *definir texto diretamente* e *limpar conteúdo existente* |
| 13 | **Aguardar** | 500 ms |
| 14 | Interação UI → **Clique** | *View id*: `mTvSearch` (botão Buscar) |

Por que o laço: o Youcine às vezes mostra splash ou anúncio e demora a chegar na home. Em vez
de uma espera fixa longa, a macro tenta tocar na lupa até o campo de busca (`searchEt`)
aparecer, e só então cola o título.

Dicas:

- Para inserir `{lv=title}`, toque no botão azul **…** ao lado do campo → *Variáveis locais*
  → `title`. Não use `{clipboard}`: no Android 10+ app em segundo plano não lê a área de
  transferência.
- Não existe ação "Definir texto". O certo é **Colar**, que só funciona com o campo focado,
  por isso o clique no `searchEt` antes.
- Se *View id* não achar o elemento no seu aparelho, use *Identificar no app*: o MacroDroid
  abre o Youcine e você toca no elemento.
- O ▶ (testar) do MacroDroid roda com `title` vazio. Teste pelo AniBridge ou abrindo no
  navegador: `https://trigger.macrodroid.com/<seu-id>/yc?title=Naruto&x=1010&y=126`.

### 5. Calibrar a posição da lupa (X, Y)

No AniBridge: **Config**.

1. Em **MacroDroid**, cole a **URL inteira** do webhook (o app separa o ID e o `yc`) → Salvar.
2. Em **Posição da lupa do Youcine**, toque em **Usar sugestão**. Ele calcula pela tela do seu
   celular a partir de um aparelho de referência (Redmi Note 10: `1010, 126`).
3. **Testar envio.** Se o Youcine abrir e cair na busca, pronto.

Se não acertar, meça a posição exata:

1. *Configurações → Sobre o telefone →* toque 7× em *Número da versão* (ou *Versão MIUI*)
   para liberar as **Opções do desenvolvedor**.
2. *Opções do desenvolvedor →* ative **Localização do ponteiro**.
3. Abra o Youcine e encoste o dedo na **lupa** (canto superior direito da home). O topo da
   tela mostra `X:1010.5 Y:126.3`.
4. Digite esses números (sem decimais) em X e Y no AniBridge → Salvar → Testar.
5. Desative *Localização do ponteiro*.

### 6. Instalar como app

**Config → Instalar como app** (ou menu ⋮ do Chrome → *Instalar app* / *Adicionar à tela
inicial*). Em MIUI, se o ícone não aparecer: *Configurações → Apps → Chrome → Permissões →
Atalhos na tela inicial*.

---

## Uso

| Tela | O que tem |
|---|---|
| **Listas** | Aba **Todos** + Assistindo, Reassistindo, Planejado, Concluído, Pausado, Dropado. Busca, gênero, ano, ordem. *Copiar títulos* da aba atual. |
| **Favoritos** | Seus anime favoritos do AniList **com filtros**: *Todos / Fora da lista / Na lista*, gênero, ano, formato, ordem (ordem dos favoritos, nota, título, ano). "Fora da lista" mostra o que você favoritou e nunca adicionou. |
| **Descobrir** | Busca no catálogo do AniList: texto, gêneros, ano, temporada, formato, situação, nota mínima, ordem. |
| **Config** | MacroDroid, posição da lupa, idioma do título (inglês costuma bater melhor com o Youcine), limpar sufixos tipo "Season 2", instalar, sair. |

Tocar na capa abre os detalhes (sinopse, estúdio, gêneros). O botão **Youcine** envia o
título; se o MacroDroid não estiver configurado, o app copia o título e abre o Youcine para
você colar.

## Problemas comuns

| Sintoma | Causa e solução |
|---|---|
| Cola `[title]` ou `{lv=title}` literal | Falta a variável local `title` na macro (passo 4.1), ou o nome está diferente. |
| Youcine abre e fica na home | X,Y errado para seu celular → passo 5. |
| Nada acontece | Acessibilidade do MacroDroid desligou (MIUI desliga ao limpar memória). Reative e deixe *Sem restrições* de bateria. |
| Busca vazia ou anime não achado | O nome no Youcine é outro. Troque o idioma do título em Config ou use *Copiar*. |
| Login: `invalid redirect` | Redirect URL do client ≠ endereço aberto (passo 2). |
| "Muitas buscas em pouco tempo" | Limite do AniList (~90 req/min). Espere 1 min. |
| Reinstalou o MacroDroid | O ID do webhook muda. Cole a nova URL em Config. |

## Limitações

- Envia **um título por vez**: quando o Youcine abre, o Chrome congela o AniBridge em segundo
  plano, então fila automática não é confiável. Para vários, use *Copiar títulos*.
- Depende da tela do Youcine. Se uma atualização mudar a lupa ou os IDs `searchEt`/`mTvSearch`,
  a macro precisa de ajuste.
- O webhook passa pelo servidor do MacroDroid (Firebase), precisa de internet.
- Só Android (o MacroDroid e o Youcine são Android).

## Estrutura

```
index.html  styles.css  app.js     o app (HTML/CSS/JS puro, sem build)
sw.js  manifest.webmanifest        instalação e cache (network-first)
icons/                             ícones (192, 512, maskable, apple-touch, favicon)
_headers                           Content-Type do manifest no Netlify
docs/demo.gif                      demonstração
```

Rodar local: qualquer servidor estático, ex. `npx serve .`. O login do AniList só funciona no
endereço cadastrado como Redirect URL; em `localhost` crie um segundo client ou use
*Já tenho um token de acesso* na tela inicial.

Feito com a API GraphQL pública do [AniList](https://anilist.co) e o
[MacroDroid](https://www.macrodroid.com). Sem relação oficial com AniList, MacroDroid ou Youcine.
