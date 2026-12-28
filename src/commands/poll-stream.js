import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { db } from '../database/db.js';
import { searchGames, resolveGame } from '../services/gameSearch.js';
import { getPollData, buildPollPayload } from '../services/pollRenderer.js';
import { schedulePollClose } from '../services/pollManager.js';

export const data = new SlashCommandBuilder()
  .setName('poll-stream')
  .setDescription('Cria uma votação de jogos (Steam/Epic) com capas, ranking e múltiplos votos')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
  .addStringOption((opt) =>
    opt.setName('titulo').setDescription('Título da votação (ex: Jogo da Stream de Hoje)').setRequired(true)
  )
  .addIntegerOption((opt) =>
    opt
      .setName('duracao')
      .setDescription('Duração em minutos (ex: 15, 60, 1440)')
      .setMinValue(1)
      .setMaxValue(10080)
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName('jogo1').setDescription('1.º jogo (começa a escrever para pesquisar)').setAutocomplete(true).setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName('jogo2').setDescription('2.º jogo').setAutocomplete(true).setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName('jogo3').setDescription('3.º jogo (opcional)').setAutocomplete(true).setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName('jogo4').setDescription('4.º jogo (opcional)').setAutocomplete(true).setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName('jogo5').setDescription('5.º jogo (opcional)').setAutocomplete(true).setRequired(false)
  )
  .addIntegerOption((opt) =>
    opt
      .setName('max_votos')
      .setDescription('Máximo de jogos por pessoa (vazio = sem limite)')
      .setMinValue(1)
      .setMaxValue(5)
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
  await interaction.deferReply();

  const titulo = interaction.options.getString('titulo', true);
  const duracaoMin = interaction.options.getInteger('duracao', true);
  const maxVotosInput = interaction.options.getInteger('max_votos');
  const rawGames = [
    interaction.options.getString('jogo1', true),
    interaction.options.getString('jogo2', true),
    interaction.options.getString('jogo3'),
    interaction.options.getString('jogo4'),
    interaction.options.getString('jogo5')
  ].filter(Boolean);

  const resolvedGames = await Promise.all(rawGames.map((g) => resolveGame(g)));
  const maxVotes = maxVotosInput ? Math.min(maxVotosInput, resolvedGames.length) : 0;
  const endsAt = Math.floor(Date.now() / 1000) + duracaoMin * 60;

  const createPollTx = db.transaction((games) => {
    const info = db
      .prepare('INSERT INTO polls (guild_id, channel_id, title, created_by, ends_at, max_votes) VALUES (?, ?, ?, ?, ?, ?)')
      .run(interaction.guildId, interaction.channelId, titulo, interaction.user.id, endsAt, maxVotes);

    const pollId = Number(info.lastInsertRowid);
    const insertOpt = db.prepare(
      'INSERT INTO poll_options (poll_id, slot_index, game_name, platform, external_id, store_url, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );

    games.forEach((game, idx) => {
      insertOpt.run(pollId, idx, game.name, game.platform, game.externalId, game.storeUrl, game.imageUrl);
    });

    return pollId;
  });

  const pollId = createPollTx(resolvedGames);
  const pollData = getPollData(pollId);
  const message = await interaction.editReply(buildPollPayload(pollData));

  db.prepare('UPDATE polls SET message_id = ? WHERE id = ?').run(message.id, pollId);
  schedulePollClose(interaction.client, { id: pollId, ends_at: endsAt });
}