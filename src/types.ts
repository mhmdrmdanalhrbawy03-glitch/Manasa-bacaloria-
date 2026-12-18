export type MainSectionKey = 'quran' | 'education' | 'games' | 'files';

export interface RolePermissions {
  canManageSections: boolean;
  canEditUI: boolean;
  canAddSurahs: boolean;
  canAddReciters: boolean;
  canManageCourses: boolean;
  canManageTeachers: boolean;
  canManageUsers: boolean;
  canAddModerators: boolean;
  canDeleteContent: boolean;
  canEditFiles: boolean;
  canManageExams: boolean;
  canGradeAppeals: boolean;
  canManageGames: boolean;
  canManageAI: boolean;
  canSendGlobalNotifications: boolean;
  canReviewReports: boolean;
  canViewAuditLogs: boolean;
  canManageBackups: boolean;
}

export const BAC_TRACKS = [
  'العلوم الرياضية أ',
  'العلوم الرياضية ب',
  'العلوم الفيزيائية',
  'علوم الحياة والأرض',
  'العلوم الاقتصادية والتدبير',
  'الآداب والعلوم الإنسانية',
  'جميع المسالك',
] as const;

export interface UserProfile {
  uid: string;
  email?: string;
  aiId: string;
  username: string;
  displayName: string;
  bacTrack?: string;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  tier: number;
  isTeacher?: boolean;
  roleName: string;
  customRoleId?: string;
  isVerified: boolean;
  isSuspended: boolean;
  points: number;
  level: number;
  studyMinutes: number;
  quranHifzCount: number;
  privacyLevel: 'public' | 'friends' | 'private';
  badges: string[];
  ownedRewards: string[];
  hasPinConfigured?: boolean;
  wirdReminderTime?: string;
  storageUsedBytes?: number;
  storageQuotaBytes?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformConfig {
  sections: Array<{
    id: string;
    key: string;
    title: string;
    subtitle: string;
    enabled: boolean;
    order: number;
    primaryColor: string;
    accentColor: string;
  }>;
  customPages: Array<{
    id: string;
    slug: string;
    title: string;
    content: string;
    sectionKey: string;
    enabled: boolean;
    createdAt: string;
  }>;
  externalLinks: Array<{
    id: string;
    title: string;
    url: string;
    category: string;
  }>;
  theme: {
    platformName: string;
    fontFamily: 'Cairo' | 'Amiri';
    quranBg: string;
    quranGold: string;
    eduBlue: string;
    eduBg: string;
    gamesAccent: string;
    filesDark: string;
  };
  aiSettings: {
    enabled: boolean;
    dailyLimitPerUser: number;
    allowInExams: boolean;
    allowVoiceTTS: boolean;
    allowTranscription: boolean;
    systemDirective: string;
  };
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    targetSection: string;
    authorName: string;
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    title: string;
    date: string;
    category: string;
    description: string;
  }>;
  maintenanceMode?: boolean;
  registrationOpen?: boolean;
}

export type BannerVariant = 'info' | 'success' | 'warning' | 'urgent';
export type BannerAudience = 'all' | 'students' | 'teachers' | 'moderators';
export type BannerTargetSection = 'all' | MainSectionKey;

export interface PlatformBanner {
  id: string;
  title: string;
  body: string;
  variant: BannerVariant;
  targetSection: BannerTargetSection;
  audience: BannerAudience;
  ctaLabel?: string;
  ctaUrl?: string;
  linkSection?: '' | MainSectionKey | 'support' | 'community';
  isPinned?: boolean;
  isActive: boolean;
  dismissible: boolean;
  expiresAt?: string;
  authorUid: string;
  authorName?: string;
  createdAt: string;
  updatedAt: string;
}

export type NotificationPriority = 'normal' | 'important' | 'urgent';

export interface NotificationItem {
  id: string;
  recipientUid?: string;
  userId?: string;
  title: string;
  body?: string;
  category?: string;
  priority?: NotificationPriority;
  linkSection?: 'all' | MainSectionKey | 'support' | 'community';
  linkTargetId?: string;
  senderName?: string;
  isRead: boolean;
  createdAt: string;
}

