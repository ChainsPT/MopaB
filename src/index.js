import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ActivityType,
  Client,
  Collection,
  Events,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits
} from 'discord.js';
import { db } from './database/db.js';
import { startBackupScheduler } from './services/backupService.js';
import { queuePollRender, closePoll, restoreActivePolls } from './services/pollManager.js';
import { verifyIgdbConnection } from './services/gameSearch.js';
import { verifySteamKey } from './services/steamLibrary.js';
import {
  handleCustomMessageModal,
  handleAutoRoleButton,
  handleBuilderButton,
  handleBuilderSelect
} from './interactions/customMessages.js';
import {
  handleSuggestionReview,
  handleSuggestionPanelSelect,
  handleSuggestionPanelButton,
  handleSuggestionPollModal
} from './interactions/suggestions.js';
import {
  handleCommonGamesSelect,
  handleCommonGamesButton,
  handleCommonGamesModal
} from './interactions/commonGames.js';
import {
  handleEpicPanelSelect,
  handleEpicPanelButton,
  handleEpicPanelModal
} from './interactions/epicLibrary.js';
import { handleHelpSelect, handleHelpButton } from './interactions/helpMenu.js';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates
  ]
});

client.commands = new Collection();

const commandsPath = path.resolve('src/commands');
for (const file of fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'))) {
  const fileUrl = pathToFileURL(path.join(commandsPath, file)).href;
  const command = await import(fileUrl);
  if (command.data && command.execute) {
    client.commands.set(command.data.name, command);
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`🤖 Online como ${readyClient.user.tag}`);
  readyClient.user.setActivity('/help para ver comandos', { type: ActivityType.Listening });
  restoreActivePolls(readyClient);
  startBackupScheduler();
  verifySteamKey();
  await verifyIgdbConnection();
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isAutocomplete()) {
      const command = client.commands.get(interaction.commandName);
      if (command?.autocomplete) {
        await command.autocomplete(interaction);
      }
      return;
    }

    if (interaction.isChatInputCommand() || interaction.isMessageContextMenuCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (!command) return;
      await command.execute(interaction);
      return;
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith('msg_bm:')) {
        return handleCustomMessageModal(interaction);
      }
      if (interaction.customId.startsWith('sug_pm:')) {
        return handleSuggestionPollModal(interaction);
      }
      if (interaction.customId.startsWith('cg_m:')) {
        return handleCommonGamesModal(interaction);
      }
      if (interaction.customId.startsWith('ep_m:')) {
        return handleEpicPanelModal(interaction);
      }
      return;
    }

    if (interaction.isAnySelectMenu()) {
      if (interaction.customId === 'help:select') {
        return handleHelpSelect(interaction);
      }
      if (interaction.customId.startsWith('msg_b:')) {
        return handleBuilderSelect(interaction);
      }
      if (interaction.customId.startsWith('sug_p:')) {
        return handleSuggestionPanelSelect(interaction);
      }
      if (interaction.customId.startsWith('cg:')) {
        return handleCommonGamesSelect(interaction);
      }
      if (interaction.customId.startsWith('ep_p:')) {
        return handleEpicPanelSelect(interaction);
      }
      return;
    }

    if (interaction.isButton()) {
      if (interaction.customId.startsWith('help:')) {
        return handleHelpButton(interaction);
      }

      if (interaction.customId.startsWith('msg_b:')) {
        return handleBuilderButton(interaction);
      }

      if (interaction.customId.startsWith('sug_rev:')) {
        return handleSuggestionReview(interaction);
      }

      if (interaction.customId.startsWith('sug_p:')) {
        return handleSuggestionPanelButton(interaction);
      }

      if (interaction.customId.startsWith('cg:')) {
        return handleCommonGamesButton(interaction);
      }

      if (interaction.customId.startsWith('ep_p:')) {
        return handleEpicPanelButton(interaction);
      }

      if (interaction.customId.startsWith('autorole:')) {
        return handleAutoRoleButton(interaction);
      }

      if (interaction.customId.startsWith('poll_vote:')) {
        const [, pollIdStr, optionIdStr] = interaction.customId.split(':');
        const pollId = Number(pollIdStr);
        const optionId = Number(optionIdStr);

        const poll = db.prepare('SELECT status, max_votes FROM polls WHERE id = ?').get(pollId);
        if (!poll || poll.status !== 'ACTIVE') {
          return interaction.reply({
            content: '⏱️ Esta votação já foi encerrada.',
            flags: MessageFlags.Ephemeral
          });
        }

        const option = db
          .prepare('SELECT game_name FROM poll_options WHERE id = ? AND poll_id = ?')
          .get(optionId, pollId);
        if (!option) return;

        const existingThis = db
          .prepare('SELECT 1 FROM poll_votes WHERE poll_id = ? AND user_id = ? AND option_id = ?')
          .get(pollId, interaction.user.id, optionId);

        if (existingThis) {
          db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ? AND option_id = ?').run(
            pollId,
            interaction.user.id,
            optionId
          );
          queuePollRender(client, pollId);

          const remaining = db
            .prepare(`
              SELECT o.game_name FROM poll_votes v
              JOIN poll_options o ON o.id = v.option_id
              WHERE v.poll_id = ? AND v.user_id = ?
              ORDER BY v.voted_at ASC
            `)
            .all(pollId, interaction.user.id);

          const limitInfo = poll.max_votes > 0 ? ` (${remaining.length}/${poll.max_votes})` : '';
          const lista =
            remaining.length > 0
              ? `\nOs teus votos atuais${limitInfo}: ${remaining.map((r) => `**${r.game_name}**`).join(', ')}.`
              : '\nJá não tens nenhum voto ativo nesta poll.';

          return interaction.reply({
            content: `🗑️ Voto removido de **${option.game_name}**.${lista}`,
            flags: MessageFlags.Ephemeral
          });
        }

        const userVotes = db
          .prepare(`
            SELECT o.game_name FROM poll_votes v
            JOIN poll_options o ON o.id = v.option_id
            WHERE v.poll_id = ? AND v.user_id = ?
            ORDER BY v.voted_at ASC
          `)
          .all(pollId, interaction.user.id);

        if (poll.max_votes > 0 && userVotes.length >= poll.max_votes) {
          const lista = userVotes.map((v) => `**${v.game_name}**`).join(', ');
          const labelVoto = poll.max_votes === 1 ? 'voto' : 'votos';
          return interaction.reply({
            content: `⚠️ Já atingiste o limite de **${poll.max_votes} ${labelVoto}** nesta poll.\nClica num jogo em que já votaste (${lista}) para o remover primeiro.`,
            flags: MessageFlags.Ephemeral
          });
        }

        db.prepare('INSERT INTO poll_votes (poll_id, user_id, option_id) VALUES (?, ?, ?)').run(
          pollId,
          interaction.user.id,
          optionId
        );
        queuePollRender(client, pollId);

        const updatedNames = [...userVotes.map((v) => v.game_name), option.game_name];
        const limitInfo = poll.max_votes > 0 ? ` (${updatedNames.length}/${poll.max_votes})` : '';

        return interaction.reply({
          content: `✅ Voto registado em **${option.game_name}**!\nOs teus votos atuais${limitInfo}: ${updatedNames.map((n) => `**${n}**`).join(', ')}.`,
          flags: MessageFlags.Ephemeral
        });
      }

      if (interaction.customId.startsWith('poll_close:')) {
        const pollId = Number(interaction.customId.split(':')[1]);
        const poll = db.prepare('SELECT created_by, status FROM polls WHERE id = ?').get(pollId);

        if (!poll || poll.status !== 'ACTIVE') {
          return interaction.reply({
            content: 'Esta votação já está encerrada.',
            flags: MessageFlags.Ephemeral
          });
        }

        const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
        if (interaction.user.id !== poll.created_by && !isAdmin) {
          return interaction.reply({
            content: '❌ Apenas quem criou a poll ou um administrador pode encerrá-la.',
            flags: MessageFlags.Ephemeral
          });
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await closePoll(client, pollId);
        return interaction.editReply('🔒 Votação encerrada e vencedor anunciado!');
      }
    }
  } catch (err) {
    console.error('Erro na interação:', err);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: '⚠️ Ocorreu um erro ao processar este pedido.',
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
    }
  }
});

client.login(process.env.DISCORD_TOKEN);