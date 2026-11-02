import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

// The backend sets an HttpOnly authentication cookie and validates its expiry.
const apiClient = axios.create({
  baseURL,
  timeout: 60000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export default apiClient;
