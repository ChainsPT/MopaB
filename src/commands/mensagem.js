import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { db } from '../database/db.js';
import { createBuilderSession, buildBuilderPayload } from '../interactions/customMessages.js';

export const data = new SlashCommandBuilder()
  .setName('mensagem')
  .setDescription('Abre o editor visual com pré-visualização para criar mensagens personalizadas')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
  .addStringOption((opt) =>
    opt
      .setName('template')
      .setDescription('Carregar um template guardado (opcional)')
      .setAutocomplete(true)
      .setRequired(false)
  )
  .addRoleOption((opt) =>
    opt
      .setName('mencionar')
      .setDescription('Cargo a mencionar quando publicares (opcional)')
      .setRequired(false)
  );

export async function autocomplete(interaction) {
  const focused = interaction.options.getFocused().toLowerCase();
  const rows = db
    .prepare('SELECT name FROM message_templates WHERE guild_id = ? ORDER BY updated_at DESC')
    .all(interaction.guildId);

  const filtered = rows
    .filter((r) => r.name.toLowerCase().includes(focused))
    .slice(0, 25)
    .map((r) => ({ name: r.name, value: r.name }));

  await interaction.respond(filtered);
}

export async function execute(interaction) {
  const templateName = interaction.options.getString('template')?.trim();
  const mentionRole = interaction.options.getRole('mencionar');

  let loaded = {};
  if (templateName) {
    const row = db
      .prepare('SELECT payload_json FROM message_templates WHERE guild_id = ? AND name = ?')
      .get(interaction.guildId, templateName);

    if (!row) {
      return interaction.reply({
        content: `❌ Não encontrei nenhum template chamado **${templateName}**.`,
        flags: MessageFlags.Ephemeral
      });
    }
    loaded = JSON.parse(row.payload_json);
  }

  const state = createBuilderSession(interaction.id, {
    mode: 'create',
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    mentionRoleId: mentionRole?.id || null,
    title: loaded.title || '',
    description: loaded.description || '',
    color: loaded.color || '#9146FF',
    image: loaded.image || '',
    footer: loaded.footer || '',
    autoRoleIds: loaded.autoRoleIds || []
  });

  return interaction.reply({
    ...buildBuilderPayload(state, interaction.guild),
    flags: MessageFlags.Ephemeral
  });
}