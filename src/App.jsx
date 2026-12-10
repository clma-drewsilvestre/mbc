import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Menu from './pages/Menu';
import Checkout from './pages/Checkout';
import OrderStatus from './pages/OrderStatus';
import Studio from './pages/Studio';
import BookingStatus from './pages/BookingStatus';
import Membership from './pages/Membership';
import MemberStatus from './pages/MemberStatus';
import StaffApp from './staff/StaffApp';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Menu />} />
        <Route path="checkout" element={<Checkout />} />
        <Route path="order/:id" element={<OrderStatus />} />
        <Route path="studio" element={<Studio />} />
        <Route path="booking/:id" element={<BookingStatus />} />
        <Route path="membership" element={<Membership />} />
        <Route path="member/:id" element={<MemberStatus />} />
      </Route>
      <Route path="staff/*" element={<StaffApp />} />
      <Route path="bar" element={<Navigate to="/staff" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
