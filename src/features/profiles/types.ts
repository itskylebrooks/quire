export type Profile = {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  /** Quire's own account (shown with an Official mark); set where the query asks for it. */
  official?: boolean;
};

/** How a profile is shown: display name when set, otherwise @handle. */
export const profileName = (profile: Profile) => profile.displayName || `@${profile.handle}`;
