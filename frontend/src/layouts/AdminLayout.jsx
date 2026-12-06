import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Menu, Package, ShoppingBag, Tags, UsersRound, LogOut, X, TicketPercent } from 'lucide-react';
import useAdminAuth from '../hooks/useAdminAuth';
import logo from '../assets/rose-mariya-logo.png';

const navItems = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/admin/customers', label: 'Customers', icon: UsersRound },
  { to: '/admin/products', label: 'Products', icon: Package },
  { to: '/admin/coupons', label: 'Coupons', icon: TicketPercent },
  { to: '/admin/categories', label: 'Categories', icon: Tags },
];

export default function AdminLayout() {
  const { admin, logout } = useAdminAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const signOut = () => {
    logout();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="admin-shell">
      {menuOpen && (
        <button
          className="admin-backdrop"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside className={`admin-sidebar${menuOpen ? ' is-open' : ''}`}>
        <div className="admin-brand">
          <img src={logo} alt="" />
          <span>
            Rose Mariya<small>COLLECTIONS ADMIN</small>
          </span>
          <button
            className="admin-icon-button admin-sidebar-close"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <div className="admin-nav-label">WORKSPACE</div>
        <nav className="admin-nav" aria-label="Admin navigation">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) => `admin-nav-link${isActive ? ' active' : ''}`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-identity">
            <span className="admin-avatar">
              {admin?.name?.trim()?.[0]?.toUpperCase() || admin?.email?.[0]?.toUpperCase() || 'A'}
            </span>
            <span>
              <strong>{admin?.name || 'Administrator'}</strong>
              <small>{admin?.email}</small>
            </span>
          </div>
          <button className="admin-signout" onClick={signOut}>
            <LogOut size={17} />
            Sign out
          </button>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <button
            className="admin-icon-button admin-menu-toggle"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={21} />
          </button>
          <span className="admin-topbar-title">Store management</span>
          <span className="admin-topbar-status">
            <i /> Admin workspace
          </span>
        </header>
        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
