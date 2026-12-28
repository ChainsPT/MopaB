import { db } from '../database/db.js';
import { getPollData, buildPollPayload, buildWinnerEmbed } from './pollRenderer.js';

const pendingRenders = new Map();
const closeTimers = new Map();

export function queuePollRender(client, pollId) {
  if (pendingRenders.has(pollId)) return;

  const timer = setTimeout(async () => {
    pendingRenders.delete(pollId);
    const data = getPollData(pollId);
    if (!data || !data.poll.message_id) return;

    try {
      const channel = await client.channels.fetch(data.poll.channel_id);
      if (!channel?.isTextBased()) return;

      const message = await channel.messages.fetch(data.poll.message_id);
      await message.edit(buildPollPayload(data));
    } catch (err) {
      console.error(`Erro ao atualizar visual da poll #${pollId}:`, err.message);
    }
  }, 2000);

  pendingRenders.set(pollId, timer);
}

export async function closePoll(client, pollId) {
  if (closeTimers.has(pollId)) {
    clearTimeout(closeTimers.get(pollId));
    closeTimers.delete(pollId);
  }
  if (pendingRenders.has(pollId)) {
    clearTimeout(pendingRenders.get(pollId));
    pendingRenders.delete(pollId);
  }

  const result = db.prepare("UPDATE polls SET status = 'CLOSED' WHERE id = ? AND status = 'ACTIVE'").run(pollId);
  if (result.changes === 0) return false;

  const data = getPollData(pollId);
  if (!data || !data.poll.message_id) return true;

  try {
    const channel = await client.channels.fetch(data.poll.channel_id);
    if (!channel?.isTextBased()) return true;

    const message = await channel.messages.fetch(data.poll.message_id);
    await message.edit(buildPollPayload(data));
    await message.reply({ embeds: [buildWinnerEmbed(data)] });
  } catch (err) {
    console.error(`Erro ao encerrar poll #${pollId}:`, err.message);
  }

  return true;
}

export function schedulePollClose(client, poll) {
  if (closeTimers.has(poll.id)) {
    clearTimeout(closeTimers.get(poll.id));
  }

  const delayMs = poll.ends_at * 1000 - Date.now();
  if (delayMs <= 0) {
    closePoll(client, poll.id);
    return;
  }

  const timer = setTimeout(() => closePoll(client, poll.id), delayMs);
  closeTimers.set(poll.id, timer);
}

export function restoreActivePolls(client) {
  const activePolls = db.prepare("SELECT * FROM polls WHERE status = 'ACTIVE'").all();
  for (const poll of activePolls) {
    schedulePollClose(client, poll);
  }
  if (activePolls.length > 0) {
    console.log(`🔄 ${activePolls.length} poll(s) ativa(s) restaurada(s) da base de dados.`);
  }
}