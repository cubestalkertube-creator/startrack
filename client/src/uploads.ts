import type { Pending } from './delivery';
import { NetError } from './network';

// Upload bodies are streamed by the browser. Abort stalled requests instead of
// imposing a total time limit on slow, steadily progressing transfers.
export function upload<T>(
  base: string, token: string, item: Pending, dims: [number, number] | null,
  onProgress: (sent: number) => void,
): Promise<T> {
  const { file, media, duration, album, controller } = item.attachment!;
  const query = new URLSearchParams({ name: file.name, clientId: item.id });
  for (const [k, v] of Object.entries(item.chat.to)) query.set(k, String(v));
  if (item.reply) query.set('reply', String(item.reply));
  if (media) query.set('media', media);
  if (duration) query.set('duration', String(duration));
  if (album) query.set('album', album);
  if (item.text) query.set('text', item.text);
  if (dims) { query.set('w', String(dims[0])); query.set('h', String(dims[1])); }

  return new Promise((resolve, reject) => {
    if (controller?.signal.aborted) return reject(new NetError('Загрузка отменена'));
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    let timer: number;
    let stalled = false;
    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { stalled = true; abort(); }, 60000);
    };
    xhr.open('POST', base + '/api/dm/file?' + query);
    xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.responseType = 'json';
    xhr.upload.onprogress = e => { resetTimer(); onProgress(e.loaded); };
    xhr.onload = () => {
      if (xhr.status !== 200) return reject(new Error(xhr.response?.error || 'Ошибка загрузки HTTP ' + xhr.status));
      if (!xhr.response?.id) return reject(new NetError('Сервер не подтвердил загрузку'));
      resolve(xhr.response);
    };
    xhr.onerror = () => reject(new NetError('Нет связи с сервером'));
    xhr.onabort = () => reject(new NetError(stalled ? 'Загрузка прервалась' : 'Загрузка отменена'));
    xhr.onloadend = () => {
      window.clearTimeout(timer);
      controller?.signal.removeEventListener('abort', abort);
    };
    controller?.signal.addEventListener('abort', abort, { once: true });
    xhr.send(file);
    resetTimer();
  });
}
