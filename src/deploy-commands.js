import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REST, Routes } from 'discord.js';

const args = new Set(process.argv.slice(2));
const isGuildOnly = args.has('--guild');
const isClearGuild = args.has('--clear-guild');

const token = process.env.DISCORD_TOKEN?.trim();
const clientId = process.env.DISCORD_CLIENT_ID?.trim();
const guildId = process.env.DISCORD_GUILD_ID?.trim();

if (!token || !clientId) {
  console.error('❌ Falta DISCORD_TOKEN ou DISCORD_CLIENT_ID no ficheiro .env.');
  process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(token);

if (isClearGuild) {
  if (!guildId) {
    console.error('❌ Define DISCORD_GUILD_ID no .env para limpar os comandos desse servidor.');
    process.exit(1);
  }
  console.log(`🧹 A limpar comandos locais antigos do servidor ${guildId}...`);
  await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: [] });
  console.log('✅ Comandos locais removidos (evita duplicados com os comandos globais).');
  process.exit(0);
}

const commands = [];
const commandsPath = path.resolve('src/commands');
const commandFiles = fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'));

for (const file of commandFiles) {
  const fileUrl = pathToFileURL(path.join(commandsPath, file)).href;
  const command = await import(fileUrl);
  if (command.data && command.execute) {
    commands.push(command.data.toJSON());
  }
}

if (isGuildOnly) {
  if (!guildId) {
    console.error('❌ Define DISCORD_GUILD_ID no .env para usar --guild.');
    process.exit(1);
  }
  console.log(`📡 A registar ${commands.length} comando(s) apenas no servidor de testes (${guildId})...`);
  await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
  console.log('✅ Comandos registados no servidor de testes!');
} else {
  console.log(`🌍 A registar ${commands.length} comando(s) globalmente (todos os servidores)...`);
  await rest.put(Routes.applicationCommands(clientId), { body: commands });
  console.log('✅ Comandos globais registados! (Podem demorar alguns minutos a aparecer em todos os servidores.)');
}