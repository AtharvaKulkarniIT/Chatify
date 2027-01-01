import React from 'react';
import { Navigate, Route, Routes } from 'react-router';
import Login from './components/Login';
import ChatPage from './components/ChatPage';

const App = () => {
  return (
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
  );
}

export default App;
