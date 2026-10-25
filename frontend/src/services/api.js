import axios from 'axios';
import { getAccessToken, refreshAccessToken } from '../auth';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';

const client = axios.create({ baseURL: API_BASE });

// Attach the OIDC access token to every request.
client.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// On a 401, attempt a token refresh and retry once.
let refreshing = null;
client.interceptors.response.use(
  (r) => r,
  async (err) => {
    const orig = err.config;
    if (err.response && err.response.status === 401 && !orig._retried) {
      orig._retried = true;
      try {
        refreshing = refreshing || refreshAccessToken();
        const token = await refreshing;
        refreshing = null;
        if (token) {
          orig.headers = orig.headers || {};
          orig.headers.Authorization = `Bearer ${token}`;
          return client(orig);
        }
      } catch {
        refreshing = null;
      }
    }
    return Promise.reject(err);
  }
);

export const downloadApi = {
  getAll: () => client.get('/download').then(r => r.data),
  start: (url, folder, connections, name) =>
    client.post('/download', { url, folder, connections, name }),
  cancel: (id) => client.delete(`/download/${id}`),
  retry: (id) => client.post(`/download/${id}/retry`),
  removeFromHistory: (id) => client.delete(`/download/history/${id}`),
  clearHistory: () => client.delete('/download/history'),
};

export const folderApi = {
  getTree: (folderPath) =>
    client.get('/folders', { params: { path: folderPath } }).then(r => r.data),
  list: (folderPath) =>
    client.get('/folders/list', { params: { path: folderPath } }).then(r => r.data),
  create: (folderName, parentPath) =>
    client.post('/folders', { folderName, parentPath }),
  deleteItem: (itemPath) =>
    client.delete('/folders/item', { data: { itemPath } }),
  rename: (itemPath, newName) =>
    client.post('/folders/rename', { itemPath, newName }),
  move: (sourcePath, destinationPath) =>
    client.post('/folders/move', { sourcePath, destinationPath }),
  extract: (itemPath) =>
    client.post('/folders/extract', { itemPath }),
};

// SSE endpoint. EventSource cannot set headers, so pass the token via query.
export const getEventsUrl = () => {
  const token = getAccessToken();
  return token
    ? `${API_BASE}/events?token=${encodeURIComponent(token)}`
    : `${API_BASE}/events`;
};
