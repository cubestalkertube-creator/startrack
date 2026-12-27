import './servers.css';
import { ic as iconSvg } from './icons';
import { avColor, ST_NAME } from './avatars';

/* ==========================================================================
   Types & Permissions
   ========================================================================== */

export const DEFAULT_PERMS = {
  ADMIN:           1 << 0,
  MANAGE_SERVER:   1 << 1,
  MANAGE_CHANNELS: 1 << 2,
  MANAGE_ROLES:    1 << 3,
  MANAGE_MESSAGES: 1 << 4,
  KICK_MEMBERS:    1 << 5,
  BAN_MEMBERS:     1 << 6,
  CREATE_INVITE:   1 << 7,
  PIN_MESSAGES:    1 << 8,
  SEND_MESSAGES:   1 << 9,
  MANAGE_THREADS:  1 << 10,
  MUTE_MEMBERS:    1 << 11,
} as const;

export type PermKey = keyof typeof DEFAULT_PERMS;

export interface ServerUser {
  id: number;
  username: string;
  display?: string;
  avatar?: string;
  status?: string;
  online?: boolean;
  custom?: string;
  game?: { name: string } | null;
}

export interface ServerRole {
  id: string;
  serverId?: string;
  name: string;
  color?: string | null;
  permissions: number;
  hoist?: boolean;
  position: number;
  isDefault?: boolean;
}

export interface ServerCategory {
  id: string;
  serverId?: string;
  name: string;
  position: number;
}

export interface ServerChannel {
  id: string;
  serverId?: string;
  categoryId?: string | null;
  name: string;
  type: 'text' | 'voice';
  topic?: string | null;
  position: number;
  slowmode?: number;
}

export interface VoiceState {
  channelId: string;
  userId: number;
  muted?: boolean;
  deafened?: boolean;
  speaking?: boolean;
  screen?: boolean;
  user?: ServerUser;
}

export interface ServerMember extends ServerUser {
  userId?: number;
  roleIds?: string[];
  joinedAt?: number;
}

export interface ServerBan {
  userId: number;
  username?: string;
  display?: string;
  avatar?: string;
  reason?: string;
  bannedBy?: number;
  createdAt?: number;
}

export interface AuditLogEntry {
  id: string | number;
  action: string;
  actor?: number;
  actorId?: number;
  actorName?: string;
  target?: string | number | null;
  targetId?: string | number;
  targetName?: string;
  details?: string | Record<string, unknown> | null;
  created?: number;
  createdAt?: number;
}

export interface ServerInvite {
  code: string;
  serverId?: string;
  groupId?: number;
  inviterId?: number;
  inviterName?: string;
  maxUses?: number | null;
  uses?: number;
  expiresAt?: number | null;
  createdAt?: number;
}

export interface Server {
  id: string;
  name: string;
  ownerId: number;
  icon?: string | null;
  banner?: string | null;
  description?: string | null;
  categories: ServerCategory[];
  channels: ServerChannel[];
  roles: ServerRole[];
  members?: ServerMember[];
  memberCount?: number;
  voiceStates?: VoiceState[];
}

export type SettingsTab = 'overview' | 'roles' | 'members' | 'bans' | 'audit';

export interface ServersOpts {
  server: () => string;
  request: (path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: unknown) => Promise<any>;
  me: () => ServerUser | null;
  toast: (text: string) => void;
  compact?: () => boolean;
  onOpenHome?: () => void;
  onOpenServer?: (server: Server) => void;
  onSelectChannel?: (server: Server, channel: ServerChannel) => void | Promise<void>;
  onJoinVoiceChannel?: (server: Server, channel: ServerChannel, roomName: string) => void;
  onLeaveVoiceChannel?: (channelId: string) => void;
  onOpenUserProfile?: (userId: number, anchorEl: HTMLElement) => void;
  onChannelMessage?: (channelId: string, message: unknown) => void;
  onStateChange?: () => void;
  activeVoiceChannelId?: () => string | null;
  speakingUserIds?: () => Set<number>;
  avatarUrl?: (name: string) => string;
  perms?: Partial<Record<PermKey, number>>;
}

export interface ServersController {
  loadServers(): Promise<Server[]>;
  loadMembers(serverId: string): Promise<ServerMember[]>;
  updateMember(user: Partial<ServerUser> & { id: number }): void;
  reset(): void;
  getServers(): Server[];
  getServer(id: string): Server | undefined;
  getActiveServer(): Server | null;
  getActiveChannel(): ServerChannel | null;
  getActiveServerId(): string | null;
  getActiveChannelId(): string | null;
  isInServer(): boolean;
  selectHome(): void;
  selectServer(serverId: string, channelId?: string): Promise<void>;
  selectChannel(channelId: string): void;
  markChannelRead(channelId: string): void;
  setUnread(channelId: string, count: number): void;
  getChannelUnread(channelId: string): number;
  getServerUnread(serverId: string): number;
  can(serverId: string, perm: PermKey | number): boolean;
  renderRailItems(container: HTMLElement): void;
  renderSidebar(container: HTMLElement): void;
  renderMemberList(container: HTMLElement): void;
  renderChannelHeader(container: HTMLElement): void;
  openCreateJoinModal(initialTab?: 'create' | 'join'): void;
  openInviteModal(serverId: string): void;
  openChannelModal(serverId: string, editChannel?: ServerChannel, defaultCategoryId?: string | null): void;
  openCategoryModal(serverId: string, editCategory?: ServerCategory): void;
  openServerSettings(serverId: string, initialTab?: SettingsTab): void;
  closeModal(): void;
  handleWs(ev: Record<string, unknown>): void;
}

/* ==========================================================================
   Constants & SVG Icons
   ========================================================================== */

const PERM_DEFS: Array<{ key: PermKey; label: string; desc: string }> = [
  { key: 'ADMIN', label: 'Администратор', desc: 'Полный доступ ко всем настройкам и обход ограничений каналов.' },
  { key: 'MANAGE_SERVER', label: 'Управление сервером', desc: 'Изменение названия, описания, иконки и баннера сервера.' },
  { key: 'MANAGE_CHANNELS', label: 'Управление каналами', desc: 'Создание, редактирование и удаление каналов и категорий.' },
  { key: 'MANAGE_ROLES', label: 'Управление ролями', desc: 'Создание, редактирование, удаление и назначение ролей.' },
  { key: 'MANAGE_MESSAGES', label: 'Управление сообщениями', desc: 'Удаление чужих сообщений и модерация чата.' },
  { key: 'KICK_MEMBERS', label: 'Выгонять участников', desc: 'Исключение участников с сервера.' },
  { key: 'BAN_MEMBERS', label: 'Банить участников', desc: 'Блокировка и разблокировка пользователей на сервере.' },
  { key: 'CREATE_INVITE', label: 'Создавать приглашения', desc: 'Генерация ссылок-приглашений на сервер.' },
  { key: 'PIN_MESSAGES', label: 'Закреплять сообщения', desc: 'Закрепление и открепление сообщений в текстовых каналах.' },
  { key: 'SEND_MESSAGES', label: 'Отправлять сообщения', desc: 'Отправка сообщений в текстовых каналах.' },
  { key: 'MANAGE_THREADS', label: 'Управление ветками', desc: 'Архивация, закрытие и редактирование веток.' },
  { key: 'MUTE_MEMBERS', label: 'Заглушать участников', desc: 'Отключение микрофона участникам в голосовых каналах.' },
];

const settingsSections: [SettingsTab, string][] = [
  ['overview', 'Обзор'], ['roles', 'Роли'], ['members', 'Участники'],
  ['bans', 'Блокировки'], ['audit', 'Журнал действий'],
];
const auditLabels: Record<string, string> = {
  server_update: 'Изменены настройки сервера', member_kick: 'Участник исключён',
  member_ban: 'Участник заблокирован', member_unban: 'Блокировка снята',
  member_roles_update: 'Изменены роли участника', role_create: 'Создана роль',
  role_delete: 'Удалена роль', role_update: 'Изменена роль',
  category_create: 'Создана категория', category_delete: 'Удалена категория', category_update: 'Изменена категория',
  channel_create: 'Создан канал', channel_delete: 'Удалён канал', channel_update: 'Изменён канал',
  invite_create: 'Создано приглашение', invite_delete: 'Приглашение отозвано',
};

const ROLE_SWATCHES = [
  '#99aab5', '#1abc9c', '#2ecc71', '#3498db', '#9b59b6',
  '#e91e63', '#f1c40f', '#e67e22', '#e74c3c', '#5865f2',
  '#ff9fc8', '#8ce7df',
];

const SLOWMODE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: 'Выкл' },
  { value: 5, label: '5 секунд' },
  { value: 10, label: '10 секунд' },
  { value: 15, label: '15 секунд' },
  { value: 30, label: '30 секунд' },
  { value: 60, label: '1 минута' },
  { value: 120, label: '2 минуты' },
  { value: 300, label: '5 минут' },
  { value: 600, label: '10 минут' },
];

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return [...words[0]].slice(0, 2).join('').toUpperCase();
  return ([...words[0]][0] + [...words[1]][0]).toUpperCase();
}

function memberIdOf(m: ServerMember): number {
  return typeof m.id === 'number' ? m.id : (m.userId ?? 0);
}

function displayNameOf(u: ServerUser): string {
  return u.display || u.username || `Участник ${u.id}`;
}

function formatSlowmode(sec: number): string {
  if (sec < 60) return `${sec}с`;
  return `${Math.round(sec / 60)}м`;
}

function formatDate(ts?: number | null): string {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleString('ru', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function extractInviteCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const m = trimmed.match(/(?:\/invite\/|invite=)([A-Za-z0-9_-]+)/i);
  if (m) return m[1];
  return trimmed.replace(/^.*\/+/, '').trim();
}

function resizeImageToDataUrl(file: File, maxW: number, maxH: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Редактор изображений недоступен');
        ctx.drawImage(img, 0, 0, w, h);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.86));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать изображение'));
    };
    img.src = url;
  });
}

/* ==========================================================================
   Main Module Factory
   ========================================================================== */

export function initServers(opts: ServersOpts): ServersController {
  const PERMS: Record<PermKey, number> = { ...DEFAULT_PERMS, ...(opts.perms || {}) };

  let servers: Server[] = [];
  let activeServerId: string | null = null;
  let activeChannelId: string | null = null;
  const channelUnread = new Map<string, number>();
  const loadingMembers = new Map<string, Map<number, Partial<ServerUser>>>();
  const collapsedCats = new Set<string>(loadCollapsedCats());

  let railContainer: HTMLElement | null = null;
  let sidebarContainer: HTMLElement | null = null;
  let memberContainer: HTMLElement | null = null;
  let memberFrame = 0;
  let headerContainer: HTMLElement | null = null;
  let dropdownOpen = false;
  let activeModalEl: HTMLElement | null = null;
  let activeCtxEl: HTMLElement | null = null;
  let sidebarEvents: AbortController | undefined;

  function loadCollapsedCats(): string[] {
    try {
      const raw = localStorage.getItem('startrack_srv_collapsed');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  function saveCollapsedCats(): void {
    try {
      localStorage.setItem('startrack_srv_collapsed', JSON.stringify([...collapsedCats]));
    } catch {}
  }

  function resolveImage(src?: string | null): string {
    if (!src) return '';
    if (src.startsWith('/api/server-images/')) return opts.server() + src;
    if (src.startsWith('data:') || src.startsWith('blob:') || /^https?:\/\//i.test(src)) return src;
    if (opts.avatarUrl) return opts.avatarUrl(src);
    if (src.startsWith('/')) return opts.server() + src;
    return `${opts.server()}/api/avatars/${src}`;
  }

  async function req<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
    return opts.request(path, method, body) as Promise<T>;
  }

  function normalizeServer(raw: any): Server {
    return {
      id: String(raw.id),
      name: String(raw.name || 'Сервер'),
      ownerId: Number(raw.ownerId ?? raw.owner_id ?? raw.owner ?? 0),
      icon: raw.icon ?? null,
      banner: raw.banner ?? null,
      description: raw.description ?? null,
      categories: Array.isArray(raw.categories) ? raw.categories.map((c: any) => ({
        id: String(c.id),
        serverId: String(c.serverId ?? c.server_id ?? raw.id),
        name: String(c.name || ''),
        position: Number(c.position ?? 0),
      })) : [],
      channels: Array.isArray(raw.channels) ? raw.channels.map((c: any) => ({
        id: String(c.id),
        serverId: String(c.serverId ?? c.server_id ?? raw.id),
        categoryId: c.categoryId != null ? String(c.categoryId) : (c.category_id != null ? String(c.category_id) : null),
        name: String(c.name || ''),
        type: c.type === 'voice' ? 'voice' : 'text',
        topic: c.topic ?? null,
        position: Number(c.position ?? 0),
        slowmode: Number(c.slowmode ?? 0),
      })) : [],
      roles: Array.isArray(raw.roles) ? raw.roles.map((r: any) => ({
        id: String(r.id),
        serverId: String(r.serverId ?? r.server_id ?? raw.id),
        name: String(r.name || ''),
        color: r.color ?? null,
        permissions: Number(r.permissions ?? 0),
        hoist: Boolean(r.hoist),
        position: Number(r.position ?? 0),
        isDefault: Boolean(r.isDefault ?? r.is_default ?? r.name === '@everyone'),
      })) : [],
      members: Array.isArray(raw.members) ? raw.members : undefined,
      memberCount: raw.memberCount ?? raw.member_count ?? (Array.isArray(raw.members) ? raw.members.length : undefined),
      voiceStates: normalizeVoiceStates(raw.voiceStates ?? raw.voice_states),
    };
  }

  function normalizeVoiceStates(raw: unknown): VoiceState[] {
    if (Array.isArray(raw)) return raw as VoiceState[];
    if (raw && typeof raw === 'object') {
      const out: VoiceState[] = [];
      for (const [chId, list] of Object.entries(raw as Record<string, unknown>)) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          if (item && typeof item === 'object') {
            const v = item as VoiceState;
            out.push({ ...v, channelId: String(v.channelId || chId) });
          }
        }
      }
      return out;
    }
    return [];
  }

  function getServer(id: string): Server | undefined {
    return servers.find((s) => s.id === id);
  }

  function getActiveServer(): Server | null {
    return activeServerId ? (getServer(activeServerId) ?? null) : null;
  }

  function getActiveChannel(): ServerChannel | null {
    const srv = getActiveServer();
    if (!srv || !activeChannelId) return null;
    return srv.channels.find((c) => c.id === activeChannelId) ?? null;
  }

  function can(serverId: string, perm: PermKey | number): boolean {
    const me = opts.me();
    const srv = getServer(serverId);
    if (!me || !srv) return false;
    if (srv.ownerId === me.id) return true;
    const bit = typeof perm === 'number' ? perm : PERMS[perm];
    const myMember = srv.members?.find((m) => memberIdOf(m) === me.id);
    const myRoleIds = new Set(myMember?.roleIds || []);
    let mask = 0;
    for (const r of srv.roles) {
      if (r.isDefault || r.name === '@everyone' || myRoleIds.has(r.id)) {
        mask |= r.permissions;
      }
    }
    if ((mask & PERMS.ADMIN) !== 0) return true;
    return (mask & bit) === bit;
  }

  function getChannelUnread(channelId: string): number {
    return channelUnread.get(channelId) || 0;
  }

  function getServerUnread(serverId: string): number {
    const srv = getServer(serverId);
    if (!srv) return 0;
    let total = 0;
    for (const ch of srv.channels) {
      total += channelUnread.get(ch.id) || 0;
    }
    return total;
  }

  function markChannelRead(channelId: string): void {
    if (channelUnread.delete(channelId)) {
      refreshAllViews();
    }
  }

  function refreshAllViews(): void {
    if (railContainer && document.body.contains(railContainer)) renderRailItems(railContainer);
    if (sidebarContainer && document.body.contains(sidebarContainer)) renderSidebar(sidebarContainer);
    if (memberContainer && document.body.contains(memberContainer)) renderMemberList(memberContainer);
    if (headerContainer && document.body.contains(headerContainer)) renderChannelHeader(headerContainer);
    opts.onStateChange?.();
  }

  function bindGlobalKeys(): void {
    if (sidebarEvents) return;
    sidebarEvents = new AbortController();
    const { signal } = sidebarEvents;
    document.addEventListener('pointerdown', e => {
      if (dropdownOpen && sidebarContainer && !sidebarContainer.contains(e.target as Node)) {
        dropdownOpen = false;
        renderSidebar(sidebarContainer);
      }
      if (activeCtxEl && !activeCtxEl.contains(e.target as Node)) closeContextMenu();
    }, { signal });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (activeCtxEl) {
          closeContextMenu();
          return;
        }
        if (activeModalEl) {
          closeModal();
          return;
        }
        if (dropdownOpen) {
          dropdownOpen = false;
          if (sidebarContainer) renderSidebar(sidebarContainer);
          sidebarContainer?.querySelector<HTMLElement>('[data-srv-hdr]')?.focus({ preventScroll: true });
        }
      }
    }, { signal });
  }

  function closeContextMenu(): void {
    activeCtxEl?.remove();
    activeCtxEl = null;
  }

  function closeModal(): void {
    closeContextMenu();
    activeModalEl?.remove();
    activeModalEl = null;
  }

  /* ========================================================================
     Data Loading & Navigation
     ======================================================================== */

  async function loadServers(): Promise<Server[]> {
    try {
      const res = await req<{ servers: any[] }>('GET', '/api/servers');
      const next = (res.servers || []).map(normalizeServer);
      // Preserve cached members if already loaded
      for (const s of next) {
        const prev = getServer(s.id);
        if (!s.members && prev?.members) s.members = prev.members;
      }
      servers = next;
      if (activeServerId && !getServer(activeServerId)) selectHome();
      else if (activeServerId && activeChannelId && !getActiveChannel()) void selectServer(activeServerId);
      else if (activeServerId) void loadMembers(activeServerId);
      refreshAllViews();
      return servers;
    } catch (err) {
      opts.toast(`Не удалось загрузить серверы: ${(err as Error).message}`);
      return servers;
    }
  }

  function updateMember(user: Partial<ServerUser> & { id: number }): void {
    // Apply live changes after any older member snapshot still in flight.
    for (const updates of loadingMembers.values()) {
      updates.set(user.id, { ...updates.get(user.id), ...user });
    }
    const changed = (prev: ServerUser, fields: (keyof ServerUser)[]) =>
      fields.some(key => user[key] !== undefined && prev[key] !== user[key]);
    let repaint = false;
    let refreshVoice = false;
    for (const s of servers) {
      const member = s.members?.find(m => memberIdOf(m) === user.id);
      if (member) {
        if (s.id === activeServerId && changed(member, ['status', 'online', 'display', 'username', 'avatar', 'custom', 'game'])) {
          repaint = true;
        }
        Object.assign(member, user);
      }
      const speaker = s.voiceStates?.find(v => v.userId === user.id)?.user;
      if (speaker) {
        if (s.id === activeServerId && changed(speaker, ['display', 'username', 'avatar'])) refreshVoice = true;
        Object.assign(speaker, user);
      }
    }
    if (repaint && !memberFrame) {
      memberFrame = requestAnimationFrame(() => {
        memberFrame = 0;
        if (memberContainer?.isConnected && !memberContainer.hidden && memberContainer.querySelector('.srv-members')) {
          renderMemberList(memberContainer);
        }
      });
    }
    if (refreshVoice && sidebarContainer?.isConnected) renderSidebar(sidebarContainer);
  }

  async function loadMembers(serverId: string): Promise<ServerMember[]> {
    const srv = getServer(serverId);
    if (!srv) return [];
    const updates = new Map<number, Partial<ServerUser>>();
    loadingMembers.set(serverId, updates);
    try {
      const res = await req<{ members: ServerMember[]; roles?: ServerRole[] }>('GET', `/api/servers/${encodeURIComponent(serverId)}/members`);
      if (loadingMembers.get(serverId) !== updates || getServer(serverId) !== srv) return getServer(serverId)?.members || [];
      srv.members = res.members || [];
      for (const m of srv.members) Object.assign(m, updates.get(memberIdOf(m)));
      srv.memberCount = srv.members.length;
      if (Array.isArray(res.roles)) {
        srv.roles = res.roles.map((r: any) => ({
          id: String(r.id),
          serverId: String(r.serverId ?? serverId),
          name: String(r.name || ''),
          color: r.color ?? null,
          permissions: Number(r.permissions ?? 0),
          hoist: Boolean(r.hoist),
          position: Number(r.position ?? 0),
          isDefault: Boolean(r.isDefault ?? r.name === '@everyone'),
        }));
      }
      refreshAllViews();
      return srv.members;
    } catch (err) {
      if (loadingMembers.get(serverId) === updates) opts.toast(`Не удалось загрузить участников: ${(err as Error).message}`);
      return srv.members || [];
    } finally {
      if (loadingMembers.get(serverId) === updates) loadingMembers.delete(serverId);
    }
  }

  function reset(): void {
    sidebarEvents?.abort();
    sidebarEvents = undefined;
    closeModal();
    servers = [];
    activeServerId = null;
    activeChannelId = null;
    dropdownOpen = false;
    channelUnread.clear();
    loadingMembers.clear();
    cancelAnimationFrame(memberFrame);
    memberFrame = 0;
  }

  function selectHome(): void {
    activeServerId = null;
    activeChannelId = null;
    dropdownOpen = false;
    refreshAllViews();
    opts.onOpenHome?.();
  }

  async function selectServer(serverId: string, channelId?: string): Promise<void> {
    const srv = getServer(serverId);
    if (!srv) return;
    activeServerId = srv.id;
    dropdownOpen = false;

    const textChannels = srv.channels
      .filter((c) => c.type === 'text')
      .sort((a, b) => a.position - b.position);
    const chosen = !channelId && opts.compact?.() ? null
      : (channelId ? textChannels.find(c => c.id === channelId) : null) ?? textChannels[0] ?? null;

    activeChannelId = chosen ? chosen.id : null;

    refreshAllViews();
    opts.onOpenServer?.(srv);
    await Promise.all([
      chosen ? opts.onSelectChannel?.(srv, chosen) : undefined,
      !srv.members ? loadMembers(srv.id) : undefined,
    ]);
  }

  function selectChannel(channelId: string): void {
    const srv = servers.find((s) => s.channels.some((c) => c.id === channelId));
    if (!srv) return;
    const ch = srv.channels.find((c) => c.id === channelId);
    if (!ch) return;

    activeServerId = srv.id;
    dropdownOpen = false;

    if (ch.type === 'voice') {
      opts.onJoinVoiceChannel?.(srv, ch, `ch_${ch.id}`);
      refreshAllViews();
      return;
    }

    activeChannelId = ch.id;
    refreshAllViews();
    opts.onSelectChannel?.(srv, ch);
  }

  /* ========================================================================
     1. Server Rail Renderer
     ======================================================================== */

  function renderRailItems(container: HTMLElement): void {
    railContainer = container;
    bindGlobalKeys();

    const activeVoiceCh = opts.activeVoiceChannelId?.() || null;

    const itemsHtml = servers.map((srv) => {
      const isActive = activeServerId === srv.id;
      const unread = getServerUnread(srv.id);
      const inVoiceHere = !!activeVoiceCh && srv.channels.some((c) => c.id === activeVoiceCh);
      const iconUrl = resolveImage(srv.icon);
      const inner = iconUrl
        ? `<img src="${esc(iconUrl)}" alt="${esc(srv.name)}" draggable="false">`
        : `<span>${esc(monogram(srv.name))}</span>`;
      return `
        <div class="srv-rail-item ${isActive ? 'active' : ''} ${unread > 0 ? 'unread' : ''}">
          <button type="button" class="srv-rail-btn" data-srv-open="${esc(srv.id)}" title="${esc(srv.name)}">
            ${inner}
            ${unread > 0 ? `<span class="srv-rail-badge">${unread > 99 ? '99+' : unread}</span>` : ''}
            ${inVoiceHere ? `<span class="srv-rail-voice" title="В голосовом канале">${iconSvg('volume', 11)}</span>` : ''}
          </button>
        </div>`;
    }).join('');

    container.innerHTML = `
      <div class="srv-rail">
        ${itemsHtml}
        <div class="srv-rail-item">
          <button type="button" class="srv-rail-btn srv-add" data-srv-add="1" title="Создать или присоединиться к серверу">
            ${iconSvg('plus', 24)}
          </button>
        </div>
      </div>`;

    container.querySelectorAll<HTMLElement>('[data-srv-open]').forEach((btn) => {
      btn.onclick = () => { void selectServer(btn.dataset.srvOpen!); };
    });
    const addBtn = container.querySelector<HTMLElement>('[data-srv-add]');
    if (addBtn) addBtn.onclick = () => openCreateJoinModal('create');
  }

  /* ========================================================================
     2. Server Channel Sidebar Renderer
     ======================================================================== */

  function renderSidebar(container: HTMLElement): void {
    sidebarContainer = container;
    bindGlobalKeys();

    const srv = getActiveServer();
    if (!srv) {
      container.innerHTML = '';
      return;
    }

    const me = opts.me();
    const isOwner = !!me && srv.ownerId === me.id;
    const canInvite = can(srv.id, 'CREATE_INVITE');
    const canManageChannels = can(srv.id, 'MANAGE_CHANNELS');
    const canSettings = isOwner || can(srv.id, 'MANAGE_SERVER') || can(srv.id, 'MANAGE_ROLES') || can(srv.id, 'BAN_MEMBERS') || can(srv.id, 'KICK_MEMBERS');
    const activeVoiceCh = opts.activeVoiceChannelId?.() || null;
    const speaking = opts.speakingUserIds?.() ?? new Set<number>();

    const bannerUrl = resolveImage(srv.banner);
    const categories = [...srv.categories].sort((a, b) => a.position - b.position);
    const uncategorized = srv.channels
      .filter((c) => !c.categoryId || !categories.some((cat) => cat.id === c.categoryId))
      .sort((a, b) => a.position - b.position);

    const renderChannelRow = (ch: ServerChannel): string => {
      const isText = ch.type === 'text';
      const isActive = isText ? activeChannelId === ch.id : activeVoiceCh === ch.id;
      const unread = isText ? getChannelUnread(ch.id) : 0;
      const voiceUsers = !isText
        ? (srv.voiceStates || []).filter((v) => v.channelId === ch.id)
        : [];
      const topicAttr = ch.topic ? `title="${esc(ch.topic)}"` : `title="${esc(ch.name)}"`;

      const voiceListHtml = !isText && voiceUsers.length
        ? `<div class="srv-voice-users">${voiceUsers.map((vs) => {
            const member = vs.user || srv.members?.find((m) => memberIdOf(m) === vs.userId);
            const name = member ? displayNameOf(member) : `Участник ${vs.userId}`;
            const avUrl = member?.avatar ? resolveImage(member.avatar) : '';
            const isSpeaking = vs.speaking || speaking.has(vs.userId);
            return `
              <div class="srv-vu ${isSpeaking ? 'speaking' : ''}" data-vu-id="${vs.userId}">
                <span class="srv-vu-av" style="background:${avColor(vs.userId)}">
                  ${avUrl ? `<img src="${esc(avUrl)}" alt="" draggable="false">` : esc(([...name][0] || '?').toUpperCase())}
                </span>
                <span class="srv-vu-name">${esc(name)}</span>
                ${vs.muted || vs.deafened ? `<span class="srv-vu-flags">${iconSvg('micOff', 13)}</span>` : ''}
              </div>`;
          }).join('')}</div>`
        : '';

      return `
        <div class="srv-ch ${isActive ? 'active' : ''} ${unread > 0 ? 'unread' : ''} ${!isText && voiceUsers.length ? 'voice-live' : ''}"
             data-ch-open="${esc(ch.id)}" data-ch-type="${ch.type}" ${topicAttr}>
          <span class="srv-ch-ic">${iconSvg(isText ? 'hash' : 'volume', 17)}</span>
          <button type="button" class="srv-ch-name" aria-label="${isText ? 'Текстовый' : 'Голосовой'} канал ${esc(ch.name)}" ${isActive ? 'aria-current="true"' : ''}>${esc(ch.name)}</button>
          ${isText && ch.slowmode && ch.slowmode > 0 ? `<span class="srv-ch-slow" title="Медленный режим: ${formatSlowmode(ch.slowmode)}">${iconSvg('clock', 13)}</span>` : ''}
          ${unread > 0 ? `<span class="srv-ch-badge">${unread > 99 ? '99+' : unread}</span>` : ''}
          ${canManageChannels ? `<button type="button" class="srv-ch-edit" data-ch-edit="${esc(ch.id)}" title="Настроить канал">${iconSvg('gear', 14)}</button>` : ''}
        </div>
        ${voiceListHtml}`;
    };

    const categoriesHtml = categories.map((cat) => {
      const collapsed = collapsedCats.has(cat.id);
      const chs = srv.channels
        .filter((c) => c.categoryId === cat.id)
        .sort((a, b) => a.position - b.position);
      return `
        <div class="srv-cat ${collapsed ? 'collapsed' : ''}" data-cat-id="${esc(cat.id)}">
          <div class="srv-cat-head" data-cat-toggle="${esc(cat.id)}">
            <span class="srv-cat-arrow">${iconSvg('chevronDown', 13)}</span>
            <button type="button" class="srv-cat-name" aria-expanded="${!collapsed}">${esc(cat.name)}</button>
            ${canManageChannels ? `
              <span class="srv-cat-acts">
                <button type="button" class="srv-cat-btn" data-cat-addch="${esc(cat.id)}" title="Создать канал в категории">${iconSvg('plus', 14)}</button>
                <button type="button" class="srv-cat-btn" data-cat-edit="${esc(cat.id)}" title="Редактировать категорию">${iconSvg('gear', 12)}</button>
              </span>` : ''}
          </div>
          <div class="srv-cat-list">
            ${chs.map(renderChannelRow).join('')}
          </div>
        </div>`;
    }).join('');

    const dropdownHtml = dropdownOpen ? `
      <div class="srv-dropdown" role="menu">
        ${canInvite ? `<button type="button" class="srv-dd-item accent" data-dd="invite"><span>Пригласить людей</span>${iconSvg('addFriend', 16)}</button>` : ''}
        ${canSettings ? `<button type="button" class="srv-dd-item" data-dd="settings"><span>Настройки сервера</span>${iconSvg('gear', 16)}</button>` : ''}
        ${canManageChannels ? `<button type="button" class="srv-dd-item" data-dd="newch"><span>Создать канал</span>${iconSvg('plus', 16)}</button>` : ''}
        ${canManageChannels ? `<button type="button" class="srv-dd-item" data-dd="newcat"><span>Создать категорию</span>${iconSvg('folder', 16)}</button>` : ''}
        ${!isOwner ? `<div class="srv-dd-sep"></div><button type="button" class="srv-dd-item danger" data-dd="leave"><span>Покинуть сервер</span>${iconSvg('leave', 16)}</button>` : ''}
      </div>` : '';

    container.innerHTML = `
      <div class="srv-sidebar">
        <button type="button" class="srv-header ${dropdownOpen ? 'open' : ''}" data-srv-hdr="1" aria-expanded="${dropdownOpen}">
          <span class="srv-header-name">${esc(srv.name)}</span>
          <span class="srv-header-chev">${iconSvg('chevronDown', 18)}</span>
        </button>
        ${bannerUrl ? `<div class="srv-banner-strip" style="background-image:url('${esc(bannerUrl)}')"></div>` : ''}
        ${dropdownHtml}
        <div class="srv-channels">
          ${uncategorized.length ? `<div class="srv-cat-list">${uncategorized.map(renderChannelRow).join('')}</div>` : ''}
          ${categoriesHtml}
        </div>
      </div>`;

    const hdr = container.querySelector<HTMLElement>('[data-srv-hdr]');
    if (hdr) {
      hdr.onclick = (e) => {
        e.stopPropagation();
        dropdownOpen = !dropdownOpen;
        renderSidebar(container);
        if (e.detail === 0) container.querySelector<HTMLElement>(dropdownOpen ? '[data-dd]' : '[data-srv-hdr]')?.focus();
      };
    }

    container.querySelectorAll<HTMLElement>('[data-dd]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const act = btn.dataset.dd;
        dropdownOpen = false;
        renderSidebar(container);
        if (act === 'invite') openInviteModal(srv.id);
        else if (act === 'settings') openServerSettings(srv.id, 'overview');
        else if (act === 'newch') openChannelModal(srv.id);
        else if (act === 'newcat') openCategoryModal(srv.id);
        else if (act === 'leave') void leaveServerConfirm(srv);
      };
    });

    container.querySelectorAll<HTMLElement>('[data-cat-toggle]').forEach((el) => {
      el.onclick = e => {
        const id = el.dataset.catToggle!;
        if (collapsedCats.has(id)) collapsedCats.delete(id);
        else collapsedCats.add(id);
        saveCollapsedCats();
        renderSidebar(container);
        if (e.detail === 0) container.querySelector<HTMLElement>(`[data-cat-toggle="${CSS.escape(id)}"] .srv-cat-name`)?.focus();
      };
    });

    container.querySelectorAll<HTMLElement>('[data-cat-addch]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        openChannelModal(srv.id, undefined, btn.dataset.catAddch!);
      };
    });

    container.querySelectorAll<HTMLElement>('[data-cat-edit]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const cat = srv.categories.find((c) => c.id === btn.dataset.catEdit);
        if (cat) openCategoryModal(srv.id, cat);
      };
    });

    container.querySelectorAll<HTMLElement>('[data-ch-open]').forEach((el) => {
      el.onclick = () => selectChannel(el.dataset.chOpen!);
    });

    container.querySelectorAll<HTMLElement>('[data-ch-edit]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const ch = srv.channels.find((c) => c.id === btn.dataset.chEdit);
        if (ch) openChannelModal(srv.id, ch);
      };
    });

    container.querySelectorAll<HTMLElement>('[data-vu-id]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        opts.onOpenUserProfile?.(Number(el.dataset.vuId), el);
      };
    });

  }

  /* ========================================================================
     Channel Header Bar Helper (Topbar)
     ======================================================================== */

  function renderChannelHeader(container: HTMLElement): void {
    headerContainer = container;
    const srv = getActiveServer();
    const ch = getActiveChannel();
    if (!srv || !ch) return;

    container.innerHTML = `
      <div class="srv-topbar-info">
        <span class="srv-topbar-hash">${iconSvg(ch.type === 'voice' ? 'volume' : 'hash', 20)}</span>
        <span class="srv-topbar-name">${esc(ch.name)}</span>
        ${ch.topic ? `<span class="srv-topbar-sep"></span><span class="srv-topbar-topic" title="${esc(ch.topic)}">${esc(ch.topic)}</span>` : ''}
        ${ch.slowmode && ch.slowmode > 0 ? `<span class="srv-slow-pill" title="Медленный режим">${iconSvg('clock', 12)} ${formatSlowmode(ch.slowmode)}</span>` : ''}
      </div>`;
  }

  /* ========================================================================
     3. Role-Grouped Member List (Right Panel)
     ======================================================================== */

  function getHighestColorRole(srv: Server, member: ServerMember): ServerRole | null {
    const ids = new Set(member.roleIds || []);
    const roles = srv.roles
      .filter((r) => ids.has(r.id) && r.color)
      .sort((a, b) => b.position - a.position);
    return roles[0] ?? null;
  }

  function renderMemberList(container: HTMLElement): void {
    memberContainer = container;
    cancelAnimationFrame(memberFrame);
    memberFrame = 0;
    bindGlobalKeys();

    const srv = getActiveServer();
    if (!srv) {
      container.innerHTML = '';
      return;
    }

    const members = srv.members || [];
    const hoistedRoles = srv.roles
      .filter((r) => r.hoist && !r.isDefault && r.name !== '@everyone')
      .sort((a, b) => b.position - a.position);

    const isOnline = (m: ServerMember) =>
      m.status ? m.status !== 'offline' && m.status !== 'invisible' : m.online === true;

    const groups: Array<{ title: string; color?: string | null; offline?: boolean; list: ServerMember[] }> = [];
    const placed = new Set<number>();

    for (const role of hoistedRoles) {
      const list = members
        .filter((m) => isOnline(m) && (m.roleIds || []).includes(role.id) && !placed.has(memberIdOf(m)))
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));
      if (list.length) {
        list.forEach((m) => placed.add(memberIdOf(m)));
        groups.push({ title: role.name, color: role.color, list });
      }
    }

    const restOnline = members
      .filter((m) => isOnline(m) && !placed.has(memberIdOf(m)))
      .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));
    if (restOnline.length) {
      restOnline.forEach((m) => placed.add(memberIdOf(m)));
      groups.push({ title: 'В сети', list: restOnline });
    }

    const offline = members
      .filter((m) => !placed.has(memberIdOf(m)))
      .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));
    if (offline.length) {
      groups.push({ title: 'Не в сети', offline: true, list: offline });
    }

    const canModAny = can(srv.id, 'MANAGE_ROLES') || can(srv.id, 'KICK_MEMBERS') || can(srv.id, 'BAN_MEMBERS');

    const html = groups.length
      ? groups.map((g) => `
          <div class="srv-mem-group">
            <div class="srv-mem-group-h" ${g.color ? `style="color:${esc(g.color)}"` : ''}>
              ${g.color ? `<span class="srv-mem-dot" style="background:${esc(g.color)}"></span>` : ''}
              <span>${esc(g.title)} — ${g.list.length}</span>
            </div>
            ${g.list.map((m) => {
              const uid = memberIdOf(m);
              const name = displayNameOf(m);
              const colorRole = getHighestColorRole(srv, m);
              const avUrl = m.avatar ? resolveImage(m.avatar) : '';
              const statusCls = m.status || (m.online ? 'online' : 'offline');
              const sub = isOnline(m) ? (m.game?.name ? `Играет в ${m.game.name}` : m.custom || '') : '';
              const status = ST_NAME[statusCls as keyof typeof ST_NAME] || ST_NAME.offline;
              return `
                <div class="srv-mem-row ${g.offline ? 'offline' : ''}" data-mem-id="${uid}">
                  <button type="button" class="srv-mem-profile" aria-label="${esc(name)}, ${esc(status)}" title="${esc(name)} · ${esc(status)}">
                    <span class="srv-mem-av" style="background:${avColor(uid)}">
                      ${avUrl ? `<img src="${esc(avUrl)}" alt="" draggable="false">` : esc(([...name][0] || '?').toUpperCase())}
                      <i class="st ${esc(statusCls)}"></i>
                    </span>
                    <span class="srv-mem-info">
                      <span class="srv-mem-name-row">
                        <span class="srv-mem-name" ${colorRole?.color ? `style="color:${esc(colorRole.color)}"` : ''}>${esc(name)}</span>
                        ${uid === srv.ownerId ? `<span class="srv-crown" title="Владелец сервера">${iconSvg('crown', 13)}</span>` : ''}
                      </span>
                      ${sub ? `<span class="srv-mem-sub">${esc(sub)}</span>` : ''}
                    </span>
                  </button>
                  ${canModAny ? `<button type="button" class="srv-mem-more" data-mem-ctx="${uid}" title="Действия">${iconSvg('more', 15)}</button>` : ''}
                </div>`;
            }).join('')}
          </div>`).join('')
      : `<div class="srv-empty">Загрузка участников…</div>`;

    const previous = container.querySelector<HTMLElement>('.srv-members-scroll');
    const same = previous?.dataset.server === srv.id;
    const offset = same ? previous.scrollTop : 0;
    const focused = same && previous.contains(document.activeElement) ? document.activeElement : null;
    const id = focused?.closest<HTMLElement>('[data-mem-id]')?.dataset.memId;
    container.innerHTML = `<div class="srv-members"><div class="srv-members-scroll" data-server="${esc(srv.id)}">${html}</div></div>`;
    const list = container.querySelector<HTMLElement>('.srv-members-scroll')!;
    if (offset) list.scrollTop = offset;
    if (id) {
      const action = focused?.matches('[data-mem-ctx]') ? '[data-mem-ctx]' : '.srv-mem-profile';
      list.querySelector<HTMLElement>(`[data-mem-id="${id}"] ${action}`)?.focus({ preventScroll: true });
    }
    list.onclick = e => {
      const target = e.target as HTMLElement;
      const row = target.closest<HTMLElement>('[data-mem-id]');
      if (!row) return;
      const more = target.closest<HTMLElement>('[data-mem-ctx]');
      const uid = Number(row.dataset.memId);
      if (more) {
        const rect = more.getBoundingClientRect();
        openMemberContextMenu(srv, uid, rect.left - 180, rect.bottom + 4);
      } else opts.onOpenUserProfile?.(uid, row);
    };
    list.oncontextmenu = e => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-mem-id]');
      if (!row || !canModAny) return;
      e.preventDefault();
      openMemberContextMenu(srv, Number(row.dataset.memId), e.clientX, e.clientY);
    };
  }

  function openMemberContextMenu(srv: Server, uid: number, x: number, y: number): void {
    closeContextMenu();
    const member = srv.members?.find((m) => memberIdOf(m) === uid);
    if (!member) return;
    const me = opts.me();
    const isSelf = me?.id === uid;
    const isTargetOwner = srv.ownerId === uid;
    const canRoles = can(srv.id, 'MANAGE_ROLES');
    const canKick = can(srv.id, 'KICK_MEMBERS') && !isSelf && !isTargetOwner;
    const canBan = can(srv.id, 'BAN_MEMBERS') && !isSelf && !isTargetOwner;
    const assignableRoles = srv.roles
      .filter((r) => !r.isDefault && r.name !== '@everyone')
      .sort((a, b) => b.position - a.position);

    const el = document.createElement('div');
    el.className = 'srv-ctx';
    el.setAttribute('role', 'menu');
    const memberRoleSet = new Set(member.roleIds || []);

    el.innerHTML = `
      <div class="srv-ctx-title">${esc(displayNameOf(member))}</div>
      ${canRoles && assignableRoles.length ? `
        <div class="srv-ctx-roles">
          ${assignableRoles.map((r) => `
            <label class="srv-ctx-role">
              <input type="checkbox" data-role-toggle="${esc(r.id)}" ${memberRoleSet.has(r.id) ? 'checked' : ''}>
              <span class="srv-mem-dot" style="background:${esc(r.color || '#99aab5')}"></span>
              <span>${esc(r.name)}</span>
            </label>`).join('')}
        </div>
        ${(canKick || canBan) ? '<div class="srv-dd-sep"></div>' : ''}` : ''}
      ${canKick ? `<button type="button" class="srv-ctx-btn danger" data-ctx-act="kick">${iconSvg('leave', 15)}<span>Выгнать с сервера</span></button>` : ''}
      ${canBan ? `<button type="button" class="srv-ctx-btn danger" data-ctx-act="ban">${iconSvg('shield', 15)}<span>Забанить на сервере</span></button>` : ''}
    `;

    document.body.appendChild(el);
    activeCtxEl = el;
    el.style.left = `${Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8))}px`;

    el.querySelectorAll<HTMLInputElement>('[data-role-toggle]').forEach((cb) => {
      cb.onchange = async () => {
        const rid = cb.dataset.roleToggle!;
        if (cb.checked) memberRoleSet.add(rid);
        else memberRoleSet.delete(rid);
        try {
          const res = await req<{ roleIds: string[] }>('POST', `/api/servers/${encodeURIComponent(srv.id)}/members/${uid}/roles`, {
            roleIds: [...memberRoleSet],
          });
          member.roleIds = res.roleIds || [...memberRoleSet];
          refreshAllViews();
        } catch (err) {
          opts.toast(`Ошибка ролей: ${(err as Error).message}`);
          cb.checked = !cb.checked;
        }
      };
    });

    el.querySelector<HTMLElement>('[data-ctx-act="kick"]')?.addEventListener('click', async () => {
      closeContextMenu();
      await kickMember(srv, uid, displayNameOf(member));
    });

    el.querySelector<HTMLElement>('[data-ctx-act="ban"]')?.addEventListener('click', async () => {
      closeContextMenu();
      await banMember(srv, uid, displayNameOf(member));
    });


  }

  async function kickMember(srv: Server, uid: number, label: string): Promise<void> {
    if (!window.confirm(`Выгнать ${label} с сервера «${srv.name}»?`)) return;
    try {
      await req('POST', `/api/servers/${encodeURIComponent(srv.id)}/kick`, { user: uid });
      srv.members = (srv.members || []).filter((m) => memberIdOf(m) !== uid);
      srv.memberCount = srv.members.length;
      opts.toast(`${label} исключён с сервера`);
      refreshAllViews();
    } catch (err) {
      opts.toast(`Не удалось выгнать: ${(err as Error).message}`);
    }
  }

  async function banMember(srv: Server, uid: number, label: string): Promise<void> {
    const reason = window.prompt(`Причина бана для ${label} (необязательно):`, '');
    if (reason === null) return;
    try {
      await req('POST', `/api/servers/${encodeURIComponent(srv.id)}/ban`, { user: uid, reason: reason.trim() || undefined });
      srv.members = (srv.members || []).filter((m) => memberIdOf(m) !== uid);
      srv.memberCount = srv.members.length;
      opts.toast(`${label} забанен`);
      refreshAllViews();
    } catch (err) {
      opts.toast(`Не удалось забанить: ${(err as Error).message}`);
    }
  }

  async function leaveServerConfirm(srv: Server): Promise<void> {
    if (!window.confirm(`Вы уверены, что хотите покинуть сервер «${srv.name}»?`)) return;
    try {
      await req('POST', `/api/servers/${encodeURIComponent(srv.id)}/leave`, {});
      servers = servers.filter((s) => s.id !== srv.id);
      if (activeServerId === srv.id) selectHome();
      else refreshAllViews();
      opts.toast(`Вы покинули сервер «${srv.name}»`);
    } catch (err) {
      opts.toast(`Не удалось покинуть сервер: ${(err as Error).message}`);
    }
  }

  /* ========================================================================
     4. Create / Join Server Modal
     ======================================================================== */

  function openCreateJoinModal(initialTab: 'create' | 'join' = 'create'): void {
    closeModal();
    bindGlobalKeys();

    let tab: 'create' | 'join' = initialTab;
    let iconDataUrl: string | null = null;
    let serverName = '';
    let inviteInput = '';
    let previewData: { invite: ServerInvite; server?: Partial<Server> } | null = null;
    let previewErr = '';
    let previewTimer = 0;

    const bg = document.createElement('div');
    bg.className = 'srv-modal-bg';
    document.body.appendChild(bg);
    activeModalEl = bg;

    bg.onclick = (e) => {
      if (e.target === bg) closeModal();
    };

    const render = () => {
      bg.innerHTML = `
        <div class="srv-modal" role="dialog" aria-modal="true">
          <div class="srv-modal-head">
            <h3>${tab === 'create' ? 'Создать сервер' : 'Присоединиться к серверу'}</h3>
            <button type="button" class="ibtn" data-close="1" aria-label="Закрыть">${iconSvg('close', 20)}</button>
          </div>
          <div class="srv-tabs">
            <button type="button" class="srv-tab ${tab === 'create' ? 'active' : ''}" data-tab="create">Создать сервер</button>
            <button type="button" class="srv-tab ${tab === 'join' ? 'active' : ''}" data-tab="join">По приглашению</button>
          </div>
          ${tab === 'create' ? `
            <form id="srv-create-form" class="srv-modal-body">
              <div class="srv-icon-pick">
                <label class="srv-icon-preview" title="Загрузить иконку">
                  ${iconDataUrl ? `<img src="${esc(iconDataUrl)}" alt="">` : `<span>${esc(monogram(serverName || 'SV'))}</span>`}
                  <input type="file" accept="image/*" id="srv-icon-file" hidden>
                </label>
                <div class="srv-icon-acts">
                  <div class="srv-fld-label">Иконка сервера (необязательно)</div>
                  <div class="srv-icon-btns">
                    <label class="btn sm sec" for="srv-icon-file" style="cursor:pointer">Загрузить</label>
                    ${iconDataUrl ? `<button type="button" class="btn sm sec" id="srv-icon-clear">Убрать</button>` : ''}
                  </div>
                </div>
              </div>
              <label class="srv-fld">
                <span class="srv-fld-label">Название сервера</span>
                <input type="text" id="srv-name-in" maxlength="64" placeholder="Мой крутой сервер" value="${esc(serverName)}" required>
              </label>
              <div class="srv-fld-hint">На сервере сразу появятся общий чат и голосовой канал.</div>
            </form>
            <div class="srv-modal-foot">
              <button type="button" class="btn sec" data-close="1">Отмена</button>
              <button type="submit" form="srv-create-form" class="btn" id="srv-create-btn">Создать</button>
            </div>
          ` : `
            <div class="srv-modal-body">
              <label class="srv-fld">
                <span class="srv-fld-label">Код или ссылка приглашения</span>
                <input type="text" id="srv-inv-in" placeholder="Вставьте ссылку или код" value="${esc(inviteInput)}" spellcheck="false">
              </label>
              <div id="srv-inv-preview-slot">${renderInvitePreviewHtml()}</div>
            </div>
            <div class="srv-modal-foot">
              <button type="button" class="btn sec" data-close="1">Отмена</button>
              <button type="button" class="btn green" id="srv-join-btn" ${previewData?.server ? '' : 'disabled'}>Присоединиться</button>
            </div>
          `}
        </div>`;

      bg.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => (b.onclick = () => closeModal()));
      bg.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => {
        b.onclick = () => {
          tab = b.dataset.tab as 'create' | 'join';
          render();
        };
      });

      if (tab === 'create') {
        const nameIn = bg.querySelector<HTMLInputElement>('#srv-name-in')!;
        nameIn.focus();
        nameIn.oninput = () => {
          serverName = nameIn.value;
          const prev = bg.querySelector<HTMLElement>('.srv-icon-preview span');
          if (prev) prev.textContent = monogram(serverName || 'SV');
        };
        const fileIn = bg.querySelector<HTMLInputElement>('#srv-icon-file')!;
        fileIn.onchange = async () => {
          const f = fileIn.files?.[0];
          if (!f) return;
          try {
            iconDataUrl = await resizeImageToDataUrl(f, 128, 128);
            render();
          } catch (err) {
            opts.toast((err as Error).message);
          }
        };
        bg.querySelector<HTMLElement>('#srv-icon-clear')?.addEventListener('click', () => {
          iconDataUrl = null;
          render();
        });
        const form = bg.querySelector<HTMLFormElement>('#srv-create-form')!;
        form.onsubmit = async (e) => {
          e.preventDefault();
          const name = nameIn.value.trim();
          if (!name) return;
          const btn = bg.querySelector<HTMLButtonElement>('#srv-create-btn')!;
          btn.disabled = true;
          try {
            const res = await req<{ server: any }>('POST', '/api/servers', {
              name,
              language: 'ru',
              icon: iconDataUrl || undefined,
            });
            const created = normalizeServer(res.server);
            if (!getServer(created.id)) servers.push(created);
            closeModal();
            await selectServer(created.id);
            opts.toast(`Сервер «${created.name}» создан`);
          } catch (err) {
            btn.disabled = false;
            opts.toast(`Ошибка создания: ${(err as Error).message}`);
          }
        };
      } else {
        const invIn = bg.querySelector<HTMLInputElement>('#srv-inv-in')!;
        invIn.focus();
        invIn.oninput = () => {
          inviteInput = invIn.value;
          window.clearTimeout(previewTimer);
          previewData = null;
          previewErr = '';
          updatePreviewSlot();
          const code = extractInviteCode(inviteInput);
          if (!code) return;
          previewTimer = window.setTimeout(async () => {
            try {
              const res = await req<{ invite: ServerInvite; server?: Partial<Server> }>('GET', `/api/invites/${encodeURIComponent(code)}`);
              if (activeModalEl !== bg || code !== extractInviteCode(inviteInput)) return;
              previewData = res;
              previewErr = '';
            } catch (err) {
              if (activeModalEl !== bg || code !== extractInviteCode(inviteInput)) return;
              previewData = null;
              previewErr = (err as Error).message || 'Приглашение не найдено или истекло';
            }
            updatePreviewSlot();
          }, 260);
        };

        const joinBtn = bg.querySelector<HTMLButtonElement>('#srv-join-btn')!;
        invIn.onkeydown = e => {
          if (e.key === 'Enter' && !e.isComposing && !joinBtn.disabled) joinBtn.click();
        };
        joinBtn.onclick = async () => {
          const code = extractInviteCode(inviteInput);
          if (!code) return;
          joinBtn.disabled = invIn.disabled = true;
          try {
            const res = await req<{ ok: boolean; server?: any }>('POST', `/api/invites/${encodeURIComponent(code)}/join`, {});
            await loadServers();
            closeModal();
            if (res.server?.id) {
              await selectServer(String(res.server.id));
              opts.toast(`Вы присоединились к «${res.server.name || 'серверу'}»`);
            } else {
              opts.toast('Вы присоединились по приглашению');
            }
          } catch (err) {
            joinBtn.disabled = invIn.disabled = false;
            opts.toast(`Не удалось войти: ${(err as Error).message}`);
          }
        };
      }
    };

    const renderInvitePreviewHtml = (): string => {
      if (previewErr) return `<div class="srv-inv-err">${esc(previewErr)}</div>`;
      if (!previewData?.server) return `<div class="srv-fld-hint">Введите код приглашения, чтобы увидеть предпросмотр сервера.</div>`;
      const s = previewData.server;
      const icUrl = resolveImage(s.icon);
      return `
        <div class="srv-inv-preview">
          <div class="srv-inv-preview-ic">
            ${icUrl ? `<img src="${esc(icUrl)}" alt="">` : esc(monogram(s.name || 'S'))}
          </div>
          <div class="srv-inv-preview-info">
            <b>${esc(s.name || 'Сервер')}</b>
            <span>${typeof s.memberCount === 'number' ? `Участников: ${s.memberCount}` : 'Приглашение активно'}</span>
            ${s.description ? `<span>${esc(s.description)}</span>` : ''}
          </div>
        </div>`;
    };

    const updatePreviewSlot = () => {
      const slot = bg.querySelector<HTMLElement>('#srv-inv-preview-slot');
      if (slot) slot.innerHTML = renderInvitePreviewHtml();
      const joinBtn = bg.querySelector<HTMLButtonElement>('#srv-join-btn');
      if (joinBtn) joinBtn.disabled = !previewData?.server;
    };

    render();
  }

  /* ========================================================================
     5. Invite People Modal
     ======================================================================== */

  function openInviteModal(serverId: string): void {
    const srv = getServer(serverId);
    if (!srv) return;
    closeModal();
    bindGlobalKeys();

    let invites: ServerInvite[] = [];
    let latestCode = '';
    let maxUses = '0';
    let expiresInSec = '86400';

    const bg = document.createElement('div');
    bg.className = 'srv-modal-bg';
    document.body.appendChild(bg);
    activeModalEl = bg;
    bg.onclick = (e) => { if (e.target === bg) closeModal(); };

    const render = () => {
      bg.innerHTML = `
        <div class="srv-modal" role="dialog" aria-modal="true">
          <div class="srv-modal-head">
            <h3>Пригласить на «${esc(srv.name)}»</h3>
            <button type="button" class="ibtn" data-close="1" aria-label="Закрыть">${iconSvg('close', 20)}</button>
          </div>
          <div class="srv-modal-body">
            ${latestCode ? `
              <div class="srv-fld">
                <span class="srv-fld-label">Код приглашения</span>
                <div class="srv-inv-code-box">
                  <input type="text" readonly value="${esc(latestCode)}" id="srv-inv-latest">
                  <button type="button" class="btn sm" id="srv-inv-copy">${iconSvg('copy', 14)} Копировать</button>
                </div>
              </div>` : ''}
            <div class="grid2">
              <label class="srv-fld">
                <span class="srv-fld-label">Срок действия</span>
                <select id="srv-inv-exp">
                  <option value="1800" ${expiresInSec === '1800' ? 'selected' : ''}>30 минут</option>
                  <option value="3600" ${expiresInSec === '3600' ? 'selected' : ''}>1 час</option>
                  <option value="21600" ${expiresInSec === '21600' ? 'selected' : ''}>6 часов</option>
                  <option value="43200" ${expiresInSec === '43200' ? 'selected' : ''}>12 часов</option>
                  <option value="86400" ${expiresInSec === '86400' ? 'selected' : ''}>1 день</option>
                  <option value="604800" ${expiresInSec === '604800' ? 'selected' : ''}>7 дней</option>
                  <option value="0" ${expiresInSec === '0' ? 'selected' : ''}>Бессрочно</option>
                </select>
              </label>
              <label class="srv-fld">
                <span class="srv-fld-label">Макс. использований</span>
                <select id="srv-inv-uses">
                  <option value="0" ${maxUses === '0' ? 'selected' : ''}>Без лимита</option>
                  <option value="1" ${maxUses === '1' ? 'selected' : ''}>1 раз</option>
                  <option value="5" ${maxUses === '5' ? 'selected' : ''}>5 раз</option>
                  <option value="10" ${maxUses === '10' ? 'selected' : ''}>10 раз</option>
                  <option value="25" ${maxUses === '25' ? 'selected' : ''}>25 раз</option>
                  <option value="50" ${maxUses === '50' ? 'selected' : ''}>50 раз</option>
                  <option value="100" ${maxUses === '100' ? 'selected' : ''}>100 раз</option>
                </select>
              </label>
            </div>
            <div>
              <button type="button" class="btn" id="srv-inv-gen" style="width:100%">Создать приглашение</button>
            </div>
            <div class="srv-fld">
              <span class="srv-fld-label">Активные приглашения (${invites.length})</span>
              <div class="srv-inv-list">
                ${invites.length ? invites.map((inv) => `
                  <div class="srv-inv-row">
                    <div class="srv-inv-row-info">
                      <div class="srv-inv-row-code">${esc(inv.code)}</div>
                      <div class="srv-inv-row-meta">
                        Использовано: ${inv.uses ?? 0}${inv.maxUses ? ` / ${inv.maxUses}` : ' / ∞'}
                        ${inv.expiresAt ? ` · до ${esc(formatDate(inv.expiresAt))}` : ' · бессрочно'}
                      </div>
                    </div>
                    <button type="button" class="ibtn" data-inv-copy="${esc(inv.code)}" title="Копировать">${iconSvg('copy', 15)}</button>
                    <button type="button" class="ibtn red" data-inv-rev="${esc(inv.code)}" title="Отозвать">${iconSvg('trash', 15)}</button>
                  </div>`).join('') : `<div class="srv-fld-hint">Активных приглашений пока нет.</div>`}
              </div>
            </div>
          </div>
          <div class="srv-modal-foot">
            <button type="button" class="btn sec" data-close="1">Готово</button>
          </div>
        </div>`;

      bg.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => (b.onclick = () => closeModal()));

      const expSel = bg.querySelector<HTMLSelectElement>('#srv-inv-exp')!;
      expSel.onchange = () => { expiresInSec = expSel.value; };
      const usesSel = bg.querySelector<HTMLSelectElement>('#srv-inv-uses')!;
      usesSel.onchange = () => { maxUses = usesSel.value; };

      bg.querySelector<HTMLElement>('#srv-inv-copy')?.addEventListener('click', () => copyInvite(latestCode));

      bg.querySelector<HTMLButtonElement>('#srv-inv-gen')!.onclick = async (e) => {
        const btn = e.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        try {
          const payload: Record<string, unknown> = { serverId: srv.id };
          if (Number(maxUses) > 0) payload.maxUses = Number(maxUses);
          if (Number(expiresInSec) > 0) payload.expiresInSec = Number(expiresInSec);
          const res = await req<{ invite: ServerInvite }>('POST', '/api/invites', payload);
          latestCode = res.invite.code;
          invites = [res.invite, ...invites.filter((x) => x.code !== res.invite.code)];
          render();
          copyInvite(latestCode);
        } catch (err) {
          btn.disabled = false;
          opts.toast(`Ошибка приглашения: ${(err as Error).message}`);
        }
      };

      bg.querySelectorAll<HTMLElement>('[data-inv-copy]').forEach((b) => {
        b.onclick = () => copyInvite(b.dataset.invCopy!);
      });

      bg.querySelectorAll<HTMLElement>('[data-inv-rev]').forEach((b) => {
        b.onclick = async () => {
          const code = b.dataset.invRev!;
          try {
            await req('DELETE', `/api/invites/${encodeURIComponent(code)}`);
            invites = invites.filter((x) => x.code !== code);
            if (latestCode === code) latestCode = '';
            render();
            opts.toast('Приглашение отозвано');
          } catch (err) {
            opts.toast(`Ошибка отзыва: ${(err as Error).message}`);
          }
        };
      });
    };

    const copyInvite = (code: string) => {
      if (!navigator.clipboard?.writeText) return opts.toast('Скопируйте код из поля приглашения.');
      navigator.clipboard.writeText(code).then(
        () => opts.toast(`Код приглашения ${code} скопирован`),
        () => opts.toast('Не удалось скопировать код'),
      );
    };

    render();
    req<{ invites: ServerInvite[] }>('GET', `/api/invites?serverId=${encodeURIComponent(srv.id)}`)
      .then((res) => {
        invites = res.invites || [];
        if (!latestCode && invites[0]) latestCode = invites[0].code;
        if (activeModalEl === bg) render();
      })
      .catch(() => {});
  }

  /* ========================================================================
     6. Create / Edit Channel & Category Modals
     ======================================================================== */

  function openChannelModal(serverId: string, editChannel?: ServerChannel, defaultCategoryId?: string | null): void {
    const srv = getServer(serverId);
    if (!srv) return;
    closeModal();
    bindGlobalKeys();

    const isEdit = !!editChannel;
    let chType: 'text' | 'voice' = editChannel?.type || 'text';
    let chName = editChannel?.name || '';
    let chCategory = editChannel?.categoryId ?? defaultCategoryId ?? '';
    let chTopic = editChannel?.topic || '';
    let chSlowmode = editChannel?.slowmode ?? 0;

    const bg = document.createElement('div');
    bg.className = 'srv-modal-bg';
    document.body.appendChild(bg);
    activeModalEl = bg;
    bg.onclick = (e) => { if (e.target === bg) closeModal(); };

    const render = () => {
      const cats = [...srv.categories].sort((a, b) => a.position - b.position);
      bg.innerHTML = `
        <div class="srv-modal" role="dialog" aria-modal="true">
          <div class="srv-modal-head">
            <h3>${isEdit ? 'Настроить канал' : 'Создать канал'}</h3>
            <button type="button" class="ibtn" data-close="1" aria-label="Закрыть">${iconSvg('close', 20)}</button>
          </div>
          <form id="srv-ch-form" class="srv-modal-body">
            ${!isEdit ? `
              <div class="srv-fld">
                <span class="srv-fld-label">Тип канала</span>
                <div class="srv-type-grid">
                  <button type="button" class="srv-type-card ${chType === 'text' ? 'active' : ''}" data-ch-type="text">
                    ${iconSvg('hash', 22)}
                    <div><b>Текстовый</b><span>Сообщения, фото, файлы</span></div>
                  </button>
                  <button type="button" class="srv-type-card ${chType === 'voice' ? 'active' : ''}" data-ch-type="voice">
                    ${iconSvg('volume', 22)}
                    <div><b>Голосовой</b><span>Голос, экран, общение</span></div>
                  </button>
                </div>
              </div>` : ''}
            <label class="srv-fld">
              <span class="srv-fld-label">Название канала</span>
              <input type="text" id="srv-ch-name" maxlength="64" placeholder="${chType === 'text' ? 'общий-чат' : 'Голосовая'}" value="${esc(chName)}" required>
            </label>
            <label class="srv-fld">
              <span class="srv-fld-label">Категория</span>
              <select id="srv-ch-cat">
                <option value="">Без категории</option>
                ${cats.map((c) => `<option value="${esc(c.id)}" ${chCategory === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </label>
            ${chType === 'text' ? `
              <label class="srv-fld">
                <span class="srv-fld-label">Тема канала</span>
                <textarea id="srv-ch-topic" maxlength="256" placeholder="О чём этот канал…">${esc(chTopic)}</textarea>
              </label>
              <label class="srv-fld">
                <span class="srv-fld-label">Медленный режим</span>
                <select id="srv-ch-slow">
                  ${SLOWMODE_OPTIONS.map((o) => `<option value="${o.value}" ${chSlowmode === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
                </select>
              </label>` : ''}
          </form>
          <div class="srv-modal-foot">
            ${isEdit ? `<button type="button" class="btn red" id="srv-ch-del" style="margin-right:auto">Удалить</button>` : ''}
            <button type="button" class="btn sec" data-close="1">Отмена</button>
            <button type="submit" form="srv-ch-form" class="btn" id="srv-ch-save">${isEdit ? 'Сохранить' : 'Создать канал'}</button>
          </div>
        </div>`;

      bg.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => (b.onclick = () => closeModal()));
      bg.querySelectorAll<HTMLElement>('[data-ch-type]').forEach((b) => {
        b.onclick = () => {
          chType = b.dataset.chType as 'text' | 'voice';
          render();
        };
      });

      const nameIn = bg.querySelector<HTMLInputElement>('#srv-ch-name')!;
      nameIn.focus();
      nameIn.oninput = () => { chName = nameIn.value; };
      const catSel = bg.querySelector<HTMLSelectElement>('#srv-ch-cat')!;
      catSel.onchange = () => { chCategory = catSel.value; };
      const topicIn = bg.querySelector<HTMLTextAreaElement>('#srv-ch-topic');
      if (topicIn) topicIn.oninput = () => { chTopic = topicIn.value; };
      const slowSel = bg.querySelector<HTMLSelectElement>('#srv-ch-slow');
      if (slowSel) slowSel.onchange = () => { chSlowmode = Number(slowSel.value); };

      bg.querySelector<HTMLElement>('#srv-ch-del')?.addEventListener('click', async () => {
        if (!editChannel || !window.confirm(`Удалить канал «${editChannel.name}»?`)) return;
        try {
          await req('DELETE', `/api/channels/${encodeURIComponent(editChannel.id)}`);
          srv.channels = srv.channels.filter((c) => c.id !== editChannel.id);
          if (activeChannelId === editChannel.id) {
            activeChannelId = srv.channels.find((c) => c.type === 'text')?.id ?? null;
          }
          closeModal();
          refreshAllViews();
          opts.toast('Канал удалён');
        } catch (err) {
          opts.toast(`Ошибка удаления: ${(err as Error).message}`);
        }
      });

      bg.querySelector<HTMLFormElement>('#srv-ch-form')!.onsubmit = async (e) => {
        e.preventDefault();
        const name = chName.trim();
        if (!name) return;
        const saveBtn = bg.querySelector<HTMLButtonElement>('#srv-ch-save')!;
        saveBtn.disabled = true;
        try {
          if (isEdit && editChannel) {
            const res = await req<{ channel: ServerChannel }>('PATCH', `/api/channels/${encodeURIComponent(editChannel.id)}`, {
              name,
              categoryId: chCategory || null,
              topic: chType === 'text' ? chTopic.trim() : undefined,
              slowmode: chType === 'text' ? chSlowmode : undefined,
            });
            Object.assign(editChannel, res.channel);
            opts.toast('Канал обновлён');
          } else {
            const res = await req<{ channel: ServerChannel }>('POST', `/api/servers/${encodeURIComponent(srv.id)}/channels`, {
              name,
              type: chType,
              categoryId: chCategory || null,
              topic: chType === 'text' && chTopic.trim() ? chTopic.trim() : undefined,
              slowmode: chType === 'text' ? chSlowmode : 0,
            });
            if (!srv.channels.some((c) => c.id === res.channel.id)) {
              srv.channels.push(res.channel);
            }
            opts.toast(`Канал «${res.channel.name}» создан`);
          }
          closeModal();
          refreshAllViews();
        } catch (err) {
          saveBtn.disabled = false;
          opts.toast(`Ошибка: ${(err as Error).message}`);
        }
      };
    };

    render();
  }

  function openCategoryModal(serverId: string, editCategory?: ServerCategory): void {
    const srv = getServer(serverId);
    if (!srv) return;
    closeModal();
    bindGlobalKeys();

    const isEdit = !!editCategory;
    const bg = document.createElement('div');
    bg.className = 'srv-modal-bg';
    document.body.appendChild(bg);
    activeModalEl = bg;
    bg.onclick = (e) => { if (e.target === bg) closeModal(); };

    bg.innerHTML = `
      <div class="srv-modal" role="dialog" aria-modal="true">
        <div class="srv-modal-head">
          <h3>${isEdit ? 'Редактировать категорию' : 'Создать категорию'}</h3>
          <button type="button" class="ibtn" data-close="1" aria-label="Закрыть">${iconSvg('close', 20)}</button>
        </div>
        <form id="srv-cat-form" class="srv-modal-body">
          <label class="srv-fld">
            <span class="srv-fld-label">Название категории</span>
            <input type="text" id="srv-cat-name" maxlength="64" placeholder="Например: Игры" value="${esc(editCategory?.name || '')}" required>
          </label>
        </form>
        <div class="srv-modal-foot">
          ${isEdit ? `<button type="button" class="btn red" id="srv-cat-del" style="margin-right:auto">Удалить</button>` : ''}
          <button type="button" class="btn sec" data-close="1">Отмена</button>
          <button type="submit" form="srv-cat-form" class="btn" id="srv-cat-save">${isEdit ? 'Сохранить' : 'Создать'}</button>
        </div>
      </div>`;

    bg.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => (b.onclick = () => closeModal()));
    const nameIn = bg.querySelector<HTMLInputElement>('#srv-cat-name')!;
    nameIn.focus();

    bg.querySelector<HTMLElement>('#srv-cat-del')?.addEventListener('click', async () => {
      if (!editCategory || !window.confirm(`Удалить категорию «${editCategory.name}»?`)) return;
      try {
        await req('DELETE', `/api/categories/${encodeURIComponent(editCategory.id)}`);
        srv.categories = srv.categories.filter((c) => c.id !== editCategory.id);
        srv.channels.forEach((ch) => { if (ch.categoryId === editCategory.id) ch.categoryId = null; });
        closeModal();
        refreshAllViews();
        opts.toast('Категория удалена');
      } catch (err) {
        opts.toast(`Ошибка: ${(err as Error).message}`);
      }
    });

    bg.querySelector<HTMLFormElement>('#srv-cat-form')!.onsubmit = async (e) => {
      e.preventDefault();
      const name = nameIn.value.trim();
      if (!name) return;
      const btn = bg.querySelector<HTMLButtonElement>('#srv-cat-save')!;
      btn.disabled = true;
      try {
        if (isEdit && editCategory) {
          const res = await req<{ category: ServerCategory }>('PATCH', `/api/categories/${encodeURIComponent(editCategory.id)}`, { name });
          Object.assign(editCategory, res.category);
          opts.toast('Категория обновлена');
        } else {
          const res = await req<{ category: ServerCategory }>('POST', `/api/servers/${encodeURIComponent(srv.id)}/categories`, { name });
          if (!srv.categories.some((c) => c.id === res.category.id)) {
            srv.categories.push(res.category);
          }
          opts.toast('Категория создана');
        }
        closeModal();
        refreshAllViews();
      } catch (err) {
        btn.disabled = false;
        opts.toast(`Ошибка: ${(err as Error).message}`);
      }
    };
  }

  /* ========================================================================
     7. Server Settings Modal (Tabbed Discord-Style)
     ======================================================================== */

  function openServerSettings(serverId: string, initialTab: SettingsTab = 'overview'): void {
    const srv = getServer(serverId);
    if (!srv) return;
    closeModal();
    bindGlobalKeys();

    let tab: SettingsTab = initialTab;
    let selectedRoleId: string | null = srv.roles[0]?.id ?? null;
    let memberSearch = '';
    let bans: ServerBan[] | null = null;
    let auditLogs: AuditLogEntry[] | null = null;

    // Overview draft state
    let ovName = srv.name;
    let ovDesc = srv.description || '';
    let ovIcon = srv.icon || '';
    let ovBanner = srv.banner || '';

    const me = opts.me();
    const isOwner = !!me && srv.ownerId === me.id;
    const canManageServer = can(srv.id, 'MANAGE_SERVER');
    const canManageRoles = can(srv.id, 'MANAGE_ROLES');
    const canKick = can(srv.id, 'KICK_MEMBERS');
    const canBan = can(srv.id, 'BAN_MEMBERS');

    const root = document.createElement('div');
    root.className = 'srv-settings';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    document.body.appendChild(root);
    activeModalEl = root;

    const loadTabData = async (t: SettingsTab) => {
      if (t === 'members' && !srv.members) {
        await loadMembers(srv.id);
        if (activeModalEl === root && tab === t) render();
      } else if (t === 'bans' && bans === null) {
        try {
          const res = await req<{ bans: ServerBan[] }>('GET', `/api/servers/${encodeURIComponent(srv.id)}/bans`);
          bans = res.bans || [];
        } catch {
          bans = [];
        }
        if (activeModalEl === root && tab === t) render();
      } else if (t === 'audit' && auditLogs === null) {
        try {
          const res = await req<{ logs: AuditLogEntry[] }>('GET', `/api/servers/${encodeURIComponent(srv.id)}/audit`);
          auditLogs = res.logs || [];
        } catch {
          auditLogs = [];
        }
        if (activeModalEl === root && tab === t) render();
      }
    };

    const renderOverviewTab = (): string => {
      const iconPreview = resolveImage(ovIcon);
      const bannerPreview = resolveImage(ovBanner);
      return `
        <h2>Обзор сервера</h2>
        <div class="srv-modal-body" style="padding:0">
          <div class="srv-icon-pick">
            <label class="srv-icon-preview" title="Изменить иконку">
              ${iconPreview ? `<img src="${esc(iconPreview)}" alt="">` : `<span>${esc(monogram(ovName || 'S'))}</span>`}
              <input type="file" accept="image/*" id="ov-icon-file" hidden ${canManageServer ? '' : 'disabled'}>
            </label>
            <div class="srv-icon-acts">
              <div class="srv-fld-label">Иконка сервера</div>
              <div class="srv-icon-btns">
                ${canManageServer ? `<label class="btn sm sec" for="ov-icon-file" style="cursor:pointer">Загрузить иконку</label>` : ''}
                ${canManageServer && ovIcon ? `<button type="button" class="btn sm sec" id="ov-icon-clear">Убрать</button>` : ''}
              </div>
            </div>
          </div>

          <div class="srv-fld">
            <span class="srv-fld-label">Баннер сервера</span>
            <label class="srv-banner-preview" style="${bannerPreview ? `background-image:url('${esc(bannerPreview)}')` : ''}">
              ${bannerPreview ? '' : 'Нажмите, чтобы загрузить баннер (512×180)'}
              <input type="file" accept="image/*" id="ov-banner-file" hidden ${canManageServer ? '' : 'disabled'}>
            </label>
            ${canManageServer && ovBanner ? `<div><button type="button" class="btn sm sec" id="ov-banner-clear">Убрать баннер</button></div>` : ''}
          </div>

          <label class="srv-fld">
            <span class="srv-fld-label">Название сервера</span>
            <input type="text" id="ov-name" maxlength="64" value="${esc(ovName)}" ${canManageServer ? '' : 'disabled'}>
          </label>

          <label class="srv-fld">
            <span class="srv-fld-label">Описание</span>
            <textarea id="ov-desc" maxlength="500" placeholder="Расскажите о сервере…" ${canManageServer ? '' : 'disabled'}>${esc(ovDesc)}</textarea>
          </label>

          ${canManageServer ? `<div><button type="button" class="btn" id="ov-save">Сохранить изменения</button></div>` : ''}

          ${isOwner ? `
            <div class="srv-danger-zone">
              <div>
                <b>Удалить сервер</b>
                <span>Это действие необратимо. Все каналы, роли и сообщения будут удалены.</span>
              </div>
              <button type="button" class="btn red" id="ov-delete">Удалить сервер</button>
            </div>` : ''}
        </div>`;
    };

    const renderRolesTab = (): string => {
      const sortedRoles = [...srv.roles].sort((a, b) => b.position - a.position);
      if (!selectedRoleId || !sortedRoles.some((r) => r.id === selectedRoleId)) {
        selectedRoleId = sortedRoles[0]?.id ?? null;
      }
      const cur = sortedRoles.find((r) => r.id === selectedRoleId) ?? null;

      return `
        <h2>Роли (${sortedRoles.length})</h2>
        <div class="srv-roles-layout">
          <div class="srv-roles-list">
            ${canManageRoles ? `<button type="button" class="btn sm" id="role-create" style="margin-bottom:6px">${iconSvg('plus', 15)} Создать роль</button>` : ''}
            ${sortedRoles.map((r) => `
              <button type="button" class="srv-role-item ${r.id === selectedRoleId ? 'active' : ''}" data-role-sel="${esc(r.id)}">
                <span class="srv-mem-dot" style="background:${esc(r.color || '#99aab5')}"></span>
                <span class="srv-role-item-name">${esc(r.name)}</span>
              </button>`).join('')}
          </div>
          ${cur ? `
            <div class="srv-role-editor">
              <label class="srv-fld">
                <span class="srv-fld-label">Название роли</span>
                <input type="text" id="role-name" maxlength="48" value="${esc(cur.name)}" ${!canManageRoles || cur.isDefault || cur.name === '@everyone' ? 'disabled' : ''}>
              </label>

              <div class="srv-fld">
                <span class="srv-fld-label">Цвет роли</span>
                <div class="srv-color-row">
                  ${ROLE_SWATCHES.map((c) => `
                    <button type="button" class="srv-swatch ${(cur.color || '').toLowerCase() === c ? 'active' : ''}"
                            style="background:${c}" data-role-swatch="${c}" ${canManageRoles ? '' : 'disabled'}></button>`).join('')}
                  <input type="color" class="srv-color-native" id="role-color" value="${esc(cur.color || '#99aab5')}" ${canManageRoles ? '' : 'disabled'}>
                </div>
              </div>

              <label class="switch-row">
                <div>
                  <b>Отображать участников отдельно</b>
                  <span>Участники с этой ролью будут выделены в отдельную группу в списке справа.</span>
                </div>
                <input type="checkbox" class="switch" id="role-hoist" ${cur.hoist ? 'checked' : ''} ${!canManageRoles || cur.isDefault || cur.name === '@everyone' ? 'disabled' : ''}>
              </label>

              <div class="srv-fld">
                <span class="srv-fld-label">Права доступа</span>
                <div class="srv-perm-list">
                  ${PERM_DEFS.map((p) => {
                    const bit = PERMS[p.key];
                    const checked = (cur.permissions & bit) === bit;
                    return `
                      <label class="srv-perm-row">
                        <div class="srv-perm-info">
                          <b>${esc(p.label)}</b>
                          <span>${esc(p.desc)}</span>
                        </div>
                        <input type="checkbox" class="switch" data-role-perm="${p.key}" ${checked ? 'checked' : ''} ${canManageRoles ? '' : 'disabled'}>
                      </label>`;
                  }).join('')}
                </div>
              </div>

              ${canManageRoles ? `
                <div class="row" style="justify-content:space-between;margin-top:4px">
                  ${!(cur.isDefault || cur.name === '@everyone') ? `<button type="button" class="btn red sm" id="role-del">Удалить роль</button>` : '<span></span>'}
                  <button type="button" class="btn" id="role-save">Сохранить роль</button>
                </div>` : ''}
            </div>` : `<div class="srv-empty">Нет ролей</div>`}
        </div>`;
    };

    const renderMembersTab = (): string => {
      const members = (srv.members || []).filter((m) => {
        if (!memberSearch) return true;
        const q = memberSearch.toLowerCase();
        return displayNameOf(m).toLowerCase().includes(q) || m.username.toLowerCase().includes(q);
      });
      const assignable = srv.roles
        .filter((r) => !r.isDefault && r.name !== '@everyone')
        .sort((a, b) => b.position - a.position);

      return `
        <h2>Участники (${srv.members?.length ?? 0})</h2>
        <div class="srv-fld">
          <input type="search" id="set-mem-search" placeholder="Поиск участников по имени или нику…" value="${esc(memberSearch)}">
        </div>
        <div class="srv-set-list">
          ${members.length ? members.map((m) => {
            const uid = memberIdOf(m);
            const name = displayNameOf(m);
            const avUrl = m.avatar ? resolveImage(m.avatar) : '';
            const roleSet = new Set(m.roleIds || []);
            const hasRoles = assignable.filter((r) => roleSet.has(r.id));
            const availRoles = assignable.filter((r) => !roleSet.has(r.id));
            const isTargetOwner = uid === srv.ownerId;
            const isSelf = uid === me?.id;
            return `
              <div class="srv-set-member">
                <div class="srv-set-member-id">
                  <span class="srv-mem-av" style="background:${avColor(uid)}">
                    ${avUrl ? `<img src="${esc(avUrl)}" alt="">` : esc(([...name][0] || '?').toUpperCase())}
                  </span>
                  <div>
                    <b>${esc(name)} ${isTargetOwner ? `<span class="srv-crown">${iconSvg('crown', 13)}</span>` : ''}</b>
                    <small>@${esc(m.username)}</small>
                  </div>
                </div>
                <div class="srv-role-chips">
                  ${hasRoles.map((r) => `
                    <span class="srv-role-chip">
                      <span class="srv-mem-dot" style="background:${esc(r.color || '#99aab5')}"></span>
                      <span>${esc(r.name)}</span>
                      ${canManageRoles ? `<button type="button" data-mrole-rm="${uid}:${esc(r.id)}" title="Убрать роль">×</button>` : ''}
                    </span>`).join('')}
                  ${canManageRoles && availRoles.length ? `
                    <select class="srv-role-add-sel" data-mrole-add="${uid}">
                      <option value="">+ Роль</option>
                      ${availRoles.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}
                    </select>` : ''}
                </div>
                <div class="row">
                  ${canKick && !isTargetOwner && !isSelf ? `<button type="button" class="btn sm sec" data-set-kick="${uid}">Выгнать</button>` : ''}
                  ${canBan && !isTargetOwner && !isSelf ? `<button type="button" class="btn sm red" data-set-ban="${uid}">Бан</button>` : ''}
                </div>
              </div>`;
          }).join('') : `<div class="srv-empty">Участники не найдены</div>`}
        </div>`;
    };

    const renderBansTab = (): string => {
      if (bans === null) return `<h2>Блокировки</h2><div class="srv-empty">Загрузка списка блокировок…</div>`;
      return `
        <h2>Блокировки (${bans.length})</h2>
        <div class="srv-set-list">
          ${bans.length ? bans.map((b) => `
            <div class="srv-set-member">
              <div class="srv-set-member-id" style="flex:1">
                <span class="srv-mem-av" style="background:${avColor(b.userId)}">
                  ${b.avatar ? `<img src="${esc(resolveImage(b.avatar))}" alt="">` : esc(([...(b.display || b.username || '?')][0] || '?').toUpperCase())}
                </span>
                <div>
                  <b>${esc(b.display || b.username || `Участник ${b.userId}`)}</b>
                  <small>${b.reason ? `Причина: ${esc(b.reason)}` : 'Причина не указана'}</small>
                </div>
              </div>
              ${canBan ? `<button type="button" class="btn sm sec" data-unban="${b.userId}">Разбанить</button>` : ''}
            </div>`).join('') : `<div class="srv-empty">Нет заблокированных участников</div>`}
        </div>`;
    };

    const renderAuditTab = (): string => {
      if (auditLogs === null) return `<h2>Журнал действий</h2><div class="srv-empty">Загрузка журнала…</div>`;
      return `
        <h2>Журнал действий</h2>
        <div class="srv-set-list">
          ${auditLogs.length ? auditLogs.map((l) => {
            const actorLabel = l.actorName || ((l.actor ?? l.actorId) ? `Участник ${l.actor ?? l.actorId}` : 'Система');
            const details = l.details && typeof l.details === 'object' ? l.details : {};
            const target = srv.members?.find(m => memberIdOf(m) === Number(l.target));
            const targetLabel = l.targetName || String(details.name || (target ? displayNameOf(target) :
              l.action.startsWith('member_') ? 'Участник ' + (l.target || '') : ''));
            const detailsStr = details.reason ? String(details.reason) : details.topic ? String(details.topic) : '';
            return `
            <div class="srv-audit-row">
              <div class="srv-audit-main">
                <b>${esc(actorLabel)}</b>
                <span class="srv-audit-action">${esc(auditLabels[l.action] || 'Изменение сервера')}</span>
                ${targetLabel ? `<b>${esc(targetLabel)}</b>` : ''}
                ${detailsStr ? `<div class="srv-fld-hint">${esc(detailsStr)}</div>` : ''}
              </div>
              <span class="srv-audit-time">${esc(formatDate(l.created ?? l.createdAt))}</span>
            </div>`;
          }).join('') : `<div class="srv-empty">Записей в журнале пока нет</div>`}
        </div>`;
    };

    const render = () => {
      const bodyHtml = tab === 'overview' ? renderOverviewTab()
        : tab === 'roles' ? renderRolesTab()
        : tab === 'members' ? renderMembersTab()
        : tab === 'bans' ? renderBansTab()
        : renderAuditTab();

      root.innerHTML = `
        <nav class="srv-set-nav">
          <div class="srv-set-title">${esc(srv.name)}</div>
          <select class="srv-section" aria-label="Раздел настроек сервера">
            ${settingsSections.map(([id, title]) => `<option value="${id}" ${tab === id ? 'selected' : ''}>${title}</option>`).join('')}
          </select>
          ${settingsSections.map(([id, title]) => `<button type="button" class="srv-set-tab ${tab === id ? 'active' : ''}" data-stab="${id}" aria-current="${tab === id ? 'page' : 'false'}">${title}</button>`).join('')}
        </nav>
        <div class="srv-set-main">
          <div class="srv-set-content">${bodyHtml}</div>
          <button type="button" class="srv-set-close" data-sclose="1" aria-label="Закрыть настройки">
            <span class="srv-set-close-circle">${iconSvg('close', 18)}</span>
            <span>ESC</span>
          </button>
        </div>`;

      root.querySelector<HTMLElement>('[data-sclose]')!.onclick = () => closeModal();
      const section = root.querySelector<HTMLSelectElement>('.srv-section')!;
      section.onchange = () => {
        tab = section.value as SettingsTab;
        render();
        root.querySelector<HTMLSelectElement>('.srv-section')?.focus({ preventScroll: true });
        void loadTabData(tab);
      };
      root.querySelectorAll<HTMLElement>('[data-stab]').forEach((b) => {
        b.onclick = () => {
          tab = b.dataset.stab as SettingsTab;
          render();
          void loadTabData(tab);
        };
      });

      const doDeleteServer = async () => {
        if (!window.confirm(`Удалить сервер «${srv.name}» навсегда?`)) return;
        try {
          await req('DELETE', `/api/servers/${encodeURIComponent(srv.id)}`);
          servers = servers.filter((s) => s.id !== srv.id);
          closeModal();
          if (activeServerId === srv.id) selectHome();
          else refreshAllViews();
          opts.toast(`Сервер «${srv.name}» удалён`);
        } catch (err) {
          opts.toast(`Ошибка удаления: ${(err as Error).message}`);
        }
      };

      if (tab === 'overview') {
        const nameIn = root.querySelector<HTMLInputElement>('#ov-name')!;
        nameIn.oninput = () => { ovName = nameIn.value; };
        const descIn = root.querySelector<HTMLTextAreaElement>('#ov-desc')!;
        descIn.oninput = () => { ovDesc = descIn.value; };
        root.querySelector<HTMLInputElement>('#ov-icon-file')?.addEventListener('change', async (e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          if (!f) return;
          try { ovIcon = await resizeImageToDataUrl(f, 128, 128); render(); }
          catch (err) { opts.toast((err as Error).message); }
        });
        root.querySelector<HTMLElement>('#ov-icon-clear')?.addEventListener('click', () => { ovIcon = ''; render(); });
        root.querySelector<HTMLInputElement>('#ov-banner-file')?.addEventListener('change', async (e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          if (!f) return;
          try { ovBanner = await resizeImageToDataUrl(f, 512, 180); render(); }
          catch (err) { opts.toast((err as Error).message); }
        });
        root.querySelector<HTMLElement>('#ov-banner-clear')?.addEventListener('click', () => { ovBanner = ''; render(); });
        root.querySelector<HTMLButtonElement>('#ov-save')?.addEventListener('click', async (e) => {
          const btn = e.currentTarget as HTMLButtonElement;
          btn.disabled = true;
          try {
            const res = await req<{ server: any }>('PATCH', `/api/servers/${encodeURIComponent(srv.id)}`, {
              name: ovName.trim() || srv.name,
              description: ovDesc.trim(),
              icon: ovIcon || null,
              banner: ovBanner || null,
            });
            srv.name = res.server.name ?? ovName.trim();
            srv.description = res.server.description ?? ovDesc.trim();
            srv.icon = res.server.icon ?? (ovIcon || null);
            srv.banner = res.server.banner ?? (ovBanner || null);
            // Reuse the compact URLs on later saves instead of uploading the same image again.
            ovIcon = srv.icon || '';
            ovBanner = srv.banner || '';
            ovName = srv.name;
            ovDesc = srv.description || '';
            refreshAllViews();
            opts.toast('Настройки сервера сохранены');
            render();
          } catch (err) {
            btn.disabled = false;
            opts.toast(`Ошибка сохранения: ${(err as Error).message}`);
          }
        });
        root.querySelector<HTMLElement>('#ov-delete')?.addEventListener('click', () => { void doDeleteServer(); });
      } else if (tab === 'roles') {
        root.querySelectorAll<HTMLElement>('[data-role-sel]').forEach((b) => {
          b.onclick = () => { selectedRoleId = b.dataset.roleSel!; render(); };
        });
        root.querySelector<HTMLElement>('#role-create')?.addEventListener('click', async () => {
          try {
            const res = await req<{ role: ServerRole }>('POST', `/api/servers/${encodeURIComponent(srv.id)}/roles`, {
              name: 'Новая роль',
              color: '#5865f2',
              permissions: PERMS.SEND_MESSAGES | PERMS.CREATE_INVITE,
              hoist: false,
            });
            if (!srv.roles.some(r => r.id === res.role.id)) srv.roles.push(res.role);
            selectedRoleId = res.role.id;
            refreshAllViews();
            render();
            opts.toast('Роль создана');
          } catch (err) {
            opts.toast(`Ошибка создания роли: ${(err as Error).message}`);
          }
        });

        const cur = srv.roles.find((r) => r.id === selectedRoleId);
        if (cur && canManageRoles) {
          const colorIn = root.querySelector<HTMLInputElement>('#role-color')!;
          root.querySelectorAll<HTMLElement>('[data-role-swatch]').forEach((sw) => {
            sw.onclick = () => {
              colorIn.value = sw.dataset.roleSwatch!;
              root.querySelectorAll('.srv-swatch').forEach((x) => x.classList.remove('active'));
              sw.classList.add('active');
            };
          });
          root.querySelector<HTMLElement>('#role-del')?.addEventListener('click', async () => {
            if (!window.confirm(`Удалить роль «${cur.name}»?`)) return;
            try {
              await req('DELETE', `/api/servers/${encodeURIComponent(srv.id)}/roles/${encodeURIComponent(cur.id)}`);
              srv.roles = srv.roles.filter((r) => r.id !== cur.id);
              selectedRoleId = srv.roles[0]?.id ?? null;
              refreshAllViews();
              render();
              opts.toast('Роль удалена');
            } catch (err) {
              opts.toast(`Ошибка удаления роли: ${(err as Error).message}`);
            }
          });
          root.querySelector<HTMLButtonElement>('#role-save')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget as HTMLButtonElement;
            btn.disabled = true;
            const nameVal = root.querySelector<HTMLInputElement>('#role-name')!.value.trim() || cur.name;
            const hoistVal = root.querySelector<HTMLInputElement>('#role-hoist')!.checked;
            let permsMask = 0;
            root.querySelectorAll<HTMLInputElement>('[data-role-perm]').forEach((cb) => {
              if (cb.checked) permsMask |= PERMS[cb.dataset.rolePerm as PermKey];
            });
            try {
              const res = await req<{ role: ServerRole }>('PATCH', `/api/servers/${encodeURIComponent(srv.id)}/roles/${encodeURIComponent(cur.id)}`, {
                name: nameVal,
                color: colorIn.value,
                hoist: hoistVal,
                permissions: permsMask,
              });
              Object.assign(cur, res.role);
              refreshAllViews();
              render();
              opts.toast('Роль сохранена');
            } catch (err) {
              btn.disabled = false;
              opts.toast(`Ошибка сохранения роли: ${(err as Error).message}`);
            }
          });
        }
      } else if (tab === 'members') {
        const searchIn = root.querySelector<HTMLInputElement>('#set-mem-search');
        if (searchIn) {
          searchIn.oninput = () => {
            memberSearch = searchIn.value;
            render();
            const again = root.querySelector<HTMLInputElement>('#set-mem-search');
            if (again) {
              again.focus();
              again.setSelectionRange(memberSearch.length, memberSearch.length);
            }
          };
        }
        root.querySelectorAll<HTMLElement>('[data-mrole-rm]').forEach((btn) => {
          btn.onclick = async () => {
            const [uidStr, roleId] = btn.dataset.mroleRm!.split(':');
            const uid = Number(uidStr);
            const m = srv.members?.find((x) => memberIdOf(x) === uid);
            if (!m) return;
            const nextIds = (m.roleIds || []).filter((id) => id !== roleId);
            try {
              const res = await req<{ roleIds: string[] }>('POST', `/api/servers/${encodeURIComponent(srv.id)}/members/${uid}/roles`, { roleIds: nextIds });
              m.roleIds = res.roleIds || nextIds;
              refreshAllViews();
              render();
            } catch (err) {
              opts.toast(`Ошибка ролей: ${(err as Error).message}`);
            }
          };
        });
        root.querySelectorAll<HTMLSelectElement>('[data-mrole-add]').forEach((sel) => {
          sel.onchange = async () => {
            const roleId = sel.value;
            if (!roleId) return;
            const uid = Number(sel.dataset.mroleAdd);
            const m = srv.members?.find((x) => memberIdOf(x) === uid);
            if (!m) return;
            const nextIds = [...new Set([...(m.roleIds || []), roleId])];
            try {
              const res = await req<{ roleIds: string[] }>('POST', `/api/servers/${encodeURIComponent(srv.id)}/members/${uid}/roles`, { roleIds: nextIds });
              m.roleIds = res.roleIds || nextIds;
              refreshAllViews();
              render();
            } catch (err) {
              opts.toast(`Ошибка ролей: ${(err as Error).message}`);
            }
          };
        });
        root.querySelectorAll<HTMLElement>('[data-set-kick]').forEach((btn) => {
          btn.onclick = async () => {
            const uid = Number(btn.dataset.setKick);
            const m = srv.members?.find((x) => memberIdOf(x) === uid);
            await kickMember(srv, uid, m ? displayNameOf(m) : `Участник ${uid}`);
            render();
          };
        });
        root.querySelectorAll<HTMLElement>('[data-set-ban]').forEach((btn) => {
          btn.onclick = async () => {
            const uid = Number(btn.dataset.setBan);
            const m = srv.members?.find((x) => memberIdOf(x) === uid);
            await banMember(srv, uid, m ? displayNameOf(m) : `Участник ${uid}`);
            bans = null;
            render();
          };
        });
      } else if (tab === 'bans') {
        root.querySelectorAll<HTMLElement>('[data-unban]').forEach((btn) => {
          btn.onclick = async () => {
            const uid = Number(btn.dataset.unban);
            try {
              await req('DELETE', `/api/servers/${encodeURIComponent(srv.id)}/ban/${uid}`);
              bans = (bans || []).filter((b) => b.userId !== uid);
              render();
              opts.toast('Пользователь разбанен');
            } catch (err) {
              opts.toast(`Ошибка разбана: ${(err as Error).message}`);
            }
          };
        });
      }
    };

    render();
    void loadTabData(tab);
  }

  /* ========================================================================
     8. WebSocket Event Handler
     ======================================================================== */

  function handleWs(ev: Record<string, unknown>): void {
    const type = String(ev.type || '');
    switch (type) {
      case 'server_created': {
        if (ev.server) {
          const s = normalizeServer(ev.server);
          if (!getServer(s.id)) servers.push(s);
          refreshAllViews();
        }
        break;
      }
      case 'server_updated': {
        const raw = (ev.server || ev) as any;
        const srv = getServer(String(raw.id || raw.serverId || ''));
        if (srv) {
          if (raw.name !== undefined) srv.name = String(raw.name);
          if (raw.description !== undefined) srv.description = raw.description;
          if (raw.icon !== undefined) srv.icon = raw.icon;
          if (raw.banner !== undefined) srv.banner = raw.banner;
          if (Array.isArray(raw.categories)) srv.categories = normalizeServer(raw).categories;
          if (Array.isArray(raw.channels)) srv.channels = normalizeServer(raw).channels;
          if (Array.isArray(raw.roles)) srv.roles = normalizeServer(raw).roles;
          refreshAllViews();
        }
        break;
      }
      case 'server_deleted': {
        const id = String(ev.serverId || ev.id || '');
        servers = servers.filter((s) => s.id !== id);
        if (activeServerId === id) {
          closeModal();
          selectHome();
        } else {
          refreshAllViews();
        }
        break;
      }
      case 'server_member_join': {
        const id = String(ev.serverId || '');
        const srv = getServer(id);
        if (srv) {
          const member = ev.member as ServerMember | undefined;
          if (member && srv.members) {
            const uid = memberIdOf(member);
            if (!srv.members.some((m) => memberIdOf(m) === uid)) {
              srv.members.push(member);
            }
            srv.memberCount = srv.members.length;
          } else if (typeof srv.memberCount === 'number') {
            srv.memberCount += 1;
          }
          refreshAllViews();
        }
        break;
      }
      case 'server_member_leave': {
        const id = String(ev.serverId || '');
        const uid = Number(ev.userId ?? ev.user ?? 0);
        const srv = getServer(id);
        if (srv) {
          if (uid && opts.me()?.id === uid) {
            servers = servers.filter((s) => s.id !== id);
            if (activeServerId === id) selectHome();
            else refreshAllViews();
            break;
          }
          if (srv.members && uid) {
            srv.members = srv.members.filter((m) => memberIdOf(m) !== uid);
            srv.memberCount = srv.members.length;
          } else if (typeof srv.memberCount === 'number' && srv.memberCount > 0) {
            srv.memberCount -= 1;
          }
          refreshAllViews();
        }
        break;
      }
      case 'channel_created': {
        const ch = (ev.channel || ev) as any;
        const srv = getServer(String(ch.serverId || ev.serverId || ''));
        if (srv && ch.id) {
          const normalized: ServerChannel = {
            id: String(ch.id),
            serverId: srv.id,
            categoryId: ch.categoryId != null ? String(ch.categoryId) : null,
            name: String(ch.name || ''),
            type: ch.type === 'voice' ? 'voice' : 'text',
            topic: ch.topic ?? null,
            position: Number(ch.position ?? srv.channels.length),
            slowmode: Number(ch.slowmode ?? 0),
          };
          if (!srv.channels.some((c) => c.id === normalized.id)) {
            srv.channels.push(normalized);
          }
          refreshAllViews();
        }
        break;
      }
      case 'channel_updated': {
        const ch = (ev.channel || ev) as any;
        const srv = getServer(String(ch.serverId || ev.serverId || ''))
          ?? servers.find((s) => s.channels.some((c) => c.id === String(ch.id)));
        const target = srv?.channels.find((c) => c.id === String(ch.id));
        if (target) {
          if (ch.name !== undefined) target.name = String(ch.name);
          if (ch.topic !== undefined) target.topic = ch.topic;
          if (ch.categoryId !== undefined) target.categoryId = ch.categoryId ? String(ch.categoryId) : null;
          if (ch.position !== undefined) target.position = Number(ch.position);
          if (ch.slowmode !== undefined) target.slowmode = Number(ch.slowmode);
          refreshAllViews();
        }
        break;
      }
      case 'channel_deleted': {
        const chId = String(ev.channelId || ev.id || '');
        const srv = getServer(String(ev.serverId || ''))
          ?? servers.find((s) => s.channels.some((c) => c.id === chId));
        if (srv) {
          srv.channels = srv.channels.filter((c) => c.id !== chId);
          channelUnread.delete(chId);
          if (activeChannelId === chId) {
            const next = srv.channels.find((c) => c.type === 'text') ?? null;
            activeChannelId = next?.id ?? null;
            if (next) opts.onSelectChannel?.(srv, next);
            else opts.onOpenServer?.(srv);
          }
          refreshAllViews();
        }
        break;
      }
      case 'channel_message': {
        const msg = ev.msg || ev.message || ev;
        const chId = String(ev.channelId || ev.channel || (msg as any)?.channel || '');
        if (chId) {
          // The common message handler accounts for hidden, covered and scrolled chats.
          opts.onChannelMessage?.(chId, msg);
        }
        break;
      }
      case 'role_updated': {
        const srv = getServer(String(ev.serverId || ''));
        if (srv) {
          if (Array.isArray(ev.roles)) {
            srv.roles = ev.roles as ServerRole[];
          } else if (ev.role) {
            const role = ev.role as ServerRole;
            const idx = srv.roles.findIndex((r) => r.id === role.id);
            if (idx >= 0) srv.roles[idx] = role;
            else srv.roles.push(role);
          } else if (ev.deletedRoleId || (ev.action === 'deleted' && ev.roleId)) {
            const removed = String(ev.deletedRoleId ?? ev.roleId);
            srv.roles = srv.roles.filter(r => r.id !== removed);
            for (const member of srv.members || []) member.roleIds = member.roleIds?.filter(id => id !== removed);
          }
          if (ev.userId && Array.isArray(ev.roleIds) && srv.members) {
            const m = srv.members.find((x) => memberIdOf(x) === Number(ev.userId));
            if (m) m.roleIds = ev.roleIds as string[];
          }
          refreshAllViews();
        }
        break;
      }
      case 'voice_channel_state': {
        const srv = getServer(String(ev.serverId || ''))
          ?? servers.find((s) => s.channels.some((c) => c.id === String(ev.channelId || '')));
        if (srv) {
          if (Array.isArray(ev.users) && ev.channelId) {
            const chId = String(ev.channelId);
            const others = (srv.voiceStates || []).filter((v) => v.channelId !== chId);
            const updated = (ev.users as VoiceState[]).map((v) => ({ ...v, channelId: chId }));
            srv.voiceStates = [...others, ...updated];
          } else if (ev.voiceStates) {
            srv.voiceStates = normalizeVoiceStates(ev.voiceStates);
          } else if (ev.userId != null) {
            const uid = Number(ev.userId);
            const chId = ev.channelId ? String(ev.channelId) : '';
            const next = (srv.voiceStates || []).filter((v) => v.userId !== uid);
            if (chId && ev.joined !== false) {
              next.push({
                channelId: chId,
                userId: uid,
                muted: Boolean(ev.muted),
                deafened: Boolean(ev.deafened),
                speaking: Boolean(ev.speaking),
                screen: Boolean(ev.screen),
                user: ev.user as ServerUser | undefined,
              });
            }
            srv.voiceStates = next;
          }
          refreshAllViews();
        }
        break;
      }
    }
  }

  return {
    loadServers,
    loadMembers,
    updateMember,
    reset,
    getServers: () => servers,
    getServer,
    getActiveServer,
    getActiveChannel,
    getActiveServerId: () => activeServerId,
    getActiveChannelId: () => activeChannelId,
    isInServer: () => activeServerId !== null,
    selectHome,
    selectServer,
    selectChannel,
    markChannelRead,
    setUnread: (id, count) => { if (count) channelUnread.set(id, count); else channelUnread.delete(id); },
    getChannelUnread,
    getServerUnread,
    can,
    renderRailItems,
    renderSidebar,
    renderMemberList,
    renderChannelHeader,
    openCreateJoinModal,
    openInviteModal,
    openChannelModal,
    openCategoryModal,
    openServerSettings,
    closeModal,
    handleWs,
  };
}
