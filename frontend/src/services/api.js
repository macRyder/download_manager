import axios from 'axios';
import { endSession } from '../auth';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';

const client = axios.create({ baseURL: API_BASE });

// The session cookie is sent by the browser. A 401 means the session is over.
client.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) endSession('expired');
    return Promise.reject(err);
  }
);

/** A message to show the user for a failed request. */
export function getErrorMessage(err) {
  if (err.response?.data?.error && err.response.status !== 401) return err.response.data.error;
  if (err.response?.status === 401) return 'Your session has expired. Sign in again.';
  if (err.response) return `The server returned an error (${err.response.status}).`;
  return 'Could not reach the server. Check your connection and try again.';
}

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
  getExtractions: () => client.get('/folders/extractions').then(r => r.data),
  extract: (itemPath) =>
    client.post('/folders/extract', { itemPath }),
};

export const storageApi = {
  get: () => client.get('/storage').then(r => r.data),
};

export const EVENTS_URL = `${API_BASE}/events`;
