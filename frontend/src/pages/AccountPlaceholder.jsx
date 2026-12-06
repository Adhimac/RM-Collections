import { Link } from 'react-router-dom';

export default function AccountPlaceholder() {
  return (
    <section className="page-banner category-placeholder">
      <span className="eyebrow">Rose Mariya Collections</span>
      <h1 className="page-title">Your account</h1>
      <p>Account sign in will be available here.</p>
      <Link className="button" to="/contact">
        Contact us
      </Link>
    </section>
  );
}
