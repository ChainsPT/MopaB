import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  PermissionFlagsBits
} from 'discord.js';
import { db } from '../database/db.js';

const builderSessions = new Map();

const COLOR_PRESETS = [
  { label: 'Roxo (Twitch / Stream)', value: '#9146FF', emoji: '🟣' },
  { label: 'Azul (Informativo)', value: '#3498DB', emoji: '🔵' },
  { label: 'Verde (Sucesso / Evento)', value: '#2ECC71', emoji: '🟢' },
  { label: 'Dourado (Destaque)', value: '#F1C40F', emoji: '🟡' },
  { label: 'Vermelho (Aviso / Alerta)', value: '#E74C3C', emoji: '🔴' },
  { label: 'Escuro (Minimalista)', value: '#2B2D31', emoji: '⚫' }
];

function cleanOldSessions() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, session] of builderSessions.entries()) {
    if (session.updatedAt < cutoff) builderSessions.delete(id);
  }
}

export function createBuilderSession(id, initial) {
  cleanOldSessions();
  const state = {
    id,
    mode: initial.mode || 'create', // 'create' | 'edit'
    guildId: initial.guildId,
    channelId: initial.channelId,
    messageId: initial.messageId || null,
    mentionRoleId: initial.mentionRoleId || null,
    title: initial.title || '',
    description: initial.description || '',
    color: initial.color || '#9146FF',
    image: initial.image || '',
    footer: initial.footer || '',
    autoRoleIds: initial.autoRoleIds || [],
    notice: '',
    updatedAt: Date.now()
  };
  builderSessions.set(id, state);
  return state;
}

function parseHexColor(input) {
  const clean = (input || '').trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(clean) ? parseInt(clean, 16) : 0x9146FF;
}

function buildFinalEmbed(state) {
  const hasContent = Boolean(state.title || state.description);
  const embed = new EmbedBuilder()
    .setColor(parseHexColor(state.color))
    .setDescription(
      hasContent
        ? state.description || '\u200B'
        : '*Pré-visualização vazia — clica em **✏️ Escrever Texto** abaixo para começar.*'
    );

  if (state.title) embed.setTitle(state.title.slice(0, 256));
  if (state.image && /^https?:\/\/.+/i.test(state.image)) embed.setImage(state.image);
  if (state.footer) embed.setFooter({ text: state.footer.slice(0, 2048) });

  return embed;
}

function buildAutoRoleComponents(roleIds, guild) {
  const validRoles = roleIds
    .map((id) => guild?.roles.cache.get(id))
    .filter((r) => r && !r.managed && r.id !== guild.id);

  if (validRoles.length === 0) return [];

  const row = new ActionRowBuilder().addComponents(
    validRoles.slice(0, 5).map((role) =>
      new ButtonBuilder()
        .setCustomId(`autorole:${role.id}`)
        .setLabel(role.name.slice(0, 80))
        .setStyle(ButtonStyle.Secondary)
    )
  );
  return [row];
}

export function buildBuilderPayload(state, guild) {
  const hasText = Boolean(state.title || state.description);
  const isEdit = state.mode === 'edit';

  const statusLines = [
    isEdit ? `🛠️ **A editar mensagem** em <#${state.channelId}>` : `🛠️ **Editor de Mensagem** • Destino: <#${state.channelId}>`
  ];
  if (state.mentionRoleId) statusLines.push(`🔔 Vai mencionar: <@&${state.mentionRoleId}>`);
  if (state.autoRoleIds.length > 0) {
    statusLines.push(`🎭 Botões de cargo: ${state.autoRoleIds.map((id) => `<@&${id}>`).join(', ')}`);
  }
  if (state.notice) statusLines.push(`\n${state.notice}`);

  const rows = [];

  // Linha 1: Escolher Cor
  const colorValues = new Set(COLOR_PRESETS.map((c) => c.value.toUpperCase()));
  const selectedColor = state.color?.toUpperCase();
  const colorMenu = new StringSelectMenuBuilder()
    .setCustomId(`msg_b:color:${state.id}`)
    .setPlaceholder('🎨 Escolher cor do cartão')
    .addOptions(
      COLOR_PRESETS.map((preset) => ({
        label: preset.label,
        value: preset.value,
        emoji: preset.emoji,
        default: colorValues.has(selectedColor) && preset.value.toUpperCase() === selectedColor
      }))
    );
  rows.push(new ActionRowBuilder().addComponents(colorMenu));

  // Linha 2: Escolher Canal (apenas ao criar)
  if (!isEdit) {
    const channelMenu = new ChannelSelectMenuBuilder()
      .setCustomId(`msg_b:channel:${state.id}`)
      .setPlaceholder('📢 Escolher canal onde publicar')
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

    if (state.channelId && guild?.channels.cache.has(state.channelId)) {
      channelMenu.setDefaultChannels(state.channelId);
    }
    rows.push(new ActionRowBuilder().addComponents(channelMenu));
  }

  // Linha 3: Botões de Auto-Cargo (opcional)
  const validRoleDefaults = state.autoRoleIds.filter((id) => guild?.roles.cache.has(id)).slice(0, 5);
  const roleMenu = new RoleSelectMenuBuilder()
    .setCustomId(`msg_b:roles:${state.id}`)
    .setPlaceholder('🎭 Adicionar botões de Auto-Cargo (opcional)')
    .setMinValues(0)
    .setMaxValues(5);

  if (validRoleDefaults.length > 0) {
    roleMenu.setDefaultRoles(validRoleDefaults);
  }
  rows.push(new ActionRowBuilder().addComponents(roleMenu));

  // Linha 4: Botões principais
  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`msg_b:text:${state.id}`)
      .setLabel('✏️ Escrever Texto')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`msg_b:media:${state.id}`)
      .setLabel('🖼️ Imagem / Rodapé')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`msg_b:save_tpl:${state.id}`)
      .setLabel('💾 Guardar Template')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!hasText),
    new ButtonBuilder()
      .setCustomId(`msg_b:publish:${state.id}`)
      .setLabel(isEdit ? '✅ Guardar Alterações' : '🚀 Publicar')
      .setStyle(ButtonStyle.Success)
      .setDisabled(!hasText),
    new ButtonBuilder()
      .setCustomId(`msg_b:cancel:${state.id}`)
      .setLabel('Cancelar')
      .setStyle(ButtonStyle.Danger)
  );
  rows.push(actionRow);

  return {
    content: statusLines.join('\n'),
    embeds: [buildFinalEmbed(state)],
    components: rows
  };
}

export async function handleBuilderSelect(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = builderSessions.get(sessionId);

  if (!state) {
    return interaction.update({
      content: '⏱️ Esta sessão de edição expirou. Corre `/mensagem` novamente.',
      embeds: [],
      components: []
    });
  }

  state.notice = '';
  state.updatedAt = Date.now();

  if (action === 'color') {
    state.color = interaction.values[0];
  } else if (action === 'channel') {
    state.channelId = interaction.values[0];
  } else if (action === 'roles') {
    const blocked = [];
    const allowed = [];

    for (const roleId of interaction.values) {
      const role = interaction.guild?.roles.cache.get(roleId);
      if (!role || role.managed || role.id === interaction.guildId) {
        blocked.push(role?.name || roleId);
      } else if (!role.editable) {
        blocked.push(`${role.name} (acima do MopaB)`);
      } else {
        allowed.push(roleId);
      }
    }

    state.autoRoleIds = allowed;
    if (blocked.length > 0) {
      state.notice = `⚠️ Cargos ignorados: **${blocked.join(', ')}**. *(Arrasta o cargo do MopaB para cima deles nas definições do servidor.)*`;
    }
  }

  return interaction.update(buildBuilderPayload(state, interaction.guild));
}

export async function handleBuilderButton(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = builderSessions.get(sessionId);

  if (!state) {
    return interaction.update({
      content: '⏱️ Esta sessão de edição expirou. Corre `/mensagem` novamente.',
      embeds: [],
      components: []
    });
  }

  state.notice = '';
  state.updatedAt = Date.now();

  if (action === 'cancel') {
    builderSessions.delete(sessionId);
    return interaction.update({
      content: '🗑️ Edição cancelada.',
      embeds: [],
      components: []
    });
  }

  if (action === 'text') {
    const modal = new ModalBuilder()
      .setCustomId(`msg_bm:text:${sessionId}`)
      .setTitle('Escrever Mensagem');

    const titleInput = new TextInputBuilder()
      .setCustomId('title')
      .setLabel('Título (opcional)')
      .setStyle(TextInputStyle.Short)
      .setMaxLength(256)
      .setRequired(false);
    if (state.title) titleInput.setValue(state.title.slice(0, 256));

    const descInput = new TextInputBuilder()
      .setCustomId('description')
      .setLabel('Texto da mensagem')
      .setStyle(TextInputStyle.Paragraph)
      .setMaxLength(4000)
      .setRequired(true);
    if (state.description) descInput.setValue(state.description.slice(0, 4000));

    modal.addComponents(
      new ActionRowBuilder().addComponents(titleInput),
      new ActionRowBuilder().addComponents(descInput)
    );
    return interaction.showModal(modal);
  }

  if (action === 'media') {
    const modal = new ModalBuilder()
      .setCustomId(`msg_bm:media:${sessionId}`)
      .setTitle('Imagem e Rodapé');

    const imageInput = new TextInputBuilder()
      .setCustomId('image')
      .setLabel('Link da imagem (opcional)')
      .setPlaceholder('https://...')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);
    if (state.image) imageInput.setValue(state.image.slice(0, 1000));

    const footerInput = new TextInputBuilder()
      .setCustomId('footer')
      .setLabel('Texto de rodapé (opcional)')
      .setStyle(TextInputStyle.Short)
      .setMaxLength(200)
      .setRequired(false);
    if (state.footer) footerInput.setValue(state.footer.slice(0, 200));

    modal.addComponents(
      new ActionRowBuilder().addComponents(imageInput),
      new ActionRowBuilder().addComponents(footerInput)
    );
    return interaction.showModal(modal);
  }

  if (action === 'save_tpl') {
    const modal = new ModalBuilder()
      .setCustomId(`msg_bm:save_tpl:${sessionId}`)
      .setTitle('Guardar como Template');

    const nameInput = new TextInputBuilder()
      .setCustomId('template_name')
      .setLabel('Nome do template')
      .setPlaceholder('Ex: regras, aviso-live, boas-vindas')
      .setStyle(TextInputStyle.Short)
      .setMaxLength(50)
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(nameInput));
    return interaction.showModal(modal);
  }

  if (action === 'publish') {
    const channel = await interaction.client.channels.fetch(state.channelId).catch(() => null);
    if (!channel?.isTextBased()) {
      state.notice = '❌ Não tenho acesso ao canal selecionado.';
      return interaction.update(buildBuilderPayload(state, interaction.guild));
    }

    const embed = buildFinalEmbed(state);
    const components = buildAutoRoleComponents(state.autoRoleIds, interaction.guild);

    if (state.mode === 'edit') {
      const msg = await channel.messages.fetch(state.messageId).catch(() => null);
      if (!msg || msg.author.id !== interaction.client.user.id) {
        builderSessions.delete(sessionId);
        return interaction.update({
          content: '❌ A mensagem original já não existe ou não pertence ao MopaB.',
          embeds: [],
          components: []
        });
      }

      await msg.edit({ embeds: [embed], components });
      builderSessions.delete(sessionId);
      return interaction.update({
        content: `✅ Mensagem atualizada em <#${channel.id}>!`,
        embeds: [],
        components: []
      });
    }

    const content = state.mentionRoleId ? `<@&${state.mentionRoleId}>` : undefined;
    await channel.send({ content, embeds: [embed], components });
    builderSessions.delete(sessionId);

    return interaction.update({
      content: `🚀 Mensagem publicada em <#${channel.id}>! *(Para editar depois: botão direito na mensagem → Apps → Editar com MopaB)*`,
      embeds: [],
      components: []
    });
  }
}

export async function handleCustomMessageModal(interaction) {
  const [, action, sessionId] = interaction.customId.split(':');
  const state = builderSessions.get(sessionId);

  if (!state) {
    return interaction.reply({
      content: '⏱️ Esta sessão expirou. Corre `/mensagem` novamente.',
      flags: MessageFlags.Ephemeral
    });
  }

  state.notice = '';
  state.updatedAt = Date.now();

  if (action === 'text') {
    state.title = interaction.fields.getTextInputValue('title')?.trim() || '';
    state.description = interaction.fields.getTextInputValue('description')?.trim() || '';
  } else if (action === 'media') {
    const image = interaction.fields.getTextInputValue('image')?.trim() || '';
    const footer = interaction.fields.getTextInputValue('footer')?.trim() || '';

    if (image && !/^https?:\/\/.+/i.test(image)) {
      state.notice = '❌ O link da imagem foi ignorado porque tem de começar por `https://`.';
    } else {
      state.image = image;
    }
    state.footer = footer;
  } else if (action === 'save_tpl') {
    const name = interaction.fields.getTextInputValue('template_name')?.trim();
    if (name) {
      const payload = {
        title: state.title,
        description: state.description,
        color: state.color,
        image: state.image,
        footer: state.footer,
        autoRoleIds: state.autoRoleIds
      };
      db.prepare(`
        INSERT INTO message_templates (guild_id, name, payload_json, updated_at)
        VALUES (?, ?, ?, unixepoch())
        ON CONFLICT(guild_id, name) DO UPDATE SET
          payload_json = excluded.payload_json,
          updated_at = unixepoch()
      `).run(state.guildId, name, JSON.stringify(payload));
      state.notice = `💾 Template guardado como **${name}**! Podes carregá-lo depois em \`/mensagem template:${name}\`.`;
    }
  }

  const updated = buildBuilderPayload(state, interaction.guild);
  if (interaction.isFromMessage()) {
    return interaction.update(updated);
  }
  return interaction.reply({ ...updated, flags: MessageFlags.Ephemeral });
}

export async function handleAutoRoleButton(interaction) {
  const roleId = interaction.customId.replace('autorole:', '');
  const role = interaction.guild?.roles.cache.get(roleId);

  if (!role) {
    return interaction.reply({
      content: '❌ Este cargo já não existe no servidor.',
      flags: MessageFlags.Ephemeral
    });
  }

  const me = interaction.guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageRoles) || !role.editable) {
    return interaction.reply({
      content:
        '⚠️ Não tenho permissão para gerir este cargo. Um administrador deve colocar o cargo do **MopaB** acima deste cargo nas definições do servidor.',
      flags: MessageFlags.Ephemeral
    });
  }

  const member = interaction.member;
  const hasRole = member.roles.cache.has(roleId);

  if (hasRole) {
    await member.roles.remove(roleId);
    return interaction.reply({
      content: `➖ Cargo **${role.name}** removido.`,
      flags: MessageFlags.Ephemeral
    });
  } else {
    await member.roles.add(roleId);
    return interaction.reply({
      content: `✅ Cargo **${role.name}** adicionado!`,
      flags: MessageFlags.Ephemeral
    });
  }
}