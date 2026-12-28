# MopaB - Bot Discord para Comunidades Gaming e Streams

## Convidar o MopaB para o teu Servidor

**[➕ Adicionar MopaB ao Discord](https://discord.com/oauth2/authorize?client_id=1587103981241634988&permissions=275146427392&integration_type=0&scope=bot+applications.commands)**

> *Depois de adicionar o bot, coloca o cargo **MopaB** acima dos cargos que quiseres usar em botões de auto-cargo e corre `/help` no servidor.*

Bot modular desenvolvido em **Node.js (discord.js v14)** e **SQLite** para gerir votações de jogos, sugestões da comunidade, cruzamento de bibliotecas Steam/Epic e anúncios visuais com auto-cargos. Funciona automaticamente em múltiplos servidores.

## Funcionalidades

- **Votações de Jogos (`/poll-stream`)** — Pesquisa oficial Steam e Epic Games (via IGDB), capas oficiais, votos múltiplos configuráveis, ranking ao vivo e encerramento automático com anúncio do vencedor.
- **Fila de Sugestões (`/sugerir` e `/sugestoes`)** — Os membros sugerem jogos com proteção anti-duplicados; a staff aprova/rejeita por botões e transforma 2 a 5 jogos aprovados numa Poll num clique.
- **Jogos em Comum (`/perfil` e `/jogos-em-comum`)** — Sincronização automática da biblioteca Steam + painel visual rápido para jogos da Epic Games. Deteta automaticamente quem está na chamada de voz, cruza bibliotecas cross-platform e inclui Roleta e criação direta de Poll.
- **Mensagens Visuais e Auto-Cargos (`/mensagem` e `Editar com MopaB`)** — Editor com pré-visualização ao vivo, templates guardados, botões de auto-cargo e edição pelo botão direito em qualquer mensagem do bot.
- **Guia Interativo (`/help`)** — Manual paginado dentro do Discord com menu de categorias e guia rápido para a staff.

## Pré-requisitos (Self-Hosting)

- **Node.js 20+**
- Aplicação criada no [Discord Developer Portal](https://discord.com/developers/applications) com **Server Members Intent** ativado no separador *Bot*.
- *(Recomendado)* Chaves gratuitas da [Twitch Developers](https://dev.twitch.tv/console) (IGDB/Epic) e [Steam Web API](https://steamcommunity.com/dev/apikey).

## Instalação e Arranque

```bash
git clone https://github.com/ChainsPT/MopaB.git
cd MopaB
npm install
cp .env.example .env
npm run deploy
npm start
```

## Permissões Recomendadas no Convite

Scopes: `bot` e `applications.commands`.
Permissões: `View Channels`, `Send Messages`, `Embed Links`, `Read Message History` e `Manage Roles` *(coloca o cargo do MopaB acima dos cargos usados nos botões de auto-cargo)*.

## Comandos Principais

| Comando | Acesso | Descrição |
|---|---|---|
| `/help` | Todos | Abre o guia interativo completo |
| `/sugerir` | Todos | Sugere um jogo (Steam/Epic) para a stream |
| `/perfil` | Todos | Vincula Steam, gere lista Epic e consulta perfil |
| `/jogos-em-comum` | Todos | Cruza jogos Steam/Epic da call ou amigos escolhidos |
| `/poll-stream` | Staff | Cria votação com capas, temporizador e ranking ao vivo |
| `/sugestoes` | Staff | Painel visual para gerir canal, fila aprovada e lançar Polls |
| `/mensagem` | Staff | Editor visual de embeds, templates e botões de auto-cargo |
| *Botão direito -> Apps -> Editar com MopaB* | Staff | Edita qualquer mensagem já enviada pelo bot |
