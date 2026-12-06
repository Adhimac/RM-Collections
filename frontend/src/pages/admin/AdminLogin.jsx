import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LockKeyhole, ArrowRight } from 'lucide-react';
import useAdminAuth from '../../hooks/useAdminAuth';
import { AdminError } from '../../components/admin/AdminStates';
import logo from '../../assets/rose-mariya-logo.png';

export default function AdminLogin() {
  const { token, login } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  if (token) return <Navigate to="/admin/dashboard" replace />;

  async function submit(event) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate(location.state?.from || '/admin/dashboard', { replace: true });
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
      setPassword('');
    }
  }

  return (
    <main className="admin-login-page">
      <section className="admin-login-card">
        <div className="admin-login-brand">
          <img src={logo} alt="Rose Mariya Collections" />
          <span>
            ROSE MARIYA<small>COLLECTIONS ADMIN</small>
          </span>
        </div>
        <div className="admin-login-icon">
          <LockKeyhole size={22} />
        </div>
        <p className="admin-eyebrow">SECURE ADMIN ACCESS</p>
        <h1>Welcome back</h1>
        <p className="admin-login-copy">Sign in to manage your store catalogue.</p>
        {error && <AdminError error={error} />}
        <form className="admin-form" onSubmit={submit}>
          <label>
            Email address
            <input
              autoComplete="username"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              maxLength={254}
            />
          </label>
          <label>
            Password
            <input
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          <button
            className="admin-button admin-button--primary admin-login-submit"
            disabled={loading}
          >
            {loading ? 'Signing in…' : 'Sign in'} {!loading && <ArrowRight size={17} />}
          </button>
        </form>
        <p className="admin-login-footnote">
          Admin accounts are provisioned securely by the store administrator.
        </p>
      </section>
      <span className="admin-login-decoration" aria-hidden="true">
        RM
      </span>
    </main>
  );
}
