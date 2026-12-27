// Keep the same person's fallback avatar recognizable in chats, servers and calls.
const colors = ['#6757c3', '#357996', '#9463c5', '#397f77', '#b25375', '#546dc2', '#a1673f', '#65718c'];

export function avColor(id: number) {
  return colors[(Number.isFinite(id) ? Math.abs(id) : 0) % colors.length];
}

export const ST_NAME = {
  online: 'В сети', idle: 'Неактивен', dnd: 'Не беспокоить', invisible: 'Невидимый', offline: 'Не в сети',
};
