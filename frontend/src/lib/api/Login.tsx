import apiClient from '@/lib/api/Client';

export const login = async (userCode: string, password: string) => {
  const response = await apiClient.post('/login', { userCode, password });
  return response.data;
};

