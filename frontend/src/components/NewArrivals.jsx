import { Link } from 'react-router-dom';
import { useCatalogProducts } from '../hooks/useCatalog';
import CatalogState from './CatalogState';
import ProductCard from './ProductCard';
import './NewArrivals.css';

export default function NewArrivals({ products: suppliedProducts }) {
  const { data, loading, error, retry } = useCatalogProducts(
    { sort: 'newest', page: 1, limit: 4 },
    suppliedProducts === undefined
  );
  const products = suppliedProducts ?? data?.items ?? [];

  return (
    <section className="section new-arrivals" aria-labelledby="new-arrivals-title">
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow">Just added</span>
          <h2 id="new-arrivals-title">New Arrivals</h2>
          <p>Discover our latest collection of elegant styles.</p>
        </div>
        {loading || error ? (
          <CatalogState loading={loading} error={error} onRetry={retry} />
        ) : products.length > 0 ? (
          <div className="new-arrivals-grid">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <CatalogState
            title="No new arrivals yet"
            message="New pieces will appear here when they are added to the collection."
          />
        )}
        <div className="new-arrivals-action">
          <Link className="button outline" to="/shop">
            View All
          </Link>
        </div>
      </div>
    </section>
  );
}
