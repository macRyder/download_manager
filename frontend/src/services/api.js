import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';
const TOKEN_KEY = 'dm_token';

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
};
export const setToken = (token) => {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* ignore */ }
};
export const clearToken = () => {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
};

const client = axios.create({ baseURL: API_BASE });

// Attach the access token to every request.
client.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Verify the stored token against the (authenticated) API.
export const verifyToken = () => client.get('/download').then(() => true);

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
  const token = getToken();
  return token
    ? `${API_BASE}/events?token=${encodeURIComponent(token)}`
    : `${API_BASE}/events`;
};
