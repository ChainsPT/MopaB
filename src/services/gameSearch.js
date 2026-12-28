const gameCache = new Map();
let igdbTokenCache = { token: null, expiresAt: 0 };

async function getIgdbToken() {
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  if (igdbTokenCache.token && Date.now() < igdbTokenCache.expiresAt) {
    return igdbTokenCache.token;
  }

  try {
    const res = await fetch(
      `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`,
      { method: 'POST', signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) {
      console.error(`❌ Erro Twitch OAuth (${res.status}). Verifica as chaves no .env.`);
      return null;
    }

    const data = await res.json();
    igdbTokenCache = {
      token: data.access_token,
      expiresAt: Date.now() + (data.expires_in - 60) * 1000
    };
    return igdbTokenCache.token;
  } catch (err) {
    console.error('❌ Falha ao obter token IGDB/Twitch:', err.message);
    return null;
  }
}

export async function verifyIgdbConnection() {
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    console.log('⚠️ Epic/IGDB inativo: adiciona TWITCH_CLIENT_ID e TWITCH_CLIENT_SECRET no .env.');
    return;
  }

  const token = await getIgdbToken();
  if (token) {
    console.log('🟢 Epic/IGDB conectado com sucesso!');
  }
}

function mapIgdbItem(item) {
  const epicSite = item.websites?.find((w) => w.url?.toLowerCase().includes('epicgames.com'));
  const steamSite = item.websites?.find((w) => w.url?.toLowerCase().includes('steampowered.com'));
  const platform = epicSite ? 'EPIC' : steamSite ? 'STEAM' : 'OTHER';
  const storeUrl = epicSite?.url || steamSite?.url || item.url || null;
  const imageUrl = item.cover?.image_id
    ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${item.cover.image_id}.jpg`
    : null;

  const key = `igdb:${item.id}`;
  const game = {
    key,
    name: item.name,
    platform,
    externalId: String(item.id),
    storeUrl,
    imageUrl
  };
  gameCache.set(key, game);
  return game;
}

async function searchSteam(query) {
  try {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=portuguese&cc=PT`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2200) });
    if (!res.ok) return [];
    const data = await res.json();

    return (data.items || []).slice(0, 8).map((item) => {
      const key = `steam:${item.id}`;
      const game = {
        key,
        name: item.name,
        platform: 'STEAM',
        externalId: String(item.id),
        storeUrl: `https://store.steampowered.com/app/${item.id}`,
        imageUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`
      };
      gameCache.set(key, game);
      return game;
    });
  } catch {
    return [];
  }
}

async function searchIgdb(query) {
  try {
    const token = await getIgdbToken();
    if (!token) return [];

    const safeQuery = query.replace(/"/g, '');
    const res = await fetch('https://api.igdb.com/v4/games', {
      method: 'POST',
      headers: {
        'Client-ID': process.env.TWITCH_CLIENT_ID.trim(),
        Authorization: `Bearer ${token}`,
        'Content-Type': 'text/plain'
      },
      body: `search "${safeQuery}"; fields name, url, cover.image_id, websites.url; limit 12;`,
      signal: AbortSignal.timeout(2200)
    });

    if (!res.ok) {
      console.error(`❌ Erro na pesquisa IGDB (${res.status}).`);
      return [];
    }

    const items = await res.json();
    return items.map(mapIgdbItem);
  } catch {
    return [];
  }
}

export async function searchGames(query) {
  const clean = query?.trim();
  if (!clean || clean.length < 2) return [];

  const [steamResults, igdbResults] = await Promise.all([
    searchSteam(clean),
    searchIgdb(clean)
  ]);

  const seen = new Set();
  const epicFirst = igdbResults.filter((g) => g.platform === 'EPIC');
  const igdbRest = igdbResults.filter((g) => g.platform !== 'EPIC');

  // Garante que resultados da Epic aparecem logo ao lado dos da Steam
  const combined = [];
  for (const game of [...epicFirst, ...steamResults, ...igdbRest]) {
    const dedupKey = `${game.name.toLowerCase()}_${game.platform}`;
    if (!seen.has(dedupKey)) {
      seen.add(dedupKey);
      combined.push(game);
    }
  }

  return combined.slice(0, 20);
}

export async function resolveGame(input) {
  if (gameCache.has(input)) {
    return gameCache.get(input);
  }

  if (input.startsWith('steam:')) {
    const appId = input.replace('steam:', '');
    try {
      const res = await fetch(
        `https://store.steampowered.com/api/appdetails?appids=${appId}&l=portuguese&cc=PT`,
        { signal: AbortSignal.timeout(3000) }
      );
      const data = await res.json();
      const info = data?.[appId]?.data;
      if (info) {
        return {
          key: input,
          name: info.name,
          platform: 'STEAM',
          externalId: appId,
          storeUrl: `https://store.steampowered.com/app/${appId}`,
          imageUrl:
            info.header_image ||
            `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`
        };
      }
    } catch {
      // segue para fallback
    }
  }

  if (input.startsWith('igdb:')) {
    const igdbId = Number(input.replace('igdb:', ''));
    const token = await getIgdbToken();
    if (token && Number.isInteger(igdbId) && igdbId > 0) {
      try {
        const res = await fetch('https://api.igdb.com/v4/games', {
          method: 'POST',
          headers: {
            'Client-ID': process.env.TWITCH_CLIENT_ID.trim(),
            Authorization: `Bearer ${token}`,
            'Content-Type': 'text/plain'
          },
          body: `where id = ${igdbId}; fields name, url, cover.image_id, websites.url; limit 1;`,
          signal: AbortSignal.timeout(3000)
        });
        if (res.ok) {
          const items = await res.json();
          if (items?.[0]) return mapIgdbItem(items[0]);
        }
      } catch {
        // segue para fallback
      }
    }
  }

  const results = await searchGames(input);
  if (results.length > 0) {
    return results[0];
  }

  return {
    key: `custom:${input}`,
    name: input.slice(0, 80),
    platform: 'OTHER',
    externalId: null,
    storeUrl: null,
    imageUrl: null
  };
}