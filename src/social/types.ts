export interface SocialUser {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  online: boolean;
  age?: number;
  bio?: string;
  avatarUrl?: string;
  coverUrl?: string;
  coverTheme?: string;
  verified?: boolean;
  authProvider?: string;
  banned?: boolean;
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

export interface SocialComment {
  id: string;
  authorId: string;
  parentId?: string;
  text: string;
  createdAt: number;
  author: SocialUser;
}

export interface SocialPostAuthor extends SocialUser {
  followersCount: number;
  isFollowing: boolean;
}

export interface SocialPost {
  id: string;
  authorId: string;
  kind: 'post' | 'video';
  title: string;
  text: string;
  caption: string;
  images: string[];
  videoUrl: string | null;
  thumbnailUrl: string | null;
  durationSec: number | null;
  likesCount: number;
  likedByMe: boolean;
  views: number;
  shares: number;
  commentsCount: number;
  comments: SocialComment[];
  createdAt: number;
  updatedAt: number | null;
  author: SocialPostAuthor;
}

export interface SocialProfile extends SocialUser {
  followersCount: number;
  followingCount: number;
  postsCount: number;
  isFollowing: boolean;
  isBlocked: boolean;
}

export interface SocialFollowUser extends SocialUser {
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
}

export interface SocialNotification {
  id: string;
  userId: string;
  fromUserId: string;
  type: 'like' | 'comment' | 'reply' | 'follow' | 'share' | 'dm';
  postId?: string;
  text: string;
  readAt: number | null;
  createdAt: number;
  fromUser: SocialUser | null;
}

export interface AdminReportView {
  id: string;
  reporterId: string;
  targetType: 'post' | 'user';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: number;
  resolvedAt?: number;
  reporterName: string;
  targetPostText: string | null;
  targetUserName: string | null;
  targetUserId: string | null;
}

export interface AdminUserView extends SocialUser {
  postsCount: number;
  followersCount: number;
}

export interface AdminOverviewData {
  stats: {
    usersCount: number;
    postsCount: number;
    videosCount: number;
    openReportsCount: number;
  };
  reports: AdminReportView[];
  users: AdminUserView[];
}

export type SocialPollEvent =
  | { type: 'dm:new'; message: DirectMessage; from: SocialUser }
  | { type: 'friend:request'; from: SocialUser }
  | { type: 'friend:accepted'; by: SocialUser }
  | { type: 'friend:removed'; byId: string }
  | { type: 'notification:new'; notification: SocialNotification };
