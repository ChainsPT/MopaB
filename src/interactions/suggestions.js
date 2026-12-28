import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  PermissionFlagsBits
} from 'discord.js';
import { db } from '../database/db.js';
import { getPollData, buildPollPayload } from '../services/pollRenderer.js';
import { schedulePollClose } from '../services/pollManager.js';

const panelSessions = new Map();

const PLATFORM_LABELS = {
  STEAM: '🟦 Steam',
  EPIC: '⬛ Epic Games',
  OTHER: '🎮 Outro'
};

function cleanOldSessions() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, session] of panelSessions.entries()) {
    if (session.updatedAt < cutoff) panelSessions.delete(id);
  }
}

export function createSuggestionPanelSession(id, guildId, channelId) {
  cleanOldSessions();
  const state = {
    id,
    guildId,
    channelId,
    selectedIds: [],
    notice: '',
    updatedAt: Date.now()
  };
  panelSessions.set(id, state);
  return state;
}

export function buildSuggestionCard(suggestion, hasConfiguredChannel = true) {
  const badge = PLATFORM_LABELS[suggestion.platform] || PLATFORM_LABELS.OTHER;
  const isPending = suggestion.status === 'PENDING';
  const isApproved = suggestion.status === 'APPROVED';

  let color = 0x3498DB;
  let statusText = '⏳ Pendente de aprovação';
  if (isApproved) {
    color = 0x2ECC71;
    statusText = `✅ Aprovado${suggestion.reviewed_by ? ` por <@${suggestion.reviewed_by}>` : ''}`;
  } else if (suggestion.status === 'REJECTED') {
    color = 0xE74C3C;
    statusText = `❌ Rejeitado${suggestion.reviewed_by ? ` por <@${suggestion.reviewed_by}>` : ''}`;
  }

  const lines = [
    `${badge}`,
    `👤 **Sugerido por:** <@${suggestion.user_id}>`,
    `📌 **Estado:** ${statusText}`
  ];

  if (suggestion.note) {
    lines.push(`\n💬 *"${suggestion.note}"*`);
  }

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`💡 Sugestão #${suggestion.id}: ${suggestion.game_name}`)
    .setDescription(lines.join('\n'));

  if (suggestion.store_url) embed.setURL(suggestion.store_url);
  if (suggestion.image_url) embed.setThumbnail(suggestion.image_url);

  if (!hasConfiguredChannel && isPending) {
    embed.setFooter({ text: 'Dica para Staff: usa /sugestoes para escolher um canal dedicado às sugestões' });
  }

  const components = [];
  if (isPending) {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`sug_rev:approve:${suggestion.id}`)
        .setLabel('Aprovar')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`sug_rev:reject:${suggestion.id}`)
        .setLabel('Rejeitar')
        .setEmoji('❌')
        .setStyle(ButtonStyle.Danger)
    );
    components.push(row);
  }

  return { embeds: [embed], components };
}

export function buildSuggestionPanelPayload(state, guild) {
  const config = db
    .prepare('SELECT suggestions_channel_id FROM guild_config WHERE guild_id = ?')
    .get(state.guildId);
  const channelId = config?.suggestions_channel_id || null;

  const approved = db
    .prepare(
      "SELECT * FROM game_suggestions WHERE guild_id = ? AND status = 'APPROVED' ORDER BY created_at DESC LIMIT 25"
    )
    .all(state.guildId);

  const pendingCount =
    db
      .prepare("SELECT COUNT(*) AS count FROM game_suggestions WHERE guild_id = ? AND status = 'PENDING'")
      .get(state.guildId)?.count || 0;

  // Mantém apenas IDs selecionados que continuam aprovados
  const validApprovedIds = new Set(approved.map((g) => String(g.id)));
  state.selectedIds = state.selectedIds.filter((id) => validApprovedIds.has(id));

  const listText =
    approved.length > 0
      ? approved
          .map((g, i) => {
            const mark = state.selectedIds.includes(String(g.id)) ? '☑️' : '▪️';
            return `${mark} **${i + 1}. ${g.game_name}** (${g.platform}) — por <@${g.user_id}>`;
          })
          .join('\n')
      : '*Ainda não há jogos aprovados na fila. Quando alguém usar `/sugerir`, clica em **✅ Aprovar** para o jogo aparecer aqui.*';

  const embed = new EmbedBuilder()
    .setColor(0x9146FF)
    .setTitle('📋 Gestão de Sugestões de Jogos')
    .setDescription(
      [
        `📢 **Canal das sugestões:** ${channelId ? `<#${channelId}>` : '*Não definido (usa o canal onde o membro escrever)*'}`,
        `⏳ **Pendentes:** ${pendingCount} • ✅ **Aprovados na fila:** ${approved.length}`,
        '',
        '**🎮 Jogos Aprovados:**',
        listText
      ].join('\n')
    )
    .setFooter({ text: 'Seleciona 2 a 5 jogos abaixo para lançar uma Poll instantânea neste canal' });

  const rows = [];

  // Linha 1: Escolher canal das sugestões
  const channelMenu = new ChannelSelectMenuBuilder()
    .setCustomId(`sug_p:channel:${state.id}`)
    .setPlaceholder('📢 Definir canal onde chegam as sugestões')
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

  if (channelId && guild?.channels.cache.has(channelId)) {
    channelMenu.setDefaultChannels(channelId);
  }
  rows.push(new ActionRowBuilder().addComponents(channelMenu));

  // Linha 2: Selecionar jogos aprovados (se existirem)
  if (approved.length > 0) {
    const gameMenu = new StringSelectMenuBuilder()
      .setCustomId(`sug_p:games:${state.id}`)
      .setPlaceholder('🎮 Selecionar jogos aprovados (2 a 5 para Poll)')
      .setMinValues(0)
      .setMaxValues(Math.min(5, approved.length))
      .addOptions(
        approved.map((g) => ({
          label: `[${g.platform}] ${g.game_name}`.slice(0, 100),
          description: g.note ? g.note.slice(0, 100) : `Sugestão #${g.id}`,
          value: String(g.id),
          default: state.selectedIds.includes(String(g.id))
        }))
      );
    rows.push(new ActionRowBuilder().addComponents(gameMenu));
  }

  // Linha 3: Botões de ação
  const actionsRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sug_p:launch_poll:${state.id}`)
      .setLabel(`🚀 Criar Poll (${state.selectedIds.length}/5)`)
      .setStyle(ButtonStyle.Success)
      .setDisabled(state.selectedIds.length < 2),
    new ButtonBuilder()
      .setCustomId(`sug_p:mark_played:${state.id}`)
      .setLabel('🏁 Marcar como Jogado')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(state.selectedIds.length === 0),
    new ButtonBuilder()
      .setCustomId(`sug_p:refresh:${state.id}`)
      .setLabel('🔄 Atualizar')
      .setStyle(ButtonStyle.Primary)
  );
  rows.push(actionsRow);

  return {
    content: state.notice || null,
    embeds: [embed],
    components: rows
  };
}

export async function handleSuggestionReview(interaction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    return interaction.reply({
      content: '❌ Apenas moderadores ou administradores podem aprovar/rejeitar sugestões.',
      flags: MessageFlags.Ephemeral
    });
  }

  const [, action, idStr] = interaction.customId.split(':');
  const sugId = Number(idStr);
  const suggestion = db.prepare('SELECT * FROM game_suggestions WHERE id = ?').get(sugId);

  if (!suggestion) {
    return interaction.reply({
      content: '❌ Esta sugestão já não existe na base de dados.',
      flags: MessageFlags.Ephemeral
    });
  }

  if (suggestion.status !== 'PENDING') {
    return interaction.reply({
      content: 'ℹ️ Esta sugestão já foi analisada anteriormente.',
      flags: MessageFlags.Ephemeral
    });
  }

  const newStatus = action === 'approve' ? 'APPROVED' : 'REJECTED';
  db.prepare('UPDATE game_suggestions SET status = ?, reviewed_by = ? WHERE id = ?').run(
    newStatus,
    interaction.user.id,
    sugId
  );

  const updated = db.prepare('SELECT * FROM game_suggestions WHERE id = ?').get(sugId);
  return interaction.update(buildSuggestionCard(updated, true));
}

export async function handleSuggestionPanelSelect(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = panelSessions.get(sessionId);

  if (!state) {
    return interaction.update({
      content: '⏱️ Esta sessão expirou. Corre `/sugestoes` novamente.',
      embeds: [],
      components: []
    });
  }

  state.notice = '';
  state.updatedAt = Date.now();

  if (action === 'channel') {
    const newChannelId = interaction.values[0];
    db.prepare(`
      INSERT INTO guild_config (guild_id, suggestions_channel_id)
      VALUES (?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET suggestions_channel_id = excluded.suggestions_channel_id
    `).run(state.guildId, newChannelId);

    state.notice = `✅ Canal de sugestões atualizado para <#${newChannelId}>!`;
  } else if (action === 'games') {
    state.selectedIds = interaction.values;
  }

  return interaction.update(buildSuggestionPanelPayload(state, interaction.guild));
}

export async function handleSuggestionPanelButton(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = panelSessions.get(sessionId);

  if (!state) {
    return interaction.update({
      content: '⏱️ Esta sessão expirou. Corre `/sugestoes` novamente.',
      embeds: [],
      components: []
    });
  }

  state.notice = '';
  state.updatedAt = Date.now();

  if (action === 'refresh') {
    return interaction.update(buildSuggestionPanelPayload(state, interaction.guild));
  }

  if (action === 'mark_played') {
    const updateStmt = db.prepare(
      "UPDATE game_suggestions SET status = 'PLAYED' WHERE id = ? AND guild_id = ?"
    );
    const tx = db.transaction((ids) => {
      for (const id of ids) {
        updateStmt.run(Number(id), state.guildId);
      }
    });
    tx(state.selectedIds);

    const count = state.selectedIds.length;
    state.selectedIds = [];
    state.notice = `🏁 **${count}** ${count === 1 ? 'jogo marcado' : 'jogos marcados'} como jogado(s) e removido(s) da fila.`;
    return interaction.update(buildSuggestionPanelPayload(state, interaction.guild));
  }

  if (action === 'launch_poll') {
    if (state.selectedIds.length < 2) {
      state.notice = '⚠️ Seleciona pelo menos **2 jogos** no menu acima para criar uma Poll.';
      return interaction.update(buildSuggestionPanelPayload(state, interaction.guild));
    }

    const modal = new ModalBuilder()
      .setCustomId(`sug_pm:create_poll:${sessionId}`)
      .setTitle('Lançar Poll dos Aprovados');

    const titleInput = new TextInputBuilder()
      .setCustomId('title')
      .setLabel('Título da votação')
      .setStyle(TextInputStyle.Short)
      .setValue('Jogo da Próxima Stream')
      .setMaxLength(150)
      .setRequired(true);

    const durationInput = new TextInputBuilder()
      .setCustomId('duration')
      .setLabel('Duração em minutos (ex: 30, 60)')
      .setStyle(TextInputStyle.Short)
      .setValue('60')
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

export async function handleSuggestionPollModal(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = panelSessions.get(sessionId);

  if (action !== 'create_poll' || !state) {
    return interaction.reply({
      content: '⏱️ Esta sessão expirou. Corre `/sugestoes` novamente.',
      flags: MessageFlags.Ephemeral
    });
  }

  const title = interaction.fields.getTextInputValue('title')?.trim() || 'Jogo da Stream';
  const durationRaw = parseInt(interaction.fields.getTextInputValue('duration')?.trim() || '60', 10);
  const maxVotesRaw = parseInt(interaction.fields.getTextInputValue('max_votes')?.trim() || '0', 10);

  const duracaoMin = Number.isInteger(durationRaw) && durationRaw >= 1 && durationRaw <= 10080 ? durationRaw : 60;
  const placeholders = state.selectedIds.map(() => '?').join(',');
  const games = db
    .prepare(
      `SELECT * FROM game_suggestions WHERE guild_id = ? AND status = 'APPROVED' AND id IN (${placeholders})`
    )
    .all(state.guildId, ...state.selectedIds.map(Number));

  if (games.length < 2) {
    state.notice = '⚠️ Os jogos selecionados já não estão disponíveis (mínimo 2).';
    return interaction.update(buildSuggestionPanelPayload(state, interaction.guild));
  }

  const maxVotes =
    Number.isInteger(maxVotesRaw) && maxVotesRaw >= 1 ? Math.min(maxVotesRaw, games.length) : 0;
  const endsAt = Math.floor(Date.now() / 1000) + duracaoMin * 60;

  if (interaction.isFromMessage()) {
    await interaction.deferUpdate();
  } else {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const channel = await interaction.client.channels.fetch(state.channelId).catch(() => null);
  if (!channel?.isTextBased()) {
    state.notice = '❌ Não consegui publicar a Poll neste canal.';
    return interaction.editReply(buildSuggestionPanelPayload(state, interaction.guild));
  }

  const createPollTx = db.transaction((selectedGames) => {
    const info = db
      .prepare(
        'INSERT INTO polls (guild_id, channel_id, title, created_by, ends_at, max_votes) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(state.guildId, state.channelId, title, interaction.user.id, endsAt, maxVotes);

    const pollId = Number(info.lastInsertRowid);
    const insertOpt = db.prepare(
      'INSERT INTO poll_options (poll_id, slot_index, game_name, platform, external_id, store_url, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );

    selectedGames.forEach((game, idx) => {
      insertOpt.run(
        pollId,
        idx,
        game.game_name,
        game.platform,
        game.external_id,
        game.store_url,
        game.image_url
      );
    });

    return pollId;
  });

  const pollId = createPollTx(games);
  const pollData = getPollData(pollId);
  const sent = await channel.send(buildPollPayload(pollData));

  db.prepare('UPDATE polls SET message_id = ? WHERE id = ?').run(sent.id, pollId);
  schedulePollClose(interaction.client, { id: pollId, ends_at: endsAt });

  state.selectedIds = [];
  state.notice = `🚀 **Poll #${pollId}** publicada em <#${channel.id}> com ${games.length} jogos da fila!`;
  return interaction.editReply(buildSuggestionPanelPayload(state, interaction.guild));
}