import { apiClient } from '../lib/api-client';
import { useAuthStore } from '../stores/auth.store';

export interface OrgUserItem {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'LAWYER' | 'ASSOCIATE' | 'STAFF';
  isActive: boolean;
}

export const usersService = {
  list: async (): Promise<OrgUserItem[]> => {
    const { isAuthenticated, user } = useAuthStore.getState();
    if (isAuthenticated) {
      try {
        return await apiClient.get<OrgUserItem[]>('/users');
      } catch {
        // Fall back to current profile offline
      }
    }
    if (user) {
      return [
        {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          isActive: user.isActive,
        },
      ];
    }
    return [];
  },
};
