import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { findCommonGamesForUsers } from '../services/steamLibrary.js';
import { createCommonGamesSession, buildCommonGamesPayload } from '../interactions/commonGames.js';

export const data = new SlashCommandBuilder()
  .setName('jogos-em-comum')
  .setDescription('Descobre os jogos Steam e Epic em comum com quem está na call ou amigos escolhidos')
  .addStringOption((opt) =>
    opt
      .setName('plataforma')
      .setDescription('Filtrar por loja (padrão: Steam + Epic)')
      .addChoices(
        { name: 'Todas (Steam + Epic)', value: 'ALL' },
        { name: 'Apenas Steam', value: 'STEAM' },
        { name: 'Apenas Epic Games', value: 'EPIC' }
      )
      .setRequired(false)
  )
  .addUserOption((opt) => opt.setName('membro1').setDescription('Amigo 1 (opcional se estiveres numa call)').setRequired(false))
  .addUserOption((opt) => opt.setName('membro2').setDescription('Amigo 2 (opcional)').setRequired(false))
  .addUserOption((opt) => opt.setName('membro3').setDescription('Amigo 3 (opcional)').setRequired(false))
  .addUserOption((opt) => opt.setName('membro4').setDescription('Amigo 4 (opcional)').setRequired(false));

export async function execute(interaction) {
  const platformFilter = interaction.options.getString('plataforma') || 'ALL';

  const manualUsers = [
    interaction.options.getUser('membro1'),
    interaction.options.getUser('membro2'),
    interaction.options.getUser('membro3'),
    interaction.options.getUser('membro4')
  ].filter((u) => u && !u.bot);

  let participants = [];
  let sourceLabel = '';

  if (manualUsers.length > 0) {
    const map = new Map();
    map.set(interaction.user.id, interaction.user);
    for (const u of manualUsers) {
      map.set(u.id, u);
    }
    participants = [...map.values()];
    sourceLabel = 'Membros selecionados manualmente';
  } else {
    const voiceChannel = interaction.member?.voice?.channel;
    if (!voiceChannel) {
      return interaction.reply({
        content:
          '🔊 Entra num **canal de voz** com amigos (mínimo 2 pessoas) ou escolhe os amigos nas opções `membro1`, `membro2` do comando!',
        flags: MessageFlags.Ephemeral
      });
    }

    participants = [...voiceChannel.members.values()]
      .filter((m) => !m.user.bot)
      .map((m) => m.user);
    sourceLabel = `Canal de voz <#${voiceChannel.id}>`;
  }

  if (participants.length < 2) {
    return interaction.reply({
      content:
        '👥 Precisas de pelo menos **2 pessoas** para comparar bibliotecas. Convida alguém para o canal de voz ou seleciona em `membro1`!',
      flags: MessageFlags.Ephemeral
    });
  }

  await interaction.deferReply();

  const { commonGames, warnings } = await findCommonGamesForUsers(participants, platformFilter);
  const state = createCommonGamesSession(interaction.id, {
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    createdBy: interaction.user.id,
    users: participants,
    sourceLabel,
    platformFilter,
    commonGames,
    warnings
  });

  return interaction.editReply(buildCommonGamesPayload(state));
}