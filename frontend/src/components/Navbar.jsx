import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, Search, ShoppingBag, UserRound, X } from 'lucide-react';
import logo from '../assets/rose-mariya-logo.png';
import useCart from '../hooks/useCart';
import { useCatalogCategories } from '../hooks/useCatalog';

const navigation = [
  { label: 'Home', to: '/', end: true },
  { label: 'Shop All', to: '/shop', end: true },
];

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { count } = useCart();
  const {
    data: categories,
    loading: categoriesLoading,
    error: categoriesError,
    retry,
  } = useCatalogCategories();

  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="navbar">
      <Link to="/" className="brand" aria-label="Rose Mariya Collections home" onClick={closeMenu}>
        <img src={logo} alt="Rose Mariya Collections" className="brand-logo" />
        <span className="brand-name">
          Rose Mariya<small>COLLECTIONS</small>
        </span>
      </Link>

      <button
        className="mobile-toggle"
        type="button"
        aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={menuOpen}
        aria-controls="primary-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <X size={23} /> : <Menu size={23} />}
      </button>

      <nav
        id="primary-navigation"
        className={`nav-links${menuOpen ? ' open' : ''}`}
        aria-label="Main navigation"
      >
        {navigation.map(({ label, to, end }) => (
          <NavLink key={to} to={to} end={end} onClick={closeMenu}>
            {label}
          </NavLink>
        ))}
        {categories?.map((category) => (
          <NavLink key={category.id} to={`/shop/${category.slug}`} onClick={closeMenu}>
            {category.name}
          </NavLink>
        ))}
        <NavLink to="/contact" onClick={closeMenu}>
          Contact
        </NavLink>
        {categoriesLoading && <span className="nav-catalog-status">Loading categories…</span>}
        {categoriesError && (
          <button className="nav-catalog-retry" type="button" onClick={retry}>
            Categories unavailable · Retry
          </button>
        )}
        {!categoriesLoading && !categoriesError && categories?.length === 0 && (
          <span className="nav-catalog-status">No categories yet</span>
        )}
      </nav>

      <div className="nav-actions" aria-label="Shopping tools">
        <Link to="/shop" aria-label="Search products" onClick={closeMenu}>
          <Search size={19} strokeWidth={1.7} />
        </Link>
        <Link to="/account" aria-label="Your account" onClick={closeMenu}>
          <UserRound size={19} strokeWidth={1.7} />
        </Link>
        <Link
          to="/cart"
          className="bag-link"
          aria-label={`Shopping bag with ${count} items`}
          onClick={closeMenu}
        >
          <ShoppingBag size={19} strokeWidth={1.7} />
          <span className="cart-count">{count}</span>
        </Link>
      </div>
    </header>
  );
}
