import { Link } from 'react-router-dom';
import { useCatalogCategories } from '../hooks/useCatalog';
import CatalogState from './CatalogState';
import './ShopByCategory.css';

export default function ShopByCategory() {
  const { data: categories, loading, error, retry } = useCatalogCategories();

  return (
    <section className="section shop-by-category" aria-labelledby="shop-by-category-title">
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow">Rose Mariya Collections</span>
          <h2 id="shop-by-category-title">Shop by Category</h2>
          <p>Discover thoughtfully chosen styles for every occasion.</p>
        </div>
        {loading || error ? (
          <CatalogState loading={loading} error={error} onRetry={retry} />
        ) : categories.length > 0 ? (
          <div className="shop-category-grid">
            {categories.map((category, index) => (
              <Link
                className="shop-category-card"
                key={category.id}
                to={`/shop/${category.slug}`}
                aria-label={`Shop ${category.name}`}
              >
                <div className={`shop-category-image shop-category-image-${(index % 6) + 1}`}>
                  {category.image ? (
                    <img src={category.image} alt={`${category.name} collection`} loading="lazy" />
                  ) : (
                    <span>Image coming soon</span>
                  )}
                </div>
                <div className="shop-category-copy">
                  <h3>{category.name}</h3>
                  <span className="shop-category-cta">
                    Shop Now <span aria-hidden="true">→</span>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <CatalogState
            title="No categories available"
            message="Categories will appear here when the collection is ready."
          />
        )}
      </div>
    </section>
  );
}
