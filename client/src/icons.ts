import {
  Archive, ArrowLeft, ArrowRight, Ban, Bell, Bookmark, Folder, Forward, Hash, TextSelect, BellOff, Camera, CameraOff, ChartNoAxesColumn, Check, ChevronDown,
  ChevronLeft, ChevronRight, ChevronUp, CirclePlus, CircleUserRound, Clock, Code, Copy, Crown, Download,
  Ellipsis, Eye, EyeOff, File, Gamepad2, Globe, Grid2x2, HeadphoneOff, Headphones, Image, Inbox,
  Keyboard, ListMusic, Lock, LogOut, Maximize, MessageCircle, MessagesSquare, Mic, MicOff, Minus,
  MonitorPlay, Moon, Music, Palette, Paperclip, Pause, Pencil, Phone, PhoneOff, PictureInPicture2,
  Pin, Play, Plus, Reply, RotateCw, ScreenShare, Search, Send, Settings, Shield, Signal, SkipForward,
  SlidersHorizontal, Smile, Square, Star, Sticker, Tag, Timer, Trash2, Upload, UserRoundPlus, UsersRound,
  Volume2, VolumeX, X, Minimize, type IconNode,
} from 'lucide';

// Keep the Startrack star and the solid favorite state. All other controls
// share a baseline and stroke weight, including the menus and call overlay.
export const ICON = {
  logo: Star, friends: UsersRound, addFriend: UserRoundPlus, gamepad: Gamepad2, timer: Timer,
  phone: Phone, hangup: PhoneOff, mic: Mic, micOff: MicOff, headset: Headphones, headsetOff: HeadphoneOff,
  gear: Settings, screen: ScreenShare, account: CircleUserRound, chat: MessageCircle, trash: Trash2,
  close: X, check: Check, plus: Plus, minus: Minus, signal: Signal, volume: Volume2, bell: Bell,
  play: Play, pause: Pause, stop: Square, download: Download, attach: Paperclip, file: File, music: Music,
  crown: Crown, leave: LogOut, arrowIn: ArrowRight, arrowOut: ArrowLeft, edit: Pencil, chevron: ChevronRight,
  copy: Copy, star: Star, starOutline: Star, upload: Upload, soundboard: SlidersHorizontal, youtube: MonitorPlay,
  fs: Maximize, fsExit: Minimize, pip: PictureInPicture2, chevronDown: ChevronDown, chevronUp: ChevronUp,
  more: Ellipsis, reply: Reply, eye: Eye, eyeOff: EyeOff, search: Search, clock: Clock, skip: SkipForward,
  queue: ListMusic, image: Image, shield: Shield, lock: Lock, palette: Palette, pin: Pin, thread: MessagesSquare,
  inbox: Inbox, poll: ChartNoAxesColumn, camera: Camera, cameraOff: CameraOff, bellOff: BellOff, ptt: Mic,
  tag: Tag, ban: Ban, chevronLeft: ChevronLeft, chevronRight: ChevronRight, mute: VolumeX, code: Code,
  apps: Grid2x2, send: Send, sticker: Sticker, smile: Smile, add: CirclePlus, keyboard: Keyboard, globe: Globe,
  moon: Moon, retry: RotateCw, bookmark: Bookmark, forward: Forward, select: TextSelect,
  hash: Hash, folder: Folder, archive: Archive,
} satisfies Record<string, IconNode>;

const paths = new Map<IconNode, string>();
export function ic(name: keyof typeof ICON, size = 20) {
  const node = ICON[name] ?? ICON.starOutline;
  let path = paths.get(node);
  if (!path) {
    path = node.map(([tag, attrs]) => {
      const values = Object.entries(attrs).map(([k, v]) => k + '="' + v + '"').join(' ');
      return '<' + tag + ' ' + values + '/>';
    }).join('');
    paths.set(node, path);
  }
  const fill = name === 'logo' || name === 'star' ? 'currentColor' : 'none';
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}
