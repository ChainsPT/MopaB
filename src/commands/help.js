import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { buildHelpPayload } from '../interactions/helpMenu.js';

export const data = new SlashCommandBuilder()
  .setName('help')
  .setDescription('Abre o guia interativo com tudo o que o MopaB faz e como usar cada comando')
  .addStringOption((opt) =>
    opt
      .setName('seccao')
      .setDescription('Ir diretamente para um tema específico (opcional)')
      .addChoices(
        { name: '🏠 Visão Geral', value: 'home' },
        { name: '🗳️ Votações de Jogos', value: 'polls' },
        { name: '💡 Fila de Sugestões', value: 'suggestions' },
        { name: '🤝 Jogos em Comum & Perfil', value: 'common' },
        { name: '🎨 Mensagens & Auto-Cargos', value: 'messages' },
        { name: '🛠️ Guia de Configuração (Staff)', value: 'staff' }
      )
      .setRequired(false)
  );

export async function execute(interaction) {
  const pageKey = interaction.options.getString('seccao') || 'home';
  return interaction.reply({
    ...buildHelpPayload(pageKey, interaction.client),
    flags: MessageFlags.Ephemeral
  });
}