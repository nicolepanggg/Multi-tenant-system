import './style/App.css'
import { Routes, Route, Navigate, Outlet } from "react-router-dom";
import { lazy, Suspense } from 'react';

const HomeView = lazy(() => import('@/views/HomeView'));
const LoginView = lazy(() => import('@/views/LoginView'));

function App() {

  return (
    <Routes>
      <Route path="/" element={<HomeView />} />
      <Route path="/login" element={<LoginView />} />
    </Routes>
  )
}

export default App
