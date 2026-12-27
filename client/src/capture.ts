import type { LocalTrack, Room, TrackPublishOptions } from 'livekit-client';

// A permission dialog can outlive a call. Only the room that requested access
// may publish the resulting tracks. The SDK takes ownership after publication.
const publishing = new WeakMap<Room, Set<LocalTrack>>();

export function stopPendingCapture(room: Room) {
  publishing.get(room)?.forEach(track => track.stop());
  publishing.delete(room);
}

export async function publishCapture(
  room: Room,
  tracks: LocalTrack[],
  isCurrent: () => boolean,
  options?: TrackPublishOptions,
) {
  if (!isCurrent()) {
    tracks.forEach(track => track.stop());
    return false;
  }
  const pending = publishing.get(room) ?? new Set<LocalTrack>();
  publishing.set(room, pending);
  for (const track of tracks) pending.add(track);
  let published = false;
  try {
    await Promise.all(tracks.map(track => room.localParticipant.publishTrack(track, options)));
    published = isCurrent();
    return published;
  } finally {
    for (const track of tracks) {
      pending.delete(track);
      if (!published) {
        track.stop();
        void room.localParticipant.unpublishTrack(track).catch(() => {});
      }
    }
  }
}
