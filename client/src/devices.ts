type DeviceControls = {
  current(kind: MediaDeviceKind): string;
  change(kind: MediaDeviceKind, id: string): Promise<void>;
  volume(): number;
  noiseSuppression(): boolean;
  toast(text: string): void;
};

// Device enumeration must not request permission. Only the two explicit tests
// below capture local media. Neither test publishes anything to the call.
export function bindDevices(host: HTMLElement, opts: DeviceControls) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const mic = host.querySelector<HTMLButtonElement>('#smt')!;
  const cam = host.querySelector<HTMLButtonElement>('#sct')!;
  const video = host.querySelector<HTMLVideoElement>('#camera-preview')!;
  const bars = [...host.querySelectorAll<HTMLElement>('#meter i')];
  const devices = navigator.mediaDevices;
  const audio = new Audio();
  const selects = [
    ['audioinput', '#smic', 'Микрофон'],
    ['audiooutput', '#sout', 'Динамики'],
    ['videoinput', '#scam', 'Камера'],
  ] as const;
  let scan = 0;
  let counter = 0;
  let active = 0;
  let stream: MediaStream | null = null;
  let context: AudioContext | undefined;
  let raf = 0;
  let kindInTest: 'audioinput' | 'videoinput' | undefined;
  const supported = !!devices?.getUserMedia;

  function stop() {
    active = 0;
    kindInTest = undefined;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    cancelAnimationFrame(raf);
    void context?.close().catch(() => {});
    context = undefined;
    audio.pause();
    audio.srcObject = null;
    video.pause();
    video.srcObject = null;
    video.hidden = true;
    bars.forEach(bar => bar.classList.remove('lit'));
    mic.textContent = 'Проверка микрофона';
    cam.textContent = 'Проверка камеры';
    for (const button of [mic, cam]) {
      button.classList.remove('sec');
      button.setAttribute('aria-pressed', 'false');
    }
  }

  async function refresh() {
    const ticket = ++scan;
    let all: MediaDeviceInfo[] = [];
    try { all = await devices?.enumerateDevices() || []; } catch { /* default devices remain selectable */ }
    if (signal.aborted || scan !== ticket) return;
    for (const [kind, selector, label] of selects) {
      const el = host.querySelector<HTMLSelectElement>(selector)!;
      const choices = all.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'default');
      const current = opts.current(kind);
      const system = kind === 'audiooutput' && typeof audio.setSinkId !== 'function';
      el.replaceChildren(new Option(system ? 'Выбирает система' : 'По умолчанию', ''));
      choices.forEach((d, i) => el.add(new Option(d.label || label + ' ' + (i + 1), d.deviceId)));
      if (current && current !== 'default' && !choices.some(d => d.deviceId === current)) {
        el.add(new Option('Сохранённое устройство недоступно', current));
      }
      el.value = current === 'default' ? '' : current;
      el.disabled = system || el.options.length < 2;
    }
  }

  async function test(kind: 'audioinput' | 'videoinput') {
    stop();
    if (!supported || signal.aborted || document.hidden) return;
    const ticket = active = ++counter;
    kindInTest = kind;
    const isMic = kind === 'audioinput';
    const button = isMic ? mic : cam;
    button.textContent = 'Отменить проверку';
    button.setAttribute('aria-pressed', 'true');
    button.classList.add('sec');
    const current = opts.current(kind);
    const deviceId = current && current !== 'default' ? { exact: current } : undefined;
    const ns = opts.noiseSuppression();
    try {
      const local = await devices.getUserMedia(isMic
        ? { audio: { deviceId, echoCancellation: ns, noiseSuppression: ns, autoGainControl: ns } }
        : { video: { deviceId, width: { ideal: 640 }, height: { ideal: 360 } } });
      if (ticket !== active || signal.aborted || !host.isConnected || document.hidden) {
        local.getTracks().forEach(track => track.stop());
        return;
      }
      stream = local;
      local.getTracks().forEach(track => track.addEventListener('ended', () => {
        if (ticket === active) stop();
      }, { once: true }));
      void refresh();
      if (!isMic) {
        video.srcObject = local;
        video.hidden = false;
        await video.play();
      } else {
        audio.srcObject = local;
        audio.volume = opts.volume();
        const output = opts.current('audiooutput');
        if (output && audio.setSinkId) await audio.setSinkId(output);
        if (ticket !== active) return;
        await audio.play();
        if (ticket !== active) return;
        context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        context.createMediaStreamSource(local).connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        const tick = () => {
          if (ticket !== active) return;
          analyser.getFloatTimeDomainData(buf);
          let peak = 0;
          for (const v of buf) peak = Math.max(peak, Math.abs(v));
          const level = Math.max(0, Math.min(1, (20 * Math.log10(peak || 1e-5) + 60) / 60));
          const lit = Math.round(level * bars.length);
          bars.forEach((bar, index) => bar.classList.toggle('lit', index < lit));
          raf = requestAnimationFrame(tick);
        };
        tick();
      }
      if (ticket === active) button.textContent = 'Остановить проверку';
    } catch (err) {
      if (ticket !== active) return;
      stop();
      const name = isMic ? 'микрофону' : 'камере';
      opts.toast((err as Error).name === 'NotAllowedError'
        ? 'Разрешите доступ к ' + name + ' в настройках устройства или браузера.'
        : 'Не удалось подключиться к ' + name + '. Выберите другое устройство.');
    }
  }

  for (const [kind, selector] of selects) {
    const el = host.querySelector<HTMLSelectElement>(selector)!;
    el.addEventListener('change', async () => {
      el.disabled = true;
      const restart = kindInTest && (kindInTest === kind || (kindInTest === 'audioinput' && kind === 'audiooutput')) ? kindInTest : null;
      if (restart) stop();
      const stoppedAt = counter;
      try {
        await opts.change(kind, el.value);
        if (restart && !signal.aborted && stoppedAt === counter) void test(restart);
      } catch {
        if (!signal.aborted) opts.toast('Не удалось переключить устройство.');
      } finally {
        if (!signal.aborted) void refresh();
      }
    }, { signal });
  }
  mic.disabled = cam.disabled = !supported;
  mic.onclick = () => kindInTest === 'audioinput' ? stop() : void test('audioinput');
  cam.onclick = () => kindInTest === 'videoinput' ? stop() : void test('videoinput');
  devices?.addEventListener?.('devicechange', refresh, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); }, { signal });
  window.addEventListener('pagehide', stop, { signal });
  void refresh();
  return {
    setVolume: () => { audio.volume = opts.volume(); },
    refreshMic: () => { if (kindInTest === 'audioinput') void test('audioinput'); },
    destroy: () => { lifetime.abort(); stop(); },
  };
}
