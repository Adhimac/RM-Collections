import { Link } from 'react-router-dom';
import { useCatalogCategories } from '../hooks/useCatalog';
import CatalogState from './CatalogState';

export default function CategorySection() {
  const { data: categories, loading, error, retry } = useCatalogCategories();

  return (
    <section className="section">
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow">Find your feeling</span>
          <h2>Shop by category</h2>
          <p>Considered styles for whatever the day brings.</p>
        </div>
        {loading || error ? (
          <CatalogState loading={loading} error={error} onRetry={retry} />
        ) : categories.length > 0 ? (
          <div className="category-grid">
            {categories.map((category) => (
              <Link
                to={`/shop/${category.slug}`}
                className="category-card"
                key={category.id}
                aria-label={`Shop ${category.name}`}
              >
                {category.image ? (
                  <img src={category.image} alt={`${category.name} collection`} loading="lazy" />
                ) : (
                  <span className="category-card-placeholder" aria-hidden="true">
                    {category.name}
                  </span>
                )}
                <div className="category-copy">
                  <h3>{category.name}</h3>
                  <span>Shop now&nbsp; →</span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <CatalogState title="No categories available" message="Please check back soon." />
        )}
      </div>
    </section>
  );
}
