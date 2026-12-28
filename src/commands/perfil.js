import { SlashCommandBuilder, EmbedBuilder, MessageFlags } from 'discord.js';
import { db } from '../database/db.js';
import { resolveSteamAccount, getSteamOwnedGames } from '../services/steamLibrary.js';
import { buildEpicPanelPayload } from '../interactions/epicLibrary.js';

export const data = new SlashCommandBuilder()
  .setName('perfil')
  .setDescription('Configura a tua conta Steam e a tua biblioteca Epic para jogar em grupo')
  .addSubcommand((sub) =>
    sub
      .setName('vincular-steam')
      .setDescription('Liga a tua conta Steam (URL do perfil, nome personalizado ou SteamID64)')
      .addStringOption((opt) =>
        opt
          .setName('conta')
          .setDescription('Ex: https://steamcommunity.com/id/teunome ou 7656119...')
          .setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('epic')
      .setDescription('Abre o painel visual para escolher os teus jogos da Epic Games')
  )
  .addSubcommand((sub) =>
    sub
      .setName('ver')
      .setDescription('Mostra a conta Steam vinculada e a lista de jogos Epic')
      .addUserOption((opt) =>
        opt.setName('utilizador').setDescription('Ver o perfil de outra pessoa (opcional)').setRequired(false)
      )
  );

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'vincular-steam') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const conta = interaction.options.getString('conta', true);
    const result = await resolveSteamAccount(conta);

    if (!result.ok) {
      if (result.error === 'NO_KEY') {
        return interaction.editReply('⚠️ O dono do bot ainda não configurou a `STEAM_API_KEY` no `.env`.');
      }
      return interaction.editReply(
        '❌ Não encontrei essa conta Steam. Cola o **link completo do teu perfil Steam** (ex: `https://steamcommunity.com/id/teunome` ou `/profiles/7656119...`).'
      );
    }

    db.prepare(`
      INSERT INTO user_steam_links (user_id, steam_id, persona_name, profile_url, linked_at)
      VALUES (?, ?, ?, ?, unixepoch())
      ON CONFLICT(user_id) DO UPDATE SET
        steam_id = excluded.steam_id,
        persona_name = excluded.persona_name,
        profile_url = excluded.profile_url,
        linked_at = unixepoch()
    `).run(interaction.user.id, result.steamId, result.personaName, result.profileUrl);

    const check = await getSteamOwnedGames(result.steamId);
    let privacyNote = `📚 **${check.games.length}** jogos detetados na tua biblioteca pública!`;
    if (check.status === 'PRIVATE') {
      privacyNote =
        '🔒 **Atenção:** A tua lista de jogos está **privada** na Steam. Para o `/jogos-em-comum` funcionar, vai a *Steam → Editar Perfil → Definições de Privacidade* e muda **Detalhes dos jogos** para **Público**.';
    }

    return interaction.editReply(
      `✅ Conta Steam vinculada: **[${result.personaName}](${result.profileUrl})** (\`${result.steamId}\`)\n${privacyNote}`
    );
  }

  if (sub === 'epic') {
    return interaction.reply({
      ...buildEpicPanelPayload(interaction.user.id),
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === 'ver') {
    const target = interaction.options.getUser('utilizador') || interaction.user;
    const steam = db.prepare('SELECT * FROM user_steam_links WHERE user_id = ?').get(target.id);
    const epicGames = db
      .prepare('SELECT game_name FROM user_epic_games WHERE user_id = ? ORDER BY game_name ASC')
      .all(target.id);

    const steamText = steam
      ? `🟦 [${steam.persona_name}](${steam.profile_url}) (\`${steam.steam_id}\`)`
      : '*Não vinculada — usa `/perfil vincular-steam`*';

    const epicText =
      epicGames.length > 0
        ? epicGames.slice(0, 30).map((g) => `• ${g.game_name}`).join('\n') +
          (epicGames.length > 30 ? `\n*...e mais ${epicGames.length - 30}*` : '')
        : '*Nenhum jogo adicionado — usa `/perfil epic`*';

    const embed = new EmbedBuilder()
      .setColor(0x9146FF)
      .setAuthor({ name: `Perfil Gaming de ${target.username}`, iconURL: target.displayAvatarURL() })
      .addFields(
        { name: 'Conta Steam', value: steamText },
        { name: `Biblioteca Epic Games (${epicGames.length})`, value: epicText }
      );

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }
}