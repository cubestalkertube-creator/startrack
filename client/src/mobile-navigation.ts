// Keep one same-document history entry on phones while a conversation or
// dismissible overlay is visible. A Back gesture peels off the top layer.
// Clicking an in-app close button also consumes the entry when leaving the
// last layer, without treating the resulting popstate as a second gesture.
export function bindMobileBack(
  narrow: MediaQueryList,
  overlay: () => (() => void) | null,
  dismissPanel: () => boolean,
) {
  let returning = false;
  const app = () => document.querySelector<HTMLElement>('#root > .app');
  function sync() {
    const root = app();
    if (!root || !narrow.matches || returning) return;
    const pane = root.classList.contains('m-main');
    if (pane || overlay()) {
      if (!history.state?.mpane) history.pushState({ mpane: 1, pane }, '');
      else if (history.state.pane !== pane) history.replaceState({ mpane: 1, pane }, '');
    } else if (history.state?.mpane) {
      returning = true;
      history.back();
    }
  }
  window.addEventListener('popstate', event => {
    if (returning) {
      returning = false;
      sync();
      return;
    }
    const root = app();
    if (!root || !narrow.matches) return;
    if (event.state?.mpane) {
      if (event.state.pane) root.classList.add('m-main');
    } else {
      const close = overlay();
      if (close) close();
      else if (!dismissPanel()) root.classList.remove('m-main');
    }
    sync();
  });
  narrow.addEventListener('change', sync);
  // Observe direct children only. Typing and incoming history rows are unrelated.
  const observer = new MutationObserver(sync);
  for (const host of [document.body, document.getElementById('layer'), document.getElementById('root')]) {
    if (host) observer.observe(host, { childList: true });
  }
  return sync;
}
