import { apiClient } from '../lib/api-client';

export interface OrgUserItem {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'LAWYER' | 'ASSOCIATE' | 'STAFF';
  isActive: boolean;
}

export const usersService = {
  list: () => apiClient.get<OrgUserItem[]>('/users'),
};
