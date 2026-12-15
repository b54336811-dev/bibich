export interface SocialUser {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  online: boolean;
}

export interface DirectMessageInvite {
  game: 'bunny' | 'horror';
  roomCode: string;
}

export interface DirectMessage {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  invite?: DirectMessageInvite;
  createdAt: number;
  readAt: number | null;
}

export interface FriendSummary extends SocialUser {
  lastMessage: DirectMessage | null;
  unreadCount: number;
}

export interface IncomingFriendRequest {
  from: SocialUser;
  createdAt: number;
}

export interface OutgoingFriendRequest {
  to: SocialUser;
  createdAt: number;
}

export interface UserSearchResult extends SocialUser {
  relation: 'none' | 'friend' | 'incoming' | 'outgoing';
}

export type SocialPollEvent =
  | { type: 'dm:new'; message: DirectMessage; from: SocialUser }
  | { type: 'friend:request'; from: SocialUser }
  | { type: 'friend:accepted'; by: SocialUser }
  | { type: 'friend:removed'; byId: string };
