export function isDevPreviewOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.startsWith('ais-dev-');
}

export function getSharedOrigin(): string {
  if (typeof window === 'undefined') return '';
  if (window.location.hostname.startsWith('ais-dev-')) {
    return window.location.origin.replace('//ais-dev-', '//ais-pre-');
  }
  return window.location.origin;
}

export function buildRoomInviteUrl(game: 'bunny' | 'horror', roomCode: string): string {
  return `${getSharedOrigin()}/?game=${game}&room=${roomCode}`;
}
