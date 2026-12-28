import {
  ContextMenuCommandBuilder,
  ApplicationCommandType,
  PermissionFlagsBits,
  MessageFlags
} from 'discord.js';
import { createBuilderSession, buildBuilderPayload } from '../interactions/customMessages.js';

export const data = new ContextMenuCommandBuilder()
  .setName('Editar com MopaB')
  .setType(ApplicationCommandType.Message)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages);

export async function execute(interaction) {
  const target = interaction.targetMessage;

  if (target.author.id !== interaction.client.user.id) {
    return interaction.reply({
      content: '❌ Só podes editar mensagens que tenham sido enviadas pelo **MopaB**.',
      flags: MessageFlags.Ephemeral
    });
  }

  const embed = target.embeds[0];
  const autoRoleIds = [];

  for (const row of target.components) {
    for (const comp of row.components) {
      if (comp.customId?.startsWith('autorole:')) {
        autoRoleIds.push(comp.customId.replace('autorole:', ''));
      }
    }
  }

  const state = createBuilderSession(interaction.id, {
    mode: 'edit',
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    messageId: target.id,
    title: embed?.title || '',
    description: embed?.description || '',
    color: embed?.hexColor || '#9146FF',
    image: embed?.image?.url || '',
    footer: embed?.footer?.text || '',
    autoRoleIds
  });

  return interaction.reply({
    ...buildBuilderPayload(state, interaction.guild),
    flags: MessageFlags.Ephemeral
  });
}