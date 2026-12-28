import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} from 'discord.js';
import { db } from '../database/db.js';
import { getPollData, buildPollPayload } from '../services/pollRenderer.js';
import { schedulePollClose } from '../services/pollManager.js';

const commonSessions = new Map();

const TAG_ICONS = {
  STEAM: '🟦 Steam',
  EPIC: '⬛ Epic',
  CROSS: '🟦⬛ Steam + Epic'
};

function cleanOldSessions() {
  const cutoff = Date.now() - 45 * 60 * 1000;
  for (const [id, session] of commonSessions.entries()) {
    if (session.updatedAt < cutoff) commonSessions.delete(id);
  }
}

export function createCommonGamesSession(id, data) {
  cleanOldSessions();
  const state = {
    id,
    guildId: data.guildId,
    channelId: data.channelId,
    createdBy: data.createdBy,
    users: data.users,
    sourceLabel: data.sourceLabel,
    platformFilter: data.platformFilter,
    commonGames: data.commonGames,
    warnings: data.warnings,
    selectedKeys: [],
    updatedAt: Date.now()
  };
  commonSessions.set(id, state);
  return state;
}

export function buildCommonGamesPayload(state) {
  const { users, sourceLabel, commonGames, warnings, selectedKeys } = state;
  const shownGames = commonGames.slice(0, 25);

  const participantMentions = users.map((u) => `<@${u.id}>`).join(', ');
  const headerLines = [
    `👥 **Grupo (${users.length}):** ${participantMentions}`,
    `📍 **Origem:** ${sourceLabel}`
  ];

  if (warnings.length > 0) {
    headerLines.push('', '**⚠️ Avisos:**', ...warnings);
  }

  let gamesBlock = '';
  if (commonGames.length === 0) {
    gamesBlock = '\n😔 **Nenhum jogo em comum encontrado** com as contas e filtros atuais.';
  } else {
    const lines = shownGames.map((g, idx) => {
      const icon = g.platform === 'CROSS' ? '🟦⬛' : g.platform === 'EPIC' ? '⬛' : '🟦';
      const hours = g.totalPlaytimeMin >= 60 ? ` *(${Math.round(g.totalPlaytimeMin / 60)}h juntos)*` : '';
      const mark = selectedKeys.includes(g.key) ? '☑️ ' : '';
      return `${mark}**${idx + 1}.** ${icon} ${g.name}${hours}`;
    });

    const extra = commonGames.length > 25 ? `\n*...e mais **${commonGames.length - 25}** jogos em comum.*` : '';
    gamesBlock = `\n🎮 **Jogos em comum (${commonGames.length}):**\n${lines.join('\n')}${extra}`;
  }

  const embed = new EmbedBuilder()
    .setColor(commonGames.length > 0 ? 0x2ECC71 : 0xE67E22)
    .setTitle('🤝 Jogos em Comum (Steam & Epic)')
    .setDescription(`${headerLines.join('\n')}\n${gamesBlock}`)
    .setFooter({
      text:
        commonGames.length >= 2
          ? 'Usa a Roleta para sortear já ou seleciona 2 a 5 jogos para lançar uma Poll'
          : 'Cada pessoa pode configurar as suas contas com /perfil'
    });

  const components = [];

  if (commonGames.length >= 2) {
    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId(`cg:select:${state.id}`)
      .setPlaceholder('🗳️ Selecionar 2 a 5 jogos para criar Poll')
      .setMinValues(0)
      .setMaxValues(Math.min(5, shownGames.length))
      .addOptions(
        shownGames.map((g) => ({
          label: g.name.slice(0, 100),
          description: TAG_ICONS[g.platform] || 'Jogo em comum',
          value: g.key,
          default: selectedKeys.includes(g.key)
        }))
      );
    components.push(new ActionRowBuilder().addComponents(selectMenu));
  }

  if (commonGames.length >= 1) {
    const btnRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`cg:roulette:${state.id}`)
        .setLabel('🎲 Roleta (Escolher à Sorte)')
        .setStyle(ButtonStyle.Primary)
    );

    if (commonGames.length >= 2) {
      btnRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`cg:poll:${state.id}`)
          .setLabel(`🚀 Criar Poll (${selectedKeys.length}/5)`)
          .setStyle(ButtonStyle.Success)
          .setDisabled(selectedKeys.length < 2)
      );
    }
    components.push(btnRow);
  }

  return { embeds: [embed], components };
}

export async function handleCommonGamesSelect(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = commonSessions.get(sessionId);

  if (!state) {
    return interaction.reply({
      content: '⏱️ Esta lista expirou. Corre `/jogos-em-comum` novamente.',
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'select') {
    state.selectedKeys = interaction.values;
    state.updatedAt = Date.now();
    return interaction.update(buildCommonGamesPayload(state));
  }
}

export async function handleCommonGamesButton(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = commonSessions.get(sessionId);

  if (!state) {
    return interaction.reply({
      content: '⏱️ Esta lista expirou. Corre `/jogos-em-comum` novamente.',
      flags: MessageFlags.Ephemeral
    });
  }

  state.updatedAt = Date.now();

  if (action === 'roulette') {
    const picked = state.commonGames[Math.floor(Math.random() * state.commonGames.length)];
    const tag = TAG_ICONS[picked.platform] || '🎮';

    const embed = new EmbedBuilder()
      .setColor(0x9146FF)
      .setTitle(`🎲 A Roleta escolheu: ${picked.name}!`)
      .setDescription(`${tag}\nSorteado por <@${interaction.user.id}> entre **${state.commonGames.length}** jogos em comum.`);

    if (picked.storeUrl) embed.setURL(picked.storeUrl);
    if (picked.imageUrl) embed.setImage(picked.imageUrl);

    return interaction.reply({ embeds: [embed] });
  }

  if (action === 'poll') {
    if (state.selectedKeys.length < 2) {
      return interaction.reply({
        content: '⚠️ Seleciona pelo menos **2 jogos** no menu acima antes de criar a Poll.',
        flags: MessageFlags.Ephemeral
      });
    }

    const modal = new ModalBuilder()
      .setCustomId(`cg_m:poll:${sessionId}`)
      .setTitle('Criar Poll dos Jogos em Comum');

    const titleInput = new TextInputBuilder()
      .setCustomId('title')
      .setLabel('Título da votação')
      .setStyle(TextInputStyle.Short)
      .setValue('O que vamos jogar agora?')
      .setMaxLength(150)
      .setRequired(true);

    const durationInput = new TextInputBuilder()
      .setCustomId('duration')
      .setLabel('Duração em minutos (ex: 15, 30)')
      .setStyle(TextInputStyle.Short)
      .setValue('15')
      .setMaxLength(5)
      .setRequired(true);

    const maxVotesInput = new TextInputBuilder()
      .setCustomId('max_votes')
      .setLabel('Máx. votos por pessoa (0 = sem limite)')
      .setStyle(TextInputStyle.Short)
      .setValue('0')
      .setMaxLength(1)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder().addComponents(titleInput),
      new ActionRowBuilder().addComponents(durationInput),
      new ActionRowBuilder().addComponents(maxVotesInput)
    );

    return interaction.showModal(modal);
  }
}

export async function handleCommonGamesModal(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = commonSessions.get(sessionId);

  if (action !== 'poll' || !state) {
    return interaction.reply({
      content: '⏱️ Esta sessão expirou. Corre `/jogos-em-comum` novamente.',
      flags: MessageFlags.Ephemeral
    });
  }

  const selectedGames = state.commonGames.filter((g) => state.selectedKeys.includes(g.key)).slice(0, 5);
  if (selectedGames.length < 2) {
    return interaction.reply({
      content: '⚠️ Seleciona pelo menos 2 jogos válidos.',
      flags: MessageFlags.Ephemeral
    });
  }

  const title = interaction.fields.getTextInputValue('title')?.trim() || 'O que vamos jogar agora?';
  const durationRaw = parseInt(interaction.fields.getTextInputValue('duration')?.trim() || '15', 10);
  const maxVotesRaw = parseInt(interaction.fields.getTextInputValue('max_votes')?.trim() || '0', 10);

  const duracaoMin = Number.isInteger(durationRaw) && durationRaw >= 1 && durationRaw <= 10080 ? durationRaw : 15;
  const maxVotes =
    Number.isInteger(maxVotesRaw) && maxVotesRaw >= 1 ? Math.min(maxVotesRaw, selectedGames.length) : 0;
  const endsAt = Math.floor(Date.now() / 1000) + duracaoMin * 60;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const channel = await interaction.client.channels.fetch(state.channelId).catch(() => null);
  if (!channel?.isTextBased()) {
    return interaction.editReply('❌ Não consegui publicar a Poll neste canal.');
  }

  const createPollTx = db.transaction((games) => {
    const info = db
      .prepare(
        'INSERT INTO polls (guild_id, channel_id, title, created_by, ends_at, max_votes) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(state.guildId, state.channelId, title, interaction.user.id, endsAt, maxVotes);

    const pollId = Number(info.lastInsertRowid);
    const insertOpt = db.prepare(
      'INSERT INTO poll_options (poll_id, slot_index, game_name, platform, external_id, store_url, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );

    games.forEach((game, idx) => {
      insertOpt.run(
        pollId,
        idx,
        game.name,
        game.pollPlatform,
        game.externalId,
        game.storeUrl,
        game.imageUrl
      );
    });

    return pollId;
  });

  const pollId = createPollTx(selectedGames);
  const pollData = getPollData(pollId);
  const sent = await channel.send(buildPollPayload(pollData));

  db.prepare('UPDATE polls SET message_id = ? WHERE id = ?').run(sent.id, pollId);
  schedulePollClose(interaction.client, { id: pollId, ends_at: endsAt });

  return interaction.editReply(`🚀 **Poll #${pollId}** criada neste canal com os ${selectedGames.length} jogos escolhidos!`);
}