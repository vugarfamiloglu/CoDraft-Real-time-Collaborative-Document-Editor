import { Navigate, Route, Routes } from 'react-router-dom';
import AuthGate from './components/AuthGate';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import DocumentList from './pages/DocumentList';
import DocumentEditor from './pages/DocumentEditor';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/documents" element={<AuthGate><DocumentList /></AuthGate>} />
      <Route path="/documents/:id" element={<AuthGate><DocumentEditor /></AuthGate>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
