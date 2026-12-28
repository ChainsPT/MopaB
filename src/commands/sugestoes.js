import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import {
  createSuggestionPanelSession,
  buildSuggestionPanelPayload
} from '../interactions/suggestions.js';

export const data = new SlashCommandBuilder()
  .setName('sugestoes')
  .setDescription('Abre o painel visual para gerir sugestões de jogos e lançar Polls')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages);

export async function execute(interaction) {
  const state = createSuggestionPanelSession(interaction.id, interaction.guildId, interaction.channelId);
  return interaction.reply({
    ...buildSuggestionPanelPayload(state, interaction.guild),
    flags: MessageFlags.Ephemeral
  });
}