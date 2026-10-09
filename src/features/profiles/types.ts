export type Profile = {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
};

/** How a profile is shown: display name when set, otherwise @handle. */
export const profileName = (profile: Profile) => profile.displayName || `@${profile.handle}`;
