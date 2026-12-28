import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { db } from '../database/db.js';

const PLATFORM_LABELS = {
  STEAM: '🟦 Steam',
  EPIC: '⬛ Epic Games',
  OTHER: '🎮 Outro'
};

const PLATFORM_EMOJI = {
  STEAM: '🟦',
  EPIC: '⬛',
  OTHER: '🎮'
};

function criarBarra(votos, baseTotal, tamanho = 12) {
  const ratio = baseTotal === 0 ? 0 : Math.min(1, votos / baseTotal);
  const cheios = Math.round(ratio * tamanho);
  const barra = '█'.repeat(cheios) + '░'.repeat(tamanho - cheios);
  const pct = Math.round(ratio * 100);
  const labelVoto = votos === 1 ? 'voto' : 'votos';
  return `\`${barra}\` **${pct}%** (${votos} ${labelVoto})`;
}

function getRankPrefix(rank, hasVotes, index) {
  if (!hasVotes) return `#${index + 1}`;
  if (rank === 1) return '🥇 1.º';
  if (rank === 2) return '🥈 2.º';
  if (rank === 3) return '🥉 3.º';
  return `#${rank}`;
}

export function getPollData(pollId) {
  const poll = db.prepare('SELECT * FROM polls WHERE id = ?').get(pollId);
  if (!poll) return null;

  // Ordenados do mais votado para o menos votado
  const options = db.prepare(`
    SELECT o.*, COUNT(v.user_id) AS votes
    FROM poll_options o
    LEFT JOIN poll_votes v ON v.option_id = o.id
    WHERE o.poll_id = ?
    GROUP BY o.id
    ORDER BY votes DESC, o.slot_index ASC
  `).all(pollId);

  // Ordem fixa dos botões para evitar cliques errados enquanto o ranking muda
  const optionsBySlot = [...options].sort((a, b) => a.slot_index - b.slot_index);

  const totalVotes = options.reduce((acc, opt) => acc + opt.votes, 0);
  const votersRow = db
    .prepare('SELECT COUNT(DISTINCT user_id) AS count FROM poll_votes WHERE poll_id = ?')
    .get(pollId);
  const totalVoters = votersRow?.count || 0;

  return { poll, options, optionsBySlot, totalVotes, totalVoters };
}

export function buildPollPayload(pollData) {
  const { poll, options, optionsBySlot, totalVotes, totalVoters } = pollData;
  const isActive = poll.status === 'ACTIVE';
  const hasVotes = totalVotes > 0;

  let ruleText = 'Podes votar em **vários jogos** (clica novamente para remover o voto).';
  if (poll.max_votes === 1) {
    ruleText = 'Podes votar em **1 jogo** (clica novamente para remover o voto).';
  } else if (poll.max_votes > 1) {
    ruleText = `Podes votar em até **${poll.max_votes} jogos** (clica novamente para remover o voto).`;
  }

  const headerEmbed = new EmbedBuilder()
    .setColor(isActive ? 0x9146FF : 0x2ECC71)
    .setTitle(`🎮 ${poll.title}`)
    .setDescription(
      isActive
        ? `${ruleText}\n⏱️ **Termina:** <t:${poll.ends_at}:R> (<t:${poll.ends_at}:t>)\n👥 **Participantes:** ${totalVoters} • 🗳️ **Total de votos:** ${totalVotes}`
        : `🏁 **Votação encerrada!**\n👥 **Participantes:** ${totalVoters} • 🗳️ **Total de votos:** ${totalVotes}`
    )
    .setFooter({ text: `Poll #${poll.id} • Percentagem calculada sobre quem votou • Ranking ao vivo` });

  let lastVotes = null;
  let currentRank = 0;

  const gameEmbeds = options.map((opt, idx) => {
    if (opt.votes !== lastVotes) {
      currentRank = idx + 1;
      lastVotes = opt.votes;
    }

    const prefix = getRankPrefix(currentRank, hasVotes, idx);
    const badge = PLATFORM_LABELS[opt.platform] || PLATFORM_LABELS.OTHER;
    const embed = new EmbedBuilder()
      .setColor(hasVotes && currentRank === 1 ? 0xF1C40F : 0x2B2D31)
      .setTitle(`${prefix} — ${opt.game_name}`)
      .setDescription(`${badge}\n${criarBarra(opt.votes, totalVoters)}`);

    if (opt.store_url) embed.setURL(opt.store_url);
    if (opt.image_url) embed.setThumbnail(opt.image_url);

    return embed;
  });

  const voteRow = new ActionRowBuilder().addComponents(
    optionsBySlot.map((opt) =>
      new ButtonBuilder()
        .setCustomId(`poll_vote:${poll.id}:${opt.id}`)
        .setEmoji(PLATFORM_EMOJI[opt.platform] || '🎮')
        .setLabel(opt.game_name.slice(0, 24))
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!isActive)
    )
  );

  const components = [voteRow];

  if (isActive) {
    const adminRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`poll_close:${poll.id}`)
        .setLabel('🔒 Encerrar Poll')
        .setStyle(ButtonStyle.Danger)
    );
    components.push(adminRow);
  }

  return {
    embeds: [headerEmbed, ...gameEmbeds],
    components
  };
}

export function buildWinnerEmbed(pollData) {
  const { poll, options, totalVotes, totalVoters } = pollData;

  if (totalVotes === 0) {
    return new EmbedBuilder()
      .setColor(0x95A5A6)
      .setTitle(`🏁 Poll encerrada: ${poll.title}`)
      .setDescription('A votação terminou sem nenhum voto registado.');
  }

  let lastVotes = null;
  let currentRank = 0;
  const rankingText = options
    .map((opt, idx) => {
      if (opt.votes !== lastVotes) {
        currentRank = idx + 1;
        lastVotes = opt.votes;
      }
      const prefix = getRankPrefix(currentRank, true, idx);
      const pct = Math.round((opt.votes / totalVoters) * 100);
      return `${prefix} **${opt.game_name}** — ${opt.votes} ${opt.votes === 1 ? 'voto' : 'votos'} (${pct}%)`;
    })
    .join('\n');

  const maxVotes = options[0].votes;
  const winners = options.filter((o) => o.votes === maxVotes);

  if (winners.length > 1) {
    const lista = winners.map((w) => `• **${w.game_name}** (${w.votes} votos)`).join('\n');
    const embed = new EmbedBuilder()
      .setColor(0xF1C40F)
      .setTitle(`⚖️ Empate na Poll: ${poll.title}`)
      .setDescription(`Empate no 1.º lugar:\n\n${lista}\n\n👥 **Participantes:** ${totalVoters} • 🗳️ **Total de votos:** ${totalVotes}`)
      .addFields({ name: '📊 Classificação Final', value: rankingText });

    if (winners[0].image_url) embed.setThumbnail(winners[0].image_url);
    return embed;
  }

  const winner = winners[0];
  const pct = Math.round((winner.votes / totalVoters) * 100);
  const badge = PLATFORM_LABELS[winner.platform] || PLATFORM_LABELS.OTHER;

  const embed = new EmbedBuilder()
    .setColor(0x2ECC71)
    .setTitle(`🏆 Jogo Vencedor: ${winner.game_name}`)
    .setDescription(
      `${badge}\n📊 **${winner.votes} ${winner.votes === 1 ? 'voto' : 'votos'}** (${pct}% dos ${totalVoters} participantes)`
    )
    .addFields({ name: '📊 Classificação Final', value: rankingText });

  if (winner.store_url) embed.setURL(winner.store_url);
  if (winner.image_url) embed.setImage(winner.image_url);

  return embed;
}