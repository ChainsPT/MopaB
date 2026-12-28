import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { db } from '../database/db.js';
import { searchGames, resolveGame } from '../services/gameSearch.js';
import { buildSuggestionCard } from '../interactions/suggestions.js';

export const data = new SlashCommandBuilder()
  .setName('sugerir')
  .setDescription('Sugere um jogo (Steam/Epic) para ser jogado em stream')
  .addStringOption((opt) =>
    opt
      .setName('jogo')
      .setDescription('Nome do jogo (começa a escrever para pesquisar)')
      .setAutocomplete(true)
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName('motivo')
      .setDescription('Porque achas que este jogo era fixe para a stream? (opcional)')
      .setMaxLength(200)
      .setRequired(false)
  );

export async function autocomplete(interaction) {
  const focused = interaction.options.getFocused();
  if (!focused || focused.trim().length < 2) {
    return interaction.respond([]);
  }

  const results = await searchGames(focused);
  const choices = results.slice(0, 20).map((game) => ({
    name: `[${game.platform}] ${game.name}`.slice(0, 100),
    value: game.key.slice(0, 100)
  }));

  await interaction.respond(choices);
}

export async function execute(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const rawGame = interaction.options.getString('jogo', true);
  const note = interaction.options.getString('motivo')?.trim() || null;
  const game = await resolveGame(rawGame);

  // Evita sugestões repetidas já pendentes ou aprovadas
  const duplicate = db
    .prepare(
      "SELECT id, status FROM game_suggestions WHERE guild_id = ? AND LOWER(game_name) = LOWER(?) AND status IN ('PENDING', 'APPROVED')"
    )
    .get(interaction.guildId, game.name);

  if (duplicate) {
    const estado = duplicate.status === 'APPROVED' ? 'já está aprovado na fila' : 'já está a aguardar aprovação';
    return interaction.editReply(`ℹ️ **${game.name}** ${estado} (Sugestão #${duplicate.id}).`);
  }

  const info = db
    .prepare(
      'INSERT INTO game_suggestions (guild_id, user_id, game_name, platform, external_id, store_url, image_url, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      interaction.guildId,
      interaction.user.id,
      game.name,
      game.platform,
      game.externalId,
      game.storeUrl,
      game.imageUrl,
      note
    );

  const suggestion = db.prepare('SELECT * FROM game_suggestions WHERE id = ?').get(Number(info.lastInsertRowid));
  const config = db
    .prepare('SELECT suggestions_channel_id FROM guild_config WHERE guild_id = ?')
    .get(interaction.guildId);

  let targetChannel = interaction.channel;
  let hasConfiguredChannel = false;

  if (config?.suggestions_channel_id) {
    const fetched = await interaction.client.channels.fetch(config.suggestions_channel_id).catch(() => null);
    if (fetched?.isTextBased()) {
      targetChannel = fetched;
      hasConfiguredChannel = true;
    }
  }

  await targetChannel.send(buildSuggestionCard(suggestion, hasConfiguredChannel));

  return interaction.editReply(
    hasConfiguredChannel
      ? `✅ Sugestão **${game.name}** enviada para análise da equipa!`
      : `✅ Sugestão **${game.name}** publicada em <#${targetChannel.id}> para aprovação!`
  );
}