import type { IBadge, IChat } from '@/common/interfaces/index.interface';
import { preloadImage, resolveToastyAvatar } from '@/common/helpers/common.helper';
import { DEFAULT_CHAT_COLOR, getChatBadges, getUserByLogin } from '@/common/helpers/twitch-message.helper';
import { twitchRequest } from '@/services/twitch-auth.service';

type Source = 'global' | 'channel';

export interface BadgeOption extends IBadge {
  key: string;
  source: Source;
  setId: string;
}

interface EmoteAsset {
  id: string;
  name: string;
  url: string;
  animated: boolean;
}

// Reuse in-flight and successful checks while the editor holds this catalog.
// Retry failed loads on the next edit, and allow old catalogs to be collected.
const imageChecks = new WeakMap<BadgeOption | EmoteAsset, Promise<boolean>>();

function checkImage(asset: BadgeOption | EmoteAsset) {
  const cached = imageChecks.get(asset);
  if (cached) {
    return cached;
  }
  const url = 'imageUrl' in asset
    ? asset.imageUrl
    : asset.url;
  const pending = preloadImage(url).then(() => true, () => {
    imageChecks.delete(asset);
    return false;
  });
  imageChecks.set(asset, pending);
  return pending;
}

export interface ChatCatalog {
  badges: Map<string, BadgeOption>;
  emotes: Map<string, EmoteAsset>;
  warnings: string[];
}

export interface ChatUser {
  userId: string;
  userName: string;
  displayName: string;
  color: string;
  avatarUrl: string | null;
}

export interface PreparedChat {
  message: IChat & ChatUser;
  emoteAssets: EmoteAsset[];
  warnings: string[];
}

// An empty result means no matching user. Request failures propagate so the
// editor can distinguish an unavailable lookup from a misspelled login.
export async function resolveChatUser(username: string): Promise<ChatUser | undefined> {
  const user = await getUserByLogin(username.trim().replace(/^@/u, ''));
  if (!user?.id) {
    return undefined;
  }
  const [colors, avatarUrl] = await Promise.all([
    twitchRequest<{ data: { color: string }[] }>(`https://api.twitch.tv/helix/chat/color?user_id=${encodeURIComponent(user.id)}`, { method: 'GET' })
      .catch(() => undefined),
    resolveToastyAvatar(import.meta.env.VITE_DIE_TOASTEREI_BASE_URL, user.id),
  ]);
  const color = colors?.data?.[0]?.color;
  return {
    userId: user.id,
    userName: user.login,
    displayName: user.display_name || user.login,
    color: color && /^#[\da-f]{6}$/iu.test(color)
      ? color
      : DEFAULT_CHAT_COLOR,
    avatarUrl,
  };
}

interface EmoteResponse {
  template: string;
  data: { id: string; name: string; format: string[]; scale: string[]; theme_mode: string[] }[];
}

async function getEmotes(broadcasterId?: string) {
  const endpoint = broadcasterId
    ? `emotes?broadcaster_id=${encodeURIComponent(broadcasterId)}`
    : 'emotes/global';
  const { data, template } = await twitchRequest<EmoteResponse>(`https://api.twitch.tv/helix/chat/${endpoint}`, { method: 'GET' }, 60);
  const assets: EmoteAsset[] = [];
  for (const { id, name, format, scale, theme_mode: themes } of data) {
    const largest = ['3.0', '2.0', '1.0'].find(size => scale.includes(size));
    const animated = format.includes('animated');
    if (!largest || !themes.length || (!animated && !format.includes('static'))) {
      continue;
    }
    // Helix's images property always points at static emotes.
    const url = template.replace('{{id}}', id)
      .replace('{{format}}', animated ? 'animated' : 'static')
      .replace('{{theme_mode}}', themes.includes('dark')
        ? 'dark'
        : themes[0])
      .replace('{{scale}}', largest);
    assets.push({ id, name, url, animated });
  }
  return assets;
}

export async function loadChatCatalog(): Promise<ChatCatalog> {
  const channelId = import.meta.env.VITE_TWITCH_BROADCASTER_ID;
  const catalog: ChatCatalog = {
    badges: new Map(),
    emotes: new Map(),
    warnings: [],
  };
  const sources: Source[] = ['global'];
  if (channelId) {
    sources.push('channel');
  } else {
    catalog.warnings.push('Missing broadcaster ID. Only global badges and emotes are available.');
  }

  const results = await Promise.all(sources.map(async (source) => {
    const id = source === 'channel'
      ? channelId
      : undefined;
    const [badges, emotes] = await Promise.allSettled([
      getChatBadges(id, 'largest'),
      getEmotes(id),
    ]);
    return { source, badges, emotes };
  }));
  // Process in source order regardless of request completion order. Keep
  // overlapping badge versions separate and prefer channel emote codes.
  for (const { source, badges, emotes } of results) {
    if (badges.status === 'fulfilled') {
      for (const [setId, versions] of Object.entries(badges.value)) {
        for (const badge of versions) {
          const key = `${source}:${setId}:${badge.id}`;
          catalog.badges.set(key, {
            ...badge,
            source,
            setId,
            key,
          });
        }
      }
    } else {
      catalog.warnings.push(`Could not load ${source} badges.`);
    }
    if (emotes.status === 'fulfilled') {
      for (const emote of emotes.value) {
        catalog.emotes.set(emote.name, emote);
      }
    } else {
      catalog.warnings.push(`Could not load ${source} emotes.`);
    }
  }
  return catalog;
}

export function searchBadges(catalog: ChatCatalog, query: string) {
  const words = query.toLowerCase().trim().split(/\s+/u);
  return Array.from(catalog.badges.values()).filter((badge) => {
    const label = `${badge.key} ${badge.title} ${badge.description}`.toLowerCase();
    return words.every(word => label.includes(word));
  });
}

// tmi-utils consumes inclusive Unicode code point offsets. Preserve whitespace
// and match exact, case-sensitive Twitch tokens, including non-word codes.
function findEmotes(text: string, catalog: ChatCatalog) {
  const matches = new Map<EmoteAsset, string[]>();
  let start = 0;
  for (const token of text.split(/(\s+)/u)) {
    const end = start + Array.from(token).length;
    const emote = catalog.emotes.get(token);
    if (emote) {
      const ranges = matches.get(emote) ?? [];
      ranges.push(`${start}-${end - 1}`);
      matches.set(emote, ranges);
    }
    start = end;
  }
  return matches;
}

export async function prepareChatMessage(user: ChatUser, catalog: ChatCatalog, text: string, badgeKeys: string[] = []): Promise<PreparedChat> {
  const warnings = [...catalog.warnings];
  if (!user.avatarUrl) {
    warnings.push('No toasty avatar or default avatar available.');
  }
  const selected = Array.from(new Set(badgeKeys));
  const matches = findEmotes(text, catalog);

  // Check only assets used by this message. Promise.all keeps selection order
  // even when images finish loading out of order.
  const [badges, usedEmotes] = await Promise.all([
    Promise.all(selected.map(async (key) => {
      const badge = catalog.badges.get(key);
      return badge && await checkImage(badge)
        ? badge
        : undefined;
    })),
    Promise.all(Array.from(matches, async ([asset, ranges]) => ({
      asset,
      ranges,
      loaded: await checkImage(asset),
    }))),
  ]);

  const availableBadges: IChat['availableBadges'] = {};
  const userBadges: NonNullable<IChat['userBadges']> = {};
  for (const [index, badge] of badges.entries()) {
    if (!badge) {
      warnings.push(`Unavailable badge: ${selected[index]}.`);
      continue;
    }
    availableBadges[badge.key] = [badge];
    userBadges[badge.key] = badge.id;
  }
  const emotes: NonNullable<IChat['emotes']> = {};
  const emoteAssets: EmoteAsset[] = [];
  for (const { asset, ranges, loaded } of usedEmotes) {
    if (!loaded) {
      warnings.push(`Could not load ${asset.name}. Keeping its text.`);
      continue;
    }
    emotes[asset.id] = ranges;
    emoteAssets.push(asset);
  }
  const message: PreparedChat['message'] = {
    ...user,
    channel: import.meta.env.VITE_TWITCH_BROADCASTER_NAME,
    msgType: 'chat',
    text,
    availableBadges,
    userBadges,
    emotes,
    show: true,
    userImage: '',
    viewerCount: 0,
  };
  return { message, emoteAssets, warnings };
}
