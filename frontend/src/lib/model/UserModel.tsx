import apiClient from '@/lib/api/Client';

export const login = async (schoolCode: string, userCode: string, password: string) => {
  const response = await apiClient.post('/login', { schoolCode, userCode, password });
  return response.data;
};

