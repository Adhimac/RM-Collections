import { Link } from 'react-router-dom';
import { useCatalogProducts } from '../hooks/useCatalog';
import CatalogState from './CatalogState';
import ProductCard from './ProductCard';
import './BestSellers.css';

export default function BestSellers({ products: suppliedProducts }) {
  const { data, loading, error, retry } = useCatalogProducts(
    { sort: 'featured', page: 1, limit: 100 },
    suppliedProducts === undefined
  );
  const products =
    suppliedProducts ?? (data?.items ?? []).filter((product) => product.isBestseller);

  return (
    <section className="section best-sellers" aria-labelledby="best-sellers-title">
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow">A few favourites</span>
          <h2 id="best-sellers-title">Best Sellers</h2>
          <p>Our most-loved styles, selected for you.</p>
        </div>
        {loading || error ? (
          <CatalogState loading={loading} error={error} onRetry={retry} />
        ) : products.length > 0 ? (
          <div className="best-sellers-grid">
            {products.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <CatalogState
            title="No best sellers yet"
            message="Featured best sellers will appear here when they are available."
          />
        )}
        <div className="best-sellers-action">
          <Link className="button outline" to="/shop">
            View All
          </Link>
        </div>
      </div>
    </section>
  );
}
