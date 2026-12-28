import { db } from '../database/db.js';

const steamGamesCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

export function verifySteamKey() {
  const key = process.env.STEAM_API_KEY?.trim();
  if (!key) {
    console.log('⚠️ Steam Web API inativa: adiciona STEAM_API_KEY no .env para ler bibliotecas Steam.');
  } else {
    console.log('🟢 Steam Web API configurada!');
  }
}

export function normalizeGameTitle(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[:\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function resolveSteamAccount(rawInput) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, error: 'NO_KEY' };
  }

  const clean = rawInput.trim().replace(/\/+$/, '');
  let steamId = null;

  if (/^\d{17}$/.test(clean)) {
    steamId = clean;
  } else {
    const profileMatch = clean.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
    if (profileMatch) {
      steamId = profileMatch[1];
    } else {
      const vanityMatch = clean.match(/steamcommunity\.com\/id\/([^/?#]+)/i);
      const vanityName = vanityMatch ? vanityMatch[1] : clean;

      try {
        const res = await fetch(
          `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/?key=${encodeURIComponent(apiKey)}&vanityurl=${encodeURIComponent(vanityName)}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (!res.ok) return { ok: false, error: 'API_ERROR' };
        const data = await res.json();
        if (data?.response?.success === 1 && data.response.steamid) {
          steamId = data.response.steamid;
        }
      } catch {
        return { ok: false, error: 'API_ERROR' };
      }
    }
  }

  if (!steamId) {
    return { ok: false, error: 'NOT_FOUND' };
  }

  try {
    const sumRes = await fetch(
      `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(apiKey)}&steamids=${steamId}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!sumRes.ok) return { ok: false, error: 'API_ERROR' };
    const sumData = await sumRes.json();
    const player = sumData?.response?.players?.[0];
    if (!player) return { ok: false, error: 'NOT_FOUND' };

    return {
      ok: true,
      steamId: player.steamid,
      personaName: player.personaname,
      profileUrl: player.profileurl
    };
  } catch {
    return { ok: false, error: 'API_ERROR' };
  }
}

export async function getSteamOwnedGames(steamId) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!apiKey) return { status: 'NO_KEY', games: [] };

  const cached = steamGamesCache.get(steamId);
  if (cached && Date.now() < cached.expiresAt) {
    return { status: cached.status, games: cached.games };
  }

  try {
    const url =
      `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/` +
      `?key=${encodeURIComponent(apiKey)}&steamid=${steamId}` +
      `&include_appinfo=1&include_played_free_games=1&format=json`;

    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return { status: 'ERROR', games: [] };

    const data = await res.json();
    const response = data?.response || {};

    if (!Array.isArray(response.games)) {
      if (response.game_count === 0) {
        return { status: 'OK', games: [] };
      }
      return { status: 'PRIVATE', games: [] };
    }

    const games = response.games
      .filter((g) => g.name)
      .map((g) => ({
        name: g.name,
        platform: 'STEAM',
        externalId: String(g.appid),
        storeUrl: `https://store.steampowered.com/app/${g.appid}`,
        imageUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${g.appid}/header.jpg`,
        playtimeMin: g.playtime_forever || 0
      }));

    steamGamesCache.set(steamId, {
      status: 'OK',
      games,
      expiresAt: Date.now() + CACHE_TTL_MS
    });

    return { status: 'OK', games };
  } catch {
    return { status: 'ERROR', games: [] };
  }
}

export async function findCommonGamesForUsers(users, platformFilter = 'ALL') {
  const includeSteam = platformFilter === 'ALL' || platformFilter === 'STEAM';
  const includeEpic = platformFilter === 'ALL' || platformFilter === 'EPIC';

  const warnings = [];
  const userMaps = [];

  for (const user of users) {
    const map = new Map();
    let hasAnySource = false;

    if (includeSteam) {
      const link = db.prepare('SELECT * FROM user_steam_links WHERE user_id = ?').get(user.id);
      if (link) {
        const result = await getSteamOwnedGames(link.steam_id);
        if (result.status === 'OK') {
          hasAnySource = true;
          for (const g of result.games) {
            const norm = normalizeGameTitle(g.name);
            if (!norm) continue;
            map.set(norm, {
              ...g,
              platforms: new Set(['STEAM'])
            });
          }
        } else if (result.status === 'PRIVATE') {
          warnings.push(`🔒 <@${user.id}> tem a biblioteca Steam privada (*Steam → Editar Perfil → Privacidade → Detalhes dos jogos: Público*).`);
        } else if (result.status === 'NO_KEY') {
          warnings.push('⚠️ `STEAM_API_KEY` não está configurada no bot.');
        } else {
          warnings.push(`⚠️ Não foi possível ler a biblioteca Steam de <@${user.id}> neste momento.`);
        }
      } else if (platformFilter === 'STEAM') {
        warnings.push(`🔗 <@${user.id}> ainda não vinculou a conta Steam (\`/perfil vincular-steam\`).`);
      }
    }

    if (includeEpic) {
      const epicRows = db
        .prepare('SELECT * FROM user_epic_games WHERE user_id = ?')
        .all(user.id);

      if (epicRows.length > 0) {
        hasAnySource = true;
        for (const row of epicRows) {
          const norm = normalizeGameTitle(row.game_name);
          if (!norm) continue;

          if (map.has(norm)) {
            map.get(norm).platforms.add('EPIC');
          } else {
            map.set(norm, {
              name: row.game_name,
              platform: 'EPIC',
              externalId: row.external_id,
              storeUrl: row.store_url,
              imageUrl: row.image_url,
              playtimeMin: 0,
              platforms: new Set(['EPIC'])
            });
          }
        }
      } else if (platformFilter === 'EPIC') {
        warnings.push(`⬛ <@${user.id}> ainda não adicionou jogos da Epic (\`/perfil adicionar-epic\`).`);
      }
    }

    if (!hasAnySource && platformFilter === 'ALL') {
      const hasLink = db.prepare('SELECT 1 FROM user_steam_links WHERE user_id = ?').get(user.id);
      if (!hasLink) {
        warnings.push(`🔗 <@${user.id}> ainda não configurou Steam nem Epic (\`/perfil vincular-steam\` ou \`/perfil adicionar-epic\`).`);
      }
    }

    userMaps.push({ user, map });
  }

  // Deduplica avisos repetidos (ex: NO_KEY)
  const uniqueWarnings = [...new Set(warnings)];

  if (userMaps.length < 2 || userMaps.some((u) => u.map.size === 0)) {
    return { commonGames: [], warnings: uniqueWarnings };
  }

  // Interseção das bibliotecas de todos os participantes
  const [first, ...others] = userMaps;
  const commonGames = [];

  for (const [normKey, firstGame] of first.map.entries()) {
    if (!others.every((o) => o.map.has(normKey))) continue;

    let totalPlaytimeMin = firstGame.playtimeMin || 0;
    const allPlatforms = new Set(firstGame.platforms);
    let bestImage = firstGame.imageUrl;
    let bestUrl = firstGame.storeUrl;
    let bestExternalId = firstGame.externalId;
    let displayName = firstGame.name;

    for (const o of others) {
      const g = o.map.get(normKey);
      totalPlaytimeMin += g.playtimeMin || 0;
      g.platforms.forEach((p) => allPlatforms.add(p));
      if (!bestImage && g.imageUrl) bestImage = g.imageUrl;
      if (!bestUrl && g.storeUrl) bestUrl = g.storeUrl;
      if (!bestExternalId && g.externalId) bestExternalId = g.externalId;
    }

    const platformTag =
      allPlatforms.has('STEAM') && allPlatforms.has('EPIC')
        ? 'CROSS'
        : allPlatforms.has('EPIC')
          ? 'EPIC'
          : 'STEAM';

    commonGames.push({
      key: normKey.slice(0, 90),
      name: displayName,
      platform: platformTag,
      pollPlatform: platformTag === 'EPIC' ? 'EPIC' : 'STEAM',
      externalId: bestExternalId,
      storeUrl: bestUrl,
      imageUrl: bestImage,
      totalPlaytimeMin
    });
  }

  // Ordena pelos jogos mais jogados pelo grupo primeiro e depois por ordem alfabética
  commonGames.sort((a, b) => {
    if (b.totalPlaytimeMin !== a.totalPlaytimeMin) {
      return b.totalPlaytimeMin - a.totalPlaytimeMin;
    }
    return a.name.localeCompare(b.name, 'pt');
  });

  return { commonGames, warnings: uniqueWarnings };
}