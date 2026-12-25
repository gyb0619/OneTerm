import { create } from 'zustand';
import { ApiClientError, httpClient } from '../api/httpClient';
import type { UserProfileResponse } from '../types/api';

export type PendingCalendarAction =
  | 'export-poster'
  | 'quick-test'
  | 'open-conflicts'
  | null;

interface AppState {
  currentUser: UserProfileResponse | null;
  highlightedEventId: number | null;
  isRefreshingQuota: boolean;
  pendingCalendarAction: PendingCalendarAction;
  setCurrentUser: (user: UserProfileResponse | null) => void;
  setHighlightedEventId: (eventId: number | null) => void;
  setPendingCalendarAction: (action: PendingCalendarAction) => void;
  refreshCurrentUser: () => Promise<UserProfileResponse | null>;
}

export const useAppStore = create<AppState>((set) => ({
  currentUser: null,
  highlightedEventId: null,
  isRefreshingQuota: false,
  pendingCalendarAction: null,
  setCurrentUser: (user) => set({ currentUser: user }),
  setHighlightedEventId: (eventId) => set({ highlightedEventId: eventId }),
  setPendingCalendarAction: (action) => set({ pendingCalendarAction: action }),
  refreshCurrentUser: async () => {
    try {
      set({ isRefreshingQuota: true });
      const user = await httpClient.get<UserProfileResponse>('/api/auth/me');
      set({ currentUser: user });
      return user;
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        set({ currentUser: null });
      }
      return null;
    } finally {
      set({ isRefreshingQuota: false });
    }
  },
}));
