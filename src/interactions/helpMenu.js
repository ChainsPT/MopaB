import {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle
} from 'discord.js';

const PAGE_ORDER = ['home', 'polls', 'suggestions', 'common', 'messages', 'staff'];

const MENU_OPTIONS = [
  {
    key: 'home',
    label: 'Visão Geral',
    description: 'Resumo de tudo o que o MopaB faz',
    emoji: '🏠'
  },
  {
    key: 'polls',
    label: 'Votações de Jogos',
    description: 'Criar polls Steam/Epic, votar e encerrar',
    emoji: '🗳️'
  },
  {
    key: 'suggestions',
    label: 'Fila de Sugestões',
    description: 'Sugerir jogos, aprovar e lançar polls da fila',
    emoji: '💡'
  },
  {
    key: 'common',
    label: 'Jogos em Comum & Perfil',
    description: 'Vincular Steam/Epic, comparar na call e Roleta',
    emoji: '🤝'
  },
  {
    key: 'messages',
    label: 'Mensagens & Auto-Cargos',
    description: 'Editor visual, templates e editar pelo botão direito',
    emoji: '🎨'
  },
  {
    key: 'staff',
    label: 'Guia Rápido de Configuração (Staff)',
    description: 'Checklist inicial para donos e moderadores',
    emoji: '🛠️'
  }
];

function buildEmbedForPage(pageKey, client) {
  const botAvatar = client.user?.displayAvatarURL();
  const pageIndex = Math.max(0, PAGE_ORDER.indexOf(pageKey));
  const footerText = `MopaB • Página ${pageIndex + 1} de ${PAGE_ORDER.length} • Usa o menu ou os botões abaixo para navegar`;

  const base = () => {
    const embed = new EmbedBuilder().setColor(0x9146FF).setFooter({ text: footerText });
    if (botAvatar) embed.setThumbnail(botAvatar);
    return embed;
  };

  if (pageKey === 'polls') {
    return base()
      .setTitle('🗳️ Votações de Jogos (`/poll-stream`)')
      .setDescription(
        'Cria votações visuais com **capas oficiais da Steam e Epic Games**, temporizador automático e ranking atualizado ao vivo.'
      )
      .addFields(
        {
          name: '🛡️ Como criar uma votação',
          value: [
            'Usa **`/poll-stream`** e preenche:',
            '• **`titulo`** — Nome da votação *(ex: Jogo da Stream de Hoje)*',
            '• **`duracao`** — Tempo em minutos *(ex: 15, 60, 1440)*',
            '• **`jogo1` a `jogo5`** — Começa a escrever e escolhe da lista `[STEAM]` ou `[EPIC]`',
            '• **`max_votos`** *(opcional)* — Limite de jogos por pessoa *(vazio = sem limite)*'
          ].join('\n')
        },
        {
          name: '🌍 Como funciona para quem vota',
          value: [
            '• **Votar / Remover:** Clica no botão do jogo para votar; clica novamente para retirar o voto.',
            '• **Ranking ao vivo:** Os cartões reordenam automaticamente do 1.º para o último lugar (🥇 🥈 🥉), mantendo os botões fixos para evitar cliques errados.',
            '• **Encerramento:** Quando o tempo acaba (ou ao clicar em **🔒 Encerrar Poll**), o MopaB anuncia o vencedor e a classificação final.'
          ].join('\n')
        }
      );
  }

  if (pageKey === 'suggestions') {
    return base()
      .setTitle('💡 Fila de Sugestões de Jogos')
      .setDescription(
        'Permite à comunidade sugerir jogos para a stream e à equipa aprová-los e transformá-los em votações sem voltar a escrever nada.'
      )
      .addFields(
        {
          name: '🌍 Para todos os membros — `/sugerir`',
          value: [
            '• Escolhe o **`jogo`** pela pesquisa automática (Steam/Epic) e adiciona um **`motivo`** opcional.',
            '• O MopaB evita sugestões duplicadas e envia um cartão com capa para análise da equipa.'
          ].join('\n')
        },
        {
          name: '🛡️ Para a Staff — Aprovação e `/sugestoes`',
          value: [
            '• Nos cartões de sugestão, clica em **✅ Aprovar** ou **❌ Rejeitar**.',
            '• Abre **`/sugestoes`** para aceder ao painel visual onde podes:',
            '  1. Definir o **canal dedicado** onde chegam as sugestões.',
            '  2. Ver todos os jogos aprovados na fila.',
            '  3. Selecionar **2 a 5 jogos** e clicar em **🚀 Criar Poll** no canal atual.',
            '  4. Clicar em **🏁 Marcar como Jogado** para limpar jogos já feitos da fila.'
          ].join('\n')
        }
      );
  }

  if (pageKey === 'common') {
    return base()
      .setTitle('🤝 Jogos em Comum (Steam & Epic) e Perfil')
      .setDescription(
        'Descobre em segundos que jogos o grupo inteiro tem em comum — mesmo quando uns têm o jogo na Steam e outros na Epic.'
      )
      .addFields(
        {
          name: '🌍 Passo 1 — Configurar o teu perfil (só fazes uma vez)',
          value: [
            '• **`/perfil vincular-steam`** — Cola o link do teu perfil Steam, nome personalizado ou SteamID64 *(sincroniza a biblioteca inteira automaticamente)*.',
            '• **`/perfil epic`** — Abre o painel visual para marcar até 20 jogos populares num clique ou usar **➕ Adicionar Outros (Lista)** para colar vários jogos de uma vez.',
            '• **`/perfil ver`** — Consulta a tua conta Steam e a tua lista Epic (ou a de um amigo).'
          ].join('\n')
        },
        {
          name: '🌍 Passo 2 — Cruzar bibliotecas com `/jogos-em-comum`',
          value: [
            '• **Na chamada de voz:** Entra numa call com amigos e corre `/jogos-em-comum` (deteta automaticamente toda a gente na sala).',
            '• **Fora de call:** Seleciona os amigos nas opções `membro1` a `membro4` e filtra por loja se quiseres.',
            '• **Decidir na hora:** Usa **🎲 Roleta** para sortear um jogo imediatamente ou seleciona 2 a 5 jogos e clica em **🚀 Criar Poll**.'
          ].join('\n')
        },
        {
          name: '🔒 Dica importante sobre a Steam',
          value:
            'Se o bot avisar que o perfil está privado, vai à **Steam → Editar Perfil → Definições de Privacidade** e altera **Detalhes dos jogos** para **Público**.'
        }
      );
  }

  if (pageKey === 'messages') {
    return base()
      .setTitle('🎨 Mensagens Personalizadas e Auto-Cargos')
      .setDescription(
        'Cria anúncios, regras e painéis de cargos com pré-visualização ao vivo, sem códigos complicados nem copiar IDs.'
      )
      .addFields(
        {
          name: '🛡️ Criar e publicar — `/mensagem`',
          value: [
            'Corre **`/mensagem`** (com opções facultativas de `template` e `mencionar`) para abrir o editor privado:',
            '• **✏️ Escrever Texto** — Define título e corpo da mensagem (suporta `**negrito**`, `*itálico*`, listas e links).',
            '• **🎨 Cor & 📢 Canal** — Escolhe nos menus dropdown.',
            '• **🎭 Botões de Auto-Cargo** — Seleciona até 5 cargos para criar botões interativos (clicar adiciona/remove o cargo).',
            '• **🖼️ Imagem / Rodapé** e **💾 Guardar Template** — Adiciona banner/rodapé e guarda modelos para reutilizar depois.'
          ].join('\n')
        },
        {
          name: '🛡️ Editar mensagens já publicadas',
          value:
            'Clica com o **botão direito** em cima de qualquer mensagem enviada pelo MopaB → **Apps** → **Editar com MopaB**. O editor abre já preenchido com o texto, cor e cargos atuais!'
        }
      );
  }

  if (pageKey === 'staff') {
    return base()
      .setTitle('🛠️ Guia Rápido de Configuração (Staff)')
      .setDescription(
        'Checklist de 3 passos para deixar o **MopaB** pronto a usar em qualquer servidor:'
      )
      .addFields(
        {
          name: '1️⃣ Hierarquia de Cargos (para Auto-Cargos)',
          value:
            'Em **Definições do Servidor → Cargos**, arrasta o cargo do **MopaB** para **cima** de todos os cargos que vais atribuir em botões do `/mensagem`.'
        },
        {
          name: '2️⃣ Canal de Sugestões',
          value:
            'Corre **`/sugestoes`** e escolhe no primeiro menu dropdown o canal onde queres receber os pedidos de jogos dos membros (pode ser um canal público ou privado de Staff).'
        },
        {
          name: '3️⃣ Quem pode usar cada comando?',
          value: [
            '• **🌍 Todos os membros:** `/help`, `/sugerir`, `/perfil`, `/jogos-em-comum` e votar em polls / clicar em botões de cargo.',
            '• **🛡️ Staff** *(permissão Gerir Mensagens)*: `/poll-stream`, `/sugestoes`, Aprovar/Rejeitar sugestões, `/mensagem` e `Editar com MopaB`.'
          ].join('\n')
        }
      );
  }

  // Página inicial ('home')
  return base()
    .setTitle('🤖 Central de Ajuda — MopaB')
    .setDescription(
      [
        'Bem-vindo ao **MopaB**, o assistente da comunidade para votações de jogos, sugestões, sessões em grupo e anúncios visuais.',
        '',
        '**Legenda:** `🌍 Todos os membros` • `🛡️ Staff (Gerir Mensagens)`',
        'Escolhe uma categoria no menu abaixo para ver explicações passo a passo.'
      ].join('\n')
    )
    .addFields(
      {
        name: '🗳️ Votações de Jogos',
        value: '🛡️ `/poll-stream` — Polls com capas Steam/Epic, votos múltiplos e ranking ao vivo.',
        inline: false
      },
      {
        name: '💡 Fila de Sugestões',
        value: '🌍 `/sugerir` • 🛡️ `/sugestoes` — Sugere jogos, aprova na fila e lança Polls num clique.',
        inline: false
      },
      {
        name: '🤝 Jogos em Comum & Perfil',
        value: '🌍 `/perfil` • 🌍 `/jogos-em-comum` — Cruza Steam + Epic na call, com 🎲 Roleta e Poll direta.',
        inline: false
      },
      {
        name: '🎨 Mensagens & Auto-Cargos',
        value: '🛡️ `/mensagem` • 🛡️ *Botão direito → Apps → Editar com MopaB* — Editor visual com templates e cargos.',
        inline: false
      },
      {
        name: '🛠️ Novo no servidor?',
        value: 'Seleciona **Guia Rápido de Configuração (Staff)** no menu abaixo para a checklist de 3 passos.',
        inline: false
      }
    );
}

export function buildHelpPayload(pageKey, client) {
  const safeKey = PAGE_ORDER.includes(pageKey) ? pageKey : 'home';
  const currentIdx = PAGE_ORDER.indexOf(safeKey);

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId('help:select')
    .setPlaceholder('📚 Escolhe uma secção do guia...')
    .addOptions(
      MENU_OPTIONS.map((opt) => ({
        label: opt.label,
        description: opt.description,
        value: opt.key,
        emoji: opt.emoji,
        default: opt.key === safeKey
      }))
    );

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('help:home')
      .setLabel('Início')
      .setEmoji('🏠')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safeKey === 'home'),
    new ButtonBuilder()
      .setCustomId(`help:prev:${safeKey}`)
      .setLabel('Anterior')
      .setEmoji('⬅️')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(currentIdx <= 0),
    new ButtonBuilder()
      .setCustomId(`help:next:${safeKey}`)
      .setLabel('Seguinte')
      .setEmoji('➡️')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(currentIdx >= PAGE_ORDER.length - 1)
  );

  return {
    embeds: [buildEmbedForPage(safeKey, client)],
    components: [new ActionRowBuilder().addComponents(selectMenu), navRow]
  };
}

export async function handleHelpSelect(interaction) {
  const selectedKey = interaction.values[0];
  return interaction.update(buildHelpPayload(selectedKey, interaction.client));
}

export async function handleHelpButton(interaction) {
  const [, action, currentKey] = interaction.customId.split(':');

  if (action === 'home') {
    return interaction.update(buildHelpPayload('home', interaction.client));
  }

  const idx = PAGE_ORDER.indexOf(currentKey);
  if (idx === -1) {
    return interaction.update(buildHelpPayload('home', interaction.client));
  }

  if (action === 'prev') {
    const target = PAGE_ORDER[Math.max(0, idx - 1)];
    return interaction.update(buildHelpPayload(target, interaction.client));
  }

  if (action === 'next') {
    const target = PAGE_ORDER[Math.min(PAGE_ORDER.length - 1, idx + 1)];
    return interaction.update(buildHelpPayload(target, interaction.client));
  }
}