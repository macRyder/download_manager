import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import AppShell from './components/AppShell';
import DownloadsPage from './pages/DownloadsPage';
import FilesPage from './pages/FilesPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/downloads" replace />} />
          <Route path="downloads" element={<DownloadsPage />} />
          <Route path="files" element={<FilesPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
