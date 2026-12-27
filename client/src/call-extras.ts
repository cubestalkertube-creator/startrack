import './call-extras.css';
import type { Room } from 'livekit-client';
import { publishCapture } from './capture';
import { ic } from './icons';

export type VoiceMode = 'vad' | 'ptt';
export type SignalLevel = 'good' | 'fair' | 'poor' | 'none';

export interface VoiceStats {
  rttMs: number | null;
  packetLossPct: number | null;
  audioBitrateKbps: number | null;
  videoBitrateKbps: number | null;
  audioCodec: string | null;
  videoCodec: string | null;
  signal: SignalLevel;
  state: string;
}

export interface CallExtrasOpts {
  getRoom: () => Room | null | undefined;
  isMuted?: () => boolean;
  isDeafened?: () => boolean;
  isServerMuted?: () => boolean;
  onMicFailure?: (error: Error) => void;
  onMissingMic?: () => boolean;
  toast?: (msg: string) => void;
  onCameraChange?: (enabled: boolean) => void;
  onPttChange?: (active: boolean) => void;
  onVoiceModeChange?: (mode: VoiceMode) => void;
}

export interface CallExtrasApi {
  // Camera
  toggleCamera: (force?: boolean) => Promise<boolean>;
  isCameraEnabled: () => boolean;
  listCameras: () => Promise<MediaDeviceInfo[]>;
  getSelectedCameraId: () => string;
  setCameraDevice: (deviceId: string) => Promise<void>;
  openCameraMenu: (anchorEl: HTMLElement) => Promise<void>;
  closeCameraMenu: () => void;

  // Push-to-Talk
  getVoiceMode: () => VoiceMode;
  setVoiceMode: (mode: VoiceMode) => Promise<void>;
  getPttKey: () => string;
  setPttKey: (code: string) => void;
  formatKeyCode: (code: string) => string;
  isPttActive: () => boolean;
  engagePtt: () => void;
  releasePtt: (immediate?: boolean) => void;
  startKeybindRecorder: (buttonEl: HTMLElement, onRecorded?: (code: string) => void) => () => void;
  renderPttSettings: (container: HTMLElement) => void;
  openPttPopover: (anchorEl: HTMLElement) => void;
  closePttPopover: () => void;

  // Connection Stats
  toggleStatsPopover: (anchorEl: HTMLElement, room?: Room | null) => void;
  closeStatsPopover: () => void;
  getConnectionStats: (room: Room) => Promise<VoiceStats>;
  renderSignalBars: (level: SignalLevel) => string;

  // Lifecycle
  syncMicForMode: () => Promise<void>;
  destroy: () => void;
}

const KEY_VOICE_MODE = 'st_voice_mode';
const KEY_PTT_KEY = 'st_ptt_key';
const KEY_CAM_DEVICE = 'st_cam_device';
const PTT_RELEASE_GRACE_MS = 120;

const IC_CAM = ic('camera', 16);
const IC_CHECK = ic('check', 15);
const IC_CLOSE = ic('close', 16);
const IC_MIC = ic('mic', 16);

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, val: string): void {
  try {
    localStorage.setItem(key, val);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return !!el.closest('[contenteditable="true"]');
}

export function formatKeyCode(code: string): string {
  if (!code) return 'V';
  if (code === 'Space') return 'Пробел';
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  const map: Record<string, string> = {
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    CapsLock: 'CapsLock',
    Tab: 'Tab',
    ShiftLeft: 'Left Shift',
    ShiftRight: 'Right Shift',
    ControlLeft: 'Left Ctrl',
    ControlRight: 'Right Ctrl',
    AltLeft: 'Left Alt',
    AltRight: 'Right Alt',
  };
  return map[code] ?? code;
}

export function renderSignalBars(level: SignalLevel): string {
  return `<span class="ce-sig ${level}" aria-label="Signal: ${level}"><i></i><i></i><i></i></span>`;
}

function positionPopover(pop: HTMLElement, anchorEl: HTMLElement) {
  const rect = anchorEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const margin = 10;

  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - popRect.width - margin));

  // Prefer opening above anchor if anchor is in the lower half of the viewport (like call controls)
  let top: number;
  if (rect.top > window.innerHeight / 2 && rect.top - popRect.height - margin >= margin) {
    top = rect.top - popRect.height - 8;
  } else {
    top = Math.min(window.innerHeight - popRect.height - margin, rect.bottom + 8);
  }
  top = Math.max(margin, top);

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

// ---------- WebRTC Stats Delta Tracking ----------
interface StatsSnapshot {
  ts: number;
  audioBytes: number;
  videoBytes: number;
  packetsLost: number;
  packetsTotal: number;
}

function computeSignal(rttMs: number | null, lossPct: number | null): SignalLevel {
  if (rttMs == null && lossPct == null) return 'none';
  const rtt = rttMs ?? 0;
  const loss = lossPct ?? 0;
  if (rtt >= 250 || loss >= 8) return 'poor';
  if (rtt >= 100 || loss >= 2) return 'fair';
  return 'good';
}

async function collectPeerReports(room: Room): Promise<RTCStatsReport[]> {
  const reports: RTCStatsReport[] = [];
  const anyRoom = room as unknown as {
    engine?: {
      pcManager?: {
        publisher?: { pc?: RTCPeerConnection };
        subscriber?: { pc?: RTCPeerConnection };
      };
    };
  };

  const pcs: RTCPeerConnection[] = [];
  const pubPc = anyRoom.engine?.pcManager?.publisher?.pc;
  const subPc = anyRoom.engine?.pcManager?.subscriber?.pc;
  if (pubPc) pcs.push(pubPc);
  if (subPc && subPc !== pubPc) pcs.push(subPc);

  if (pcs.length > 0) {
    const settled = await Promise.allSettled(pcs.map((pc) => pc.getStats()));
    for (const s of settled) {
      if (s.status === 'fulfilled') reports.push(s.value);
    }
    return reports;
  }

  // Fallback: pull stats directly from local/remote tracks via LiveKit's public getRTCStatsReport()
  const trackPromises: Array<Promise<RTCStatsReport | undefined>> = [];
  room.localParticipant.trackPublications.forEach((pub) => {
    if (pub.track) trackPromises.push(pub.track.getRTCStatsReport());
  });
  room.remoteParticipants.forEach((p) => {
    p.trackPublications.forEach((pub) => {
      if (pub.track) trackPromises.push(pub.track.getRTCStatsReport());
    });
  });
  const settled = await Promise.allSettled(trackPromises);
  for (const s of settled) {
    if (s.status === 'fulfilled' && s.value) reports.push(s.value);
  }
  return reports;
}

export function initCallExtras(opts: CallExtrasOpts): CallExtrasApi {
  const toast = opts.toast ?? (() => {});

  // Persisted settings
  let voiceMode: VoiceMode = storageGet(KEY_VOICE_MODE) === 'ptt' ? 'ptt' : 'vad';
  let pttKey: string = storageGet(KEY_PTT_KEY) || 'KeyV';
  let selectedCameraId: string = storageGet(KEY_CAM_DEVICE) || '';

  // PTT runtime state
  let pttHeld = false;
  let pttReleaseTimer = 0;
  let recordingKeybind = false;
  let pttPill: HTMLElement | null = null;

  // Popover handles
  let camPop: HTMLElement | null = null;
  let camCleanup: (() => void) | null = null;

  let pttPop: HTMLElement | null = null;
  let pttPopCleanup: (() => void) | null = null;

  let statsPop: HTMLElement | null = null;
  let statsCleanup: (() => void) | null = null;
  let statsInterval = 0;
  let lastSnapshot: StatsSnapshot | null = null;
  let rttHistory: number[] = [];

  // ---------- 1. Webcam / Camera ----------
  function isCameraEnabled(): boolean {
    const room = opts.getRoom();
    return room?.localParticipant.isCameraEnabled ?? false;
  }

  async function listCameras(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'videoinput');
    } catch {
      return [];
    }
  }

  function getSelectedCameraId(): string {
    return selectedCameraId;
  }

  async function setCameraDevice(deviceId: string): Promise<void> {
    const room = opts.getRoom();
    if (room && !await room.switchActiveDevice('videoinput', deviceId, !!deviceId)) {
      throw new Error('Не удалось переключить камеру.');
    }
    selectedCameraId = deviceId;
    storageSet(KEY_CAM_DEVICE, deviceId);
  }

  const pendingCamera = new WeakSet<Room>();
  async function toggleCamera(force?: boolean): Promise<boolean> {
    const room = opts.getRoom();
    if (!room) {
      toast('Камеру можно включить во время звонка.');
      return false;
    }
    const local = room.localParticipant;
    if (pendingCamera.has(room)) return local.isCameraEnabled;
    const next = force ?? !local.isCameraEnabled;
    const current = () => opts.getRoom() === room;
    pendingCamera.add(room);
    try {
      const camera = [...local.videoTrackPublications.values()].find(pub => pub.source === 'camera');
      if (camera?.track && !next) {
        await local.unpublishTrack(camera.track, true);
      } else if (next && !local.isCameraEnabled) {
        const tracks = await local.createTracks({ video: selectedCameraId ? { deviceId: selectedCameraId } : true, audio: false });
        await publishCapture(room, tracks, current);
      }
      if (!current()) return false;
      opts.onCameraChange?.(local.isCameraEnabled);
      return local.isCameraEnabled;
    } catch (err) {
      if (!current()) return false;
      const e = err as Error;
      if (e.name === 'NotAllowedError') {
        toast('Разрешите доступ к камере в настройках сайта или устройства.');
      } else if (e.name === 'NotFoundError') {
        toast('Камера не найдена. Выберите другое устройство.');
      } else {
        toast('Не удалось переключить камеру. ' + e.message);
      }
      return local.isCameraEnabled;
    } finally {
      pendingCamera.delete(room);
    }
  }

  function closeCameraMenu() {
    camCleanup?.();
    camCleanup = null;
    camPop?.remove();
    camPop = null;
  }

  async function openCameraMenu(anchorEl: HTMLElement): Promise<void> {
    if (camPop) {
      closeCameraMenu();
      return;
    }
    closePttPopover();
    closeStatsPopover();

    const pop = document.createElement('div');
    pop.className = 'ce-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Настройки камеры');
    pop.innerHTML = `
      <div class="ce-pop-head">
        <h4 class="ce-pop-title">${IC_CAM} Камера</h4>
        <button type="button" class="ibtn sm" data-ce-close aria-label="Закрыть">${IC_CLOSE}</button>
      </div>
      <div class="ce-pop-body">
        <div class="ce-dev-list"><div class="ce-dev-empty">Ищем камеры…</div></div>
      </div>
    `;
    document.body.append(pop);
    camPop = pop;
    positionPopover(pop, anchorEl);

    pop.querySelector('[data-ce-close]')?.addEventListener('click', closeCameraMenu);

    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.contains(t) && !anchorEl.contains(t)) closeCameraMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCameraMenu();
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onDown);
      document.addEventListener('keydown', onKey);
    }, 0);
    camCleanup = () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };

    const cams = await listCameras();
    if (camPop !== pop) return;
    const listEl = pop.querySelector<HTMLElement>('.ce-dev-list')!;
    if (!cams.length) {
      listEl.innerHTML = `<div class="ce-dev-empty">Камеры не найдены.</div>`;
    } else {
      const activeId = selectedCameraId || cams[0].deviceId;
      listEl.innerHTML = cams
        .map((c, idx) => {
          const isSel = c.deviceId === activeId;
          const label = c.label || `Камера ${idx + 1}`;
          return `<button type="button" class="ce-dev-item${isSel ? ' active' : ''}" data-ce-cam="${esc(c.deviceId)}">
            <span class="ce-dev-name">${esc(label)}</span>
            <span class="ce-dev-check">${isSel ? IC_CHECK : ''}</span>
          </button>`;
        })
        .join('');
      listEl.querySelectorAll<HTMLButtonElement>('[data-ce-cam]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.ceCam || '';
          btn.disabled = true;
          try { await setCameraDevice(id); closeCameraMenu(); }
          catch { btn.disabled = false; toast('Не удалось переключить камеру.'); }
        });
      });
    }
    positionPopover(pop, anchorEl);
  }

  // ---------- 2. Push-to-Talk (PTT) ----------
  function ensurePttPill(): HTMLElement {
    if (pttPill && document.body.contains(pttPill)) return pttPill;
    const el = document.createElement('div');
    el.className = 'ce-ptt-pill';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
    pttPill = el;
    return el;
  }

  function updatePttPill() {
    if (!pttHeld) {
      pttPill?.classList.remove('active');
      return;
    }
    const pill = ensurePttPill();
    pill.innerHTML = `<span class="ce-ptt-dot"></span><span>Микрофон включён</span><kbd class="ce-kbd">${esc(formatKeyCode(pttKey))}</kbd>`;
    pill.classList.add('active');
  }

  function canTransmitMic(): boolean {
    return !opts.isMuted?.() && !opts.isDeafened?.() && !opts.isServerMuted?.();
  }

  // Permission prompts and device changes are asynchronous. Re-evaluate the most
  // recent intent after each operation, including a key-up during microphone startup.
  const micUpdates = new WeakMap<Room, Promise<void>>();
  function syncMicForMode(): Promise<void> {
    const room = opts.getRoom();
    if (!room) return Promise.resolve();
    const wanted = () => canTransmitMic() && (voiceMode !== 'ptt' || pttHeld);
    const update = async () => {
      if (opts.getRoom() !== room) return;
      const local = room.localParticipant;
      try {
        const enable = wanted();
        if (local.isMicrophoneEnabled === enable) return;
        const setMic = async (fallback = false) => {
          if (!enable || [...local.audioTrackPublications.values()].some(pub => pub.source === 'microphone' && pub.track)) {
            await local.setMicrophoneEnabled(enable);
            return;
          }
          const tracks = await local.createTracks({ audio: fallback ? { deviceId: 'default' } : true, video: false });
          await publishCapture(room, tracks, () => opts.getRoom() === room && wanted());
        };
        try { await setMic(); }
        catch (e) {
          if (!enable || !['NotFoundError', 'OverconstrainedError'].includes((e as Error).name)
            || opts.getRoom() !== room || !wanted() || !opts.onMissingMic?.()) throw e;
          await setMic(true);
        }
        if (local.isMicrophoneEnabled && (opts.getRoom() !== room || !wanted())) {
          await local.setMicrophoneEnabled(false);
        }
      } catch (error) {
        if (opts.getRoom() === room) opts.onMicFailure?.(error as Error);
      }
    };
    const job = (micUpdates.get(room) ?? Promise.resolve()).then(update);
    micUpdates.set(room, job);
    return job;
  }

  function getVoiceMode(): VoiceMode {
    return voiceMode;
  }

  async function setVoiceMode(mode: VoiceMode): Promise<void> {
    voiceMode = mode;
    storageSet(KEY_VOICE_MODE, mode);
    if (mode === 'vad') {
      clearTimeout(pttReleaseTimer);
      pttHeld = false;
      updatePttPill();
      opts.onPttChange?.(false);
    }
    await syncMicForMode();
    opts.onVoiceModeChange?.(mode);
  }

  function getPttKey(): string {
    return pttKey;
  }

  function setPttKey(code: string): void {
    if (!code) return;
    pttKey = code;
    storageSet(KEY_PTT_KEY, code);
    if (pttHeld) updatePttPill();
  }

  function isPttActive(): boolean {
    return voiceMode === 'ptt' && pttHeld;
  }

  function engagePtt() {
    clearTimeout(pttReleaseTimer);
    if (pttHeld) return;
    if (!opts.getRoom() || !canTransmitMic()) return;
    pttHeld = true;
    updatePttPill();
    opts.onPttChange?.(true);
    void syncMicForMode();
  }

  function releasePtt(immediate = false) {
    clearTimeout(pttReleaseTimer);
    if (!pttHeld) return;
    const finish = () => {
      pttHeld = false;
      updatePttPill();
      opts.onPttChange?.(false);
      if (voiceMode === 'ptt') void syncMicForMode();
    };
    if (immediate) finish();
    else pttReleaseTimer = window.setTimeout(finish, PTT_RELEASE_GRACE_MS);
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (recordingKeybind || voiceMode !== 'ptt' || e.isComposing) return;
    if (e.code !== pttKey || isEditableTarget(e.target)) return;
    if ((e.ctrlKey || e.metaKey || e.altKey) && !/^(Control|Alt|Meta)/.test(e.code)) return;
    if (!opts.getRoom()) return;
    if (e.code === 'Space') e.preventDefault();
    if (!e.repeat) engagePtt();
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (recordingKeybind || voiceMode !== 'ptt') return;
    if (e.code !== pttKey) return;
    releasePtt(false);
  };

  const onWindowBlur = () => {
    if (pttHeld) releasePtt(true);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  function startKeybindRecorder(buttonEl: HTMLElement, onRecorded?: (code: string) => void): () => void {
    releasePtt(true);
    recordingKeybind = true;
    buttonEl.classList.add('recording');
    buttonEl.textContent = 'Нажмите клавишу…';

    const stop = () => {
      recordingKeybind = false;
      buttonEl.classList.remove('recording');
      buttonEl.innerHTML = `<kbd class="ce-kbd">${esc(formatKeyCode(pttKey))}</kbd><span>Изменить</span>`;
      window.removeEventListener('keydown', capture, true);
      window.removeEventListener('pointerdown', cancelOnOutside, true);
    };

    const capture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        stop();
        return;
      }
      setPttKey(e.code);
      stop();
      onRecorded?.(e.code);
    };

    const cancelOnOutside = (e: PointerEvent) => {
      if (!buttonEl.contains(e.target as Node)) stop();
    };

    window.addEventListener('keydown', capture, true);
    window.addEventListener('pointerdown', cancelOnOutside, true);
    return stop;
  }

  function renderPttSettings(container: HTMLElement): void {
    const draw = () => {
      container.innerHTML = `
        <div class="ce-ptt-card">
          <div class="ce-mode-group" role="radiogroup" aria-label="Режим микрофона">
            <button type="button" class="ce-mode-btn${voiceMode === 'vad' ? ' active' : ''}" data-ce-mode="vad">По голосу</button>
            <button type="button" class="ce-mode-btn${voiceMode === 'ptt' ? ' active' : ''}" data-ce-mode="ptt">По нажатию</button>
          </div>
          <div class="ce-bind-row"${voiceMode === 'ptt' ? '' : ' hidden'}>
            <span class="ce-bind-label">Клавиша разговора</span>
            <button type="button" class="ce-bind-btn" data-ce-record>
              <kbd class="ce-kbd">${esc(formatKeyCode(pttKey))}</kbd><span>Изменить</span>
            </button>
          </div>
          <div class="ce-ptt-hint">
            ${
              voiceMode === 'ptt'
                ? `Удерживайте <b>${esc(formatKeyCode(pttKey))}</b> или кнопку разговора в звонке. При наборе текста клавиша отключена.`
                : 'Микрофон передаёт ваш голос без нажатия клавиши.'
            }
          </div>
        </div>
      `;

      container.querySelectorAll<HTMLButtonElement>('[data-ce-mode]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const mode: VoiceMode = btn.dataset.ceMode === 'ptt' ? 'ptt' : 'vad';
          await setVoiceMode(mode);
          draw();
        });
      });

      const recBtn = container.querySelector<HTMLButtonElement>('[data-ce-record]');
      recBtn?.addEventListener('click', () => {
        startKeybindRecorder(recBtn, () => draw());
      });
    };
    draw();
  }

  function closePttPopover() {
    pttPopCleanup?.();
    pttPopCleanup = null;
    pttPop?.remove();
    pttPop = null;
  }

  function openPttPopover(anchorEl: HTMLElement): void {
    if (pttPop) {
      closePttPopover();
      return;
    }
    closeCameraMenu();
    closeStatsPopover();

    const pop = document.createElement('div');
    pop.className = 'ce-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Режим микрофона');
    pop.innerHTML = `
      <div class="ce-pop-head">
        <h4 class="ce-pop-title">${IC_MIC} Режим микрофона</h4>
        <button type="button" class="ibtn sm" data-ce-close aria-label="Закрыть">${IC_CLOSE}</button>
      </div>
      <div class="ce-pop-body" data-ce-ptt-host></div>
    `;
    document.body.append(pop);
    pttPop = pop;
    renderPttSettings(pop.querySelector<HTMLElement>('[data-ce-ptt-host]')!);
    positionPopover(pop, anchorEl);

    pop.querySelector('[data-ce-close]')?.addEventListener('click', closePttPopover);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!recordingKeybind && !pop.contains(t) && !anchorEl.contains(t)) closePttPopover();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!recordingKeybind && e.key === 'Escape') closePttPopover();
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onDown);
      document.addEventListener('keydown', onKey);
    }, 0);
    pttPopCleanup = () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }

  // ---------- 3. Voice Connection Stats Popover ----------
  async function getConnectionStats(room: Room): Promise<VoiceStats> {
    const reports = await collectPeerReports(room);
    const now = performance.now();

    let rttMs: number | null = null;
    let audioBytes = 0;
    let videoBytes = 0;
    let packetsLost = 0;
    let packetsTotal = 0;
    let audioCodecId = '';
    let videoCodecId = '';
    const codecs = new Map<string, string>();

    for (const report of reports) {
      report.forEach((stat: Record<string, any>) => {
        if (stat.type === 'codec' && stat.id && stat.mimeType) {
          const short = String(stat.mimeType).split('/')[1] || String(stat.mimeType);
          codecs.set(String(stat.id), short.toUpperCase());
        } else if (stat.type === 'candidate-pair' && (stat.nominated || stat.state === 'succeeded')) {
          if (typeof stat.currentRoundTripTime === 'number') {
            const ms = Math.round(stat.currentRoundTripTime * 1000);
            if (rttMs == null || ms < rttMs) rttMs = ms;
          }
        } else if (stat.type === 'remote-inbound-rtp') {
          if (rttMs == null && typeof stat.roundTripTime === 'number') {
            rttMs = Math.round(stat.roundTripTime * 1000);
          }
          if (typeof stat.packetsLost === 'number') packetsLost += Math.max(0, stat.packetsLost);
        } else if (stat.type === 'inbound-rtp' || stat.type === 'outbound-rtp') {
          const kind = stat.kind || stat.mediaType;
          const bytes = typeof stat.bytesReceived === 'number'
            ? stat.bytesReceived
            : typeof stat.bytesSent === 'number'
              ? stat.bytesSent
              : 0;
          if (kind === 'audio') {
            audioBytes += bytes;
            if (stat.codecId && !audioCodecId) audioCodecId = String(stat.codecId);
          } else if (kind === 'video') {
            videoBytes += bytes;
            if (stat.codecId && !videoCodecId) videoCodecId = String(stat.codecId);
          }
          if (typeof stat.packetsLost === 'number') packetsLost += Math.max(0, stat.packetsLost);
          if (typeof stat.packetsReceived === 'number') packetsTotal += stat.packetsReceived;
          if (typeof stat.packetsSent === 'number') packetsTotal += stat.packetsSent;
        }
      });
    }

    let audioBitrateKbps: number | null = null;
    let videoBitrateKbps: number | null = null;
    let packetLossPct: number | null = null;

    if (lastSnapshot && now > lastSnapshot.ts) {
      const dtSec = (now - lastSnapshot.ts) / 1000;
      const dAudio = Math.max(0, audioBytes - lastSnapshot.audioBytes);
      const dVideo = Math.max(0, videoBytes - lastSnapshot.videoBytes);
      audioBitrateKbps = Math.round((dAudio * 8) / dtSec / 1000);
      if (dVideo > 0 || videoBytes > 0) {
        videoBitrateKbps = Math.round((dVideo * 8) / dtSec / 1000);
      }
      const dLost = Math.max(0, packetsLost - lastSnapshot.packetsLost);
      const dTotal = Math.max(0, packetsTotal - lastSnapshot.packetsTotal);
      packetLossPct = dTotal + dLost > 0 ? Number(((dLost / (dTotal + dLost)) * 100).toFixed(1)) : 0;
    } else if (packetsTotal + packetsLost > 0) {
      packetLossPct = Number(((packetsLost / (packetsTotal + packetsLost)) * 100).toFixed(1));
    }

    lastSnapshot = { ts: now, audioBytes, videoBytes, packetsLost, packetsTotal };

    const hasVideo =
      room.localParticipant.isCameraEnabled ||
      room.localParticipant.isScreenShareEnabled ||
      Array.from(room.remoteParticipants.values()).some((p) =>
        Array.from(p.trackPublications.values()).some((pub) => pub.kind === 'video' && pub.isSubscribed)
      );

    return {
      rttMs,
      packetLossPct,
      audioBitrateKbps,
      videoBitrateKbps: hasVideo ? videoBitrateKbps : null,
      audioCodec: audioCodecId ? codecs.get(audioCodecId) ?? null : null,
      videoCodec: hasVideo && videoCodecId ? codecs.get(videoCodecId) ?? null : null,
      signal: computeSignal(rttMs, packetLossPct),
      state: String(room.state || 'connected'),
    };
  }

  function renderSparkline(samples: number[]): string {
    if (samples.length < 2) {
      return `<svg class="ce-spark-svg" viewBox="0 0 200 32" preserveAspectRatio="none"><line x1="0" y1="24" x2="200" y2="24" stroke="var(--line2)" stroke-width="1.5" stroke-dasharray="3 3"/></svg>`;
    }
    const max = Math.max(60, ...samples);
    const step = 200 / (samples.length - 1);
    const pts = samples
      .map((v, i) => {
        const x = (i * step).toFixed(1);
        const y = (30 - Math.min(28, (v / max) * 26)).toFixed(1);
        return `${x},${y}`;
      })
      .join(' ');
    const latest = samples[samples.length - 1];
    const stroke = latest >= 250 ? 'var(--red)' : latest >= 100 ? 'var(--yellow)' : 'var(--green)';
    return `<svg class="ce-spark-svg" viewBox="0 0 200 32" preserveAspectRatio="none">
      <polyline fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
    </svg>`;
  }

  function closeStatsPopover() {
    clearInterval(statsInterval);
    statsInterval = 0;
    statsCleanup?.();
    statsCleanup = null;
    statsPop?.remove();
    statsPop = null;
    lastSnapshot = null;
    rttHistory = [];
  }

  function toggleStatsPopover(anchorEl: HTMLElement, roomArg?: Room | null): void {
    if (statsPop) {
      closeStatsPopover();
      return;
    }
    closeCameraMenu();
    closePttPopover();

    const getActiveRoom = () => roomArg ?? opts.getRoom() ?? null;
    const pop = document.createElement('div');
    pop.className = 'ce-pop ce-stats-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Статистика звонка');
    pop.innerHTML = `
      <div class="ce-pop-head">
        <h4 class="ce-pop-title">Качество соединения</h4>
        <button type="button" class="ibtn sm" data-ce-close aria-label="Закрыть">${IC_CLOSE}</button>
      </div>
      <div class="ce-pop-body" data-ce-stats-body>
        <div class="ce-dev-empty">Собираем статистику…</div>
      </div>
    `;
    document.body.append(pop);
    statsPop = pop;
    positionPopover(pop, anchorEl);

    pop.querySelector('[data-ce-close]')?.addEventListener('click', closeStatsPopover);

    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.contains(t) && !anchorEl.contains(t)) closeStatsPopover();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeStatsPopover();
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onDown);
      document.addEventListener('keydown', onKey);
    }, 0);
    statsCleanup = () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };

    const refresh = async () => {
      if (statsPop !== pop) return;
      const body = pop.querySelector<HTMLElement>('[data-ce-stats-body]');
      if (!body) return;
      const r = getActiveRoom();
      if (!r) {
        body.innerHTML = `<div class="ce-dev-empty">Нет активного звонка.</div>`;
        return;
      }

      const st = await getConnectionStats(r);
      if (statsPop !== pop) return;
      if (st.rttMs != null) {
        rttHistory.push(st.rttMs);
        if (rttHistory.length > 20) rttHistory.shift();
      }

      const qualityLabel =
        st.signal === 'good'
          ? 'Хорошая связь'
          : st.signal === 'fair'
            ? 'Средняя связь'
            : st.signal === 'poor'
              ? 'Слабая связь'
              : 'Подключено';

      const codecText = [st.audioCodec, st.videoCodec].filter(Boolean).join(' / ') || '—';
      const bitrateText =
        st.audioBitrateKbps != null
          ? st.videoBitrateKbps != null
            ? `${st.audioBitrateKbps} / ${st.videoBitrateKbps} кбит/с`
            : `${st.audioBitrateKbps} кбит/с`
          : '—';

      body.innerHTML = `
        <div class="ce-stats-status">
          <div class="ce-stats-quality ${st.signal}">
            ${renderSignalBars(st.signal)}
            <span>${esc(qualityLabel)}</span>
          </div>
          <span class="ce-stats-ping-big">${st.rttMs != null ? `${st.rttMs} мс` : '—'}</span>
        </div>

        <div class="ce-stats-grid">
          <div class="ce-stat-tile">
            <span class="ce-stat-k">Задержка</span>
            <span class="ce-stat-v">${st.rttMs != null ? `${st.rttMs} мс` : '—'}</span>
          </div>
          <div class="ce-stat-tile">
            <span class="ce-stat-k">Потери пакетов</span>
            <span class="ce-stat-v">${st.packetLossPct != null ? `${st.packetLossPct}%` : '—'}</span>
          </div>
          <div class="ce-stat-tile">
            <span class="ce-stat-k">Битрейт</span>
            <span class="ce-stat-v">${esc(bitrateText)}</span>
          </div>
          <div class="ce-stat-tile">
            <span class="ce-stat-k">Кодек</span>
            <span class="ce-stat-v">${esc(codecText)}</span>
          </div>
        </div>

        <div class="ce-spark-wrap">
          <div class="ce-spark-head">
            <span>Задержка</span>
            <span>${rttHistory.length ? `${Math.min(...rttHistory)}–${Math.max(...rttHistory)} мс` : 'Измеряем…'}</span>
          </div>
          ${renderSparkline(rttHistory)}
        </div>
      `;
      positionPopover(pop, anchorEl);
    };

    void refresh();
    statsInterval = window.setInterval(() => void refresh(), 1000);
  }

  function destroy() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    clearTimeout(pttReleaseTimer);
    pttPill?.remove();
    pttPill = null;
    closeCameraMenu();
    closePttPopover();
    closeStatsPopover();
  }

  return {
    toggleCamera,
    isCameraEnabled,
    listCameras,
    getSelectedCameraId,
    setCameraDevice,
    openCameraMenu,
    closeCameraMenu,
    getVoiceMode,
    setVoiceMode,
    getPttKey,
    setPttKey,
    formatKeyCode,
    isPttActive,
    engagePtt,
    releasePtt,
    startKeybindRecorder,
    renderPttSettings,
    openPttPopover,
    closePttPopover,
    toggleStatsPopover,
    closeStatsPopover,
    getConnectionStats,
    renderSignalBars,
    syncMicForMode,
    destroy,
  };
}
