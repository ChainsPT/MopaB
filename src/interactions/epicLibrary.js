import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} from 'discord.js';
import { db } from '../database/db.js';
import { resolveGame } from '../services/gameSearch.js';
import { normalizeGameTitle } from '../services/steamLibrary.js';

export const POPULAR_EPIC_GAMES = [
  { key: 'epic_pop:fortnite', name: 'Fortnite', tag: 'Battle Royale • Grátis' },
  { key: 'epic_pop:rocket_league', name: 'Rocket League', tag: 'Desporto / Carros • Grátis' },
  { key: 'epic_pop:fall_guys', name: 'Fall Guys', tag: 'Party • Grátis' },
  { key: 'epic_pop:gta_v', name: 'Grand Theft Auto V', tag: 'Ação / Online' },
  { key: 'epic_pop:marvel_rivals', name: 'Marvel Rivals', tag: 'Hero Shooter • Grátis' },
  { key: 'epic_pop:among_us', name: 'Among Us', tag: 'Party / Dedução' },
  { key: 'epic_pop:dead_by_daylight', name: 'Dead by Daylight', tag: 'Terror Assimétrico' },
  { key: 'epic_pop:valorant', name: 'VALORANT', tag: 'FPS Tático • Grátis' },
  { key: 'epic_pop:apex_legends', name: 'Apex Legends', tag: 'Battle Royale • Grátis' },
  { key: 'epic_pop:destiny_2', name: 'Destiny 2', tag: 'FPS Co-op • Grátis' },
  { key: 'epic_pop:overcooked_2', name: 'Overcooked! 2', tag: 'Co-op Caótico' },
  { key: 'epic_pop:chivalry_2', name: 'Chivalry 2', tag: 'Combate Medieval' },
  { key: 'epic_pop:borderlands_3', name: 'Borderlands 3', tag: 'Looter Shooter Co-op' },
  { key: 'epic_pop:civ_6', name: "Sid Meier's Civilization VI", tag: 'Estratégia' },
  { key: 'epic_pop:ark', name: 'ARK: Survival Evolved', tag: 'Sobrevivência Co-op' },
  { key: 'epic_pop:dying_light', name: 'Dying Light', tag: 'Sobrevivência / Zombies' },
  { key: 'epic_pop:payday_2', name: 'PAYDAY 2', tag: 'Assaltos Co-op' },
  { key: 'epic_pop:killing_floor_2', name: 'Killing Floor 2', tag: 'Hordas Co-op' },
  { key: 'epic_pop:warframe', name: 'Warframe', tag: 'Ação Co-op • Grátis' },
  { key: 'epic_pop:genshin_impact', name: 'Genshin Impact', tag: 'RPG Co-op • Grátis' }
].map((g) => ({
  ...g,
  norm: normalizeGameTitle(g.name),
  storeUrl: `https://store.epicgames.com/pt-PT/browse?q=${encodeURIComponent(g.name)}`
}));

const POPULAR_BY_NORM = new Map(POPULAR_EPIC_GAMES.map((g) => [g.norm, g]));

export function buildEpicPanelPayload(userId, notice = '') {
  const rows = db
    .prepare('SELECT game_key, game_name FROM user_epic_games WHERE user_id = ? ORDER BY game_name ASC')
    .all(userId);

  const userNormSet = new Set(rows.map((r) => normalizeGameTitle(r.game_name)));
  const customRows = rows.filter((r) => !POPULAR_BY_NORM.has(normalizeGameTitle(r.game_name)));

  let listText =
    '*Ainda não tens jogos da Epic registados.*\nUsa o menu **Seleção Rápida** abaixo ou clica em **➕ Adicionar Outros** para colar a tua lista.';

  if (rows.length > 0) {
    const shown = rows.slice(0, 35).map((r) => `• ${r.game_name}`).join('\n');
    const extra = rows.length > 35 ? `\n*...e mais **${rows.length - 35}** jogos.*` : '';
    listText = `${shown}${extra}`;
  }

  const embed = new EmbedBuilder()
    .setColor(0x2B2D31)
    .setTitle(`⬛ A tua Biblioteca Epic Games (${rows.length})`)
    .setDescription(listText)
    .setFooter({
      text: 'Estes jogos são cruzados automaticamente com a Steam no comando /jogos-em-comum'
    });

  const components = [];

  // Linha 1: Seleção rápida de jogos populares da Epic
  const popularMenu = new StringSelectMenuBuilder()
    .setCustomId('ep_p:popular')
    .setPlaceholder('⚡ Seleção Rápida — marca os jogos que tens na Epic')
    .setMinValues(0)
    .setMaxValues(POPULAR_EPIC_GAMES.length)
    .addOptions(
      POPULAR_EPIC_GAMES.map((g) => ({
        label: g.name,
        description: g.tag,
        value: g.key,
        default: userNormSet.has(g.norm)
      }))
    );
  components.push(new ActionRowBuilder().addComponents(popularMenu));

  // Linha 2 (opcional): Remover jogos adicionados manualmente
  if (customRows.length > 0) {
    const removable = customRows.slice(0, 25);
    const removeMenu = new StringSelectMenuBuilder()
      .setCustomId('ep_p:remove_custom')
      .setPlaceholder('🗑️ Remover jogos extra adicionados manualmente')
      .setMinValues(1)
      .setMaxValues(removable.length)
      .addOptions(
        removable.map((r) => ({
          label: r.game_name.slice(0, 100),
          description: 'Clica para remover da tua lista Epic',
          value: r.game_key.slice(0, 100)
        }))
      );
    components.push(new ActionRowBuilder().addComponents(removeMenu));
  }

  // Linha 3: Botões principais
  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ep_p:add_bulk')
      .setLabel('➕ Adicionar Outros (Lista)')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('ep_p:clear')
      .setLabel('🧹 Limpar Tudo')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(rows.length === 0)
  );
  components.push(actionRow);

  return {
    content: notice || null,
    embeds: [embed],
    components
  };
}

export async function handleEpicPanelSelect(interaction) {
  const [, action] = interaction.customId.split(':');
  const userId = interaction.user.id;

  if (action === 'popular') {
    const selectedKeys = new Set(interaction.values);
    const existingRows = db
      .prepare('SELECT game_key, game_name FROM user_epic_games WHERE user_id = ?')
      .all(userId);

    const existingByNorm = new Map(existingRows.map((r) => [normalizeGameTitle(r.game_name), r]));

    const insertStmt = db.prepare(`
      INSERT OR REPLACE INTO user_epic_games (user_id, game_key, game_name, external_id, store_url, image_url, added_at)
      VALUES (?, ?, ?, NULL, ?, NULL, unixepoch())
    `);
    const deleteStmt = db.prepare('DELETE FROM user_epic_games WHERE user_id = ? AND game_key = ?');

    let addedCount = 0;
    let removedCount = 0;

    db.transaction(() => {
      for (const pop of POPULAR_EPIC_GAMES) {
        const existing = existingByNorm.get(pop.norm);
        if (selectedKeys.has(pop.key)) {
          if (!existing) {
            insertStmt.run(userId, pop.key, pop.name, pop.storeUrl);
            addedCount++;
          }
        } else if (existing) {
          deleteStmt.run(userId, existing.game_key);
          removedCount++;
        }
      }
    })();

    const parts = [];
    if (addedCount > 0) parts.push(`+${addedCount} adicionado(s)`);
    if (removedCount > 0) parts.push(`-${removedCount} removido(s)`);
    const notice = parts.length > 0 ? `✅ Seleção rápida atualizada (${parts.join(', ')}).` : 'ℹ️ Nenhuma alteração feita.';

    return interaction.update(buildEpicPanelPayload(userId, notice));
  }

  if (action === 'remove_custom') {
    const deleteStmt = db.prepare('DELETE FROM user_epic_games WHERE user_id = ? AND game_key = ?');
    db.transaction((keys) => {
      for (const key of keys) {
        deleteStmt.run(userId, key);
      }
    })(interaction.values);

    const count = interaction.values.length;
    const notice = `🗑️ **${count}** ${count === 1 ? 'jogo extra removido' : 'jogos extra removidos'} da tua lista.`;
    return interaction.update(buildEpicPanelPayload(userId, notice));
  }
}

export async function handleEpicPanelButton(interaction) {
  const [, action] = interaction.customId.split(':');
  const userId = interaction.user.id;

  if (action === 'clear') {
    db.prepare('DELETE FROM user_epic_games WHERE user_id = ?').run(userId);
    return interaction.update(buildEpicPanelPayload(userId, '🧹 Todos os jogos da tua lista Epic foram removidos.'));
  }

  if (action === 'add_bulk') {
    const modal = new ModalBuilder()
      .setCustomId('ep_m:bulk')
      .setTitle('Adicionar Jogos da Epic');

    const input = new TextInputBuilder()
      .setCustomId('games_list')
      .setLabel('Jogos da Epic (1 por linha, máx. 10)')
      .setPlaceholder('Ex:\nAlan Wake 2\nFarming Simulator 22\nThe Escapists 2')
      .setStyle(TextInputStyle.Paragraph)
      .setMaxLength(600)
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return interaction.showModal(modal);
  }
}

export async function handleEpicPanelModal(interaction) {
  const [, action] = interaction.customId.split(':');
  if (action !== 'bulk') return;

  const userId = interaction.user.id;
  const raw = interaction.fields.getTextInputValue('games_list') || '';
  const allLines = raw
    .split(/[\r\n;]+/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 2);

  if (allLines.length === 0) {
    return interaction.reply({
      content: '⚠️ Escreve pelo menos o nome de um jogo válido.',
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isFromMessage()) {
    await interaction.deferUpdate();
  } else {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const truncated = allLines.length > 10;
  const lines = allLines.slice(0, 10);

  const existingRows = db
    .prepare('SELECT game_name FROM user_epic_games WHERE user_id = ?')
    .all(userId);
  const existingNorms = new Set(existingRows.map((r) => normalizeGameTitle(r.game_name)));

  const resolvedToInsert = [];
  let alreadyHad = 0;

  // Resolve em lotes de 2 para respeitar o limite da API IGDB sem abrandar
  for (let i = 0; i < lines.length; i += 2) {
    const chunk = lines.slice(i, i + 2);
    const resolvedChunk = await Promise.all(
      chunk.map(async (line) => {
        const popMatch = POPULAR_BY_NORM.get(normalizeGameTitle(line));
        if (popMatch) {
          return {
            key: popMatch.key,
            name: popMatch.name,
            externalId: null,
            storeUrl: popMatch.storeUrl,
            imageUrl: null
          };
        }
        return resolveGame(line);
      })
    );

    for (const game of resolvedChunk) {
      const norm = normalizeGameTitle(game.name);
      if (!norm) continue;
      if (existingNorms.has(norm)) {
        alreadyHad++;
        continue;
      }
      existingNorms.add(norm);
      resolvedToInsert.push(game);
    }
  }

  if (resolvedToInsert.length > 0) {
    const insertStmt = db.prepare(`
      INSERT INTO user_epic_games (user_id, game_key, game_name, external_id, store_url, image_url, added_at)
      VALUES (?, ?, ?, ?, ?, ?, unixepoch())
      ON CONFLICT(user_id, game_key) DO UPDATE SET
        game_name = excluded.game_name,
        store_url = excluded.store_url,
        image_url = excluded.image_url
    `);

    db.transaction((games) => {
      for (const g of games) {
        insertStmt.run(userId, g.key, g.name, g.externalId, g.storeUrl, g.imageUrl);
      }
    })(resolvedToInsert);
  }

  const notes = [];
  if (resolvedToInsert.length > 0) {
    const names = resolvedToInsert.map((g) => `**${g.name}**`).join(', ');
    notes.push(`✅ Adicionados (${resolvedToInsert.length}): ${names}.`);
  }
  if (alreadyHad > 0) {
    notes.push(`ℹ️ ${alreadyHad} jogo(s) já estavam na tua lista.`);
  }
  if (truncated) {
    notes.push('⚠️ Foram processadas apenas as primeiras **10 linhas** desta vez.');
  }

  return interaction.editReply(buildEpicPanelPayload(userId, notes.join('\n')));
}