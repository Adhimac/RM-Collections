import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useCatalogProducts } from '../hooks/useCatalog';
import CatalogState from './CatalogState';
import ProductCard from './ProductCard';

export default function ProductSection({
  title = 'Made for your moments',
  subtitle = 'The pieces you keep reaching for.',
  limit = 4,
}) {
  const query = useMemo(() => ({ sort: 'featured', page: 1, limit: 100 }), []);
  const { data, loading, error, retry } = useCatalogProducts(query);
  const products = data?.items ?? [];

  return (
    <section className="section">
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow">A few favourites</span>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        {loading || error ? (
          <CatalogState loading={loading} error={error} onRetry={retry} />
        ) : products.length > 0 ? (
          <div className="product-grid">
            {products.slice(0, limit).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <CatalogState
            title="The collection is on its way"
            message="There are no active products to show yet. Please check back soon."
          />
        )}
        <div className="center">
          <Link className="button outline" to="/shop">
            View all pieces&nbsp; →
          </Link>
        </div>
      </div>
    </section>
  );
}
