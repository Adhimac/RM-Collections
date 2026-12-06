import { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import CatalogPagination from '../components/CatalogPagination';
import CatalogState from '../components/CatalogState';
import { useCatalogCategories, useCatalogProducts } from '../hooks/useCatalog';
import './CategoryPlaceholder.css';

const PAGE_SIZE = 12;

export default function CategoryPlaceholder() {
  const { category = '' } = useParams();
  return <CategoryPage key={category} category={category} />;
}

function CategoryPage({ category }) {
  const {
    data: categories,
    loading: categoriesLoading,
    error: categoriesError,
    retry: retryCategories,
  } = useCatalogCategories();
  const categoryInfo = categories?.find((item) => item.slug === category);
  const [sortOrder, setSortOrder] = useState('featured');
  const [priceDraft, setPriceDraft] = useState({ min: '', max: '' });
  const [appliedRange, setAppliedRange] = useState({ minPrice: '', maxPrice: '' });
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [filterError, setFilterError] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [page, setPage] = useState(1);

  const query = useMemo(
    () => ({
      category,
      search,
      minPrice: appliedRange.minPrice,
      maxPrice: appliedRange.maxPrice,
      sort: sortOrder,
      page,
      limit: PAGE_SIZE,
    }),
    [category, search, appliedRange, sortOrder, page]
  );
  const { data, loading, error, retry } = useCatalogProducts(query);
  const products = data?.items ?? [];
  const pagination = data?.pagination;
  const title = categoryInfo?.name ?? category.replaceAll('-', ' ');

  const applyFilters = (event) => {
    event.preventDefault();
    const minimum = priceDraft.min === '' ? '' : Number(priceDraft.min);
    const maximum = priceDraft.max === '' ? '' : Number(priceDraft.max);

    if ((minimum !== '' && minimum < 0) || (maximum !== '' && maximum < 0)) {
      setFilterError('Prices cannot be negative.');
      return;
    }
    if (minimum !== '' && maximum !== '' && minimum > maximum) {
      setFilterError('Minimum price must not exceed maximum price.');
      return;
    }

    setAppliedRange({ minPrice: minimum, maxPrice: maximum });
    setFilterError('');
    setPage(1);
    setIsFilterOpen(false);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setSearch(searchDraft.trim());
    setPage(1);
  };

  const clearFilters = () => {
    setPriceDraft({ min: '', max: '' });
    setAppliedRange({ minPrice: '', maxPrice: '' });
    setSearchDraft('');
    setSearch('');
    setSortOrder('featured');
    setFilterError('');
    setPage(1);
  };

  const changePage = useCallback((nextPage) => setPage(nextPage), []);

  return (
    <>
      <section className="category-page-heading" aria-labelledby="category-page-title">
        <div className="container">
          <nav className="category-breadcrumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to="/shop">Shop</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{title || 'Category'}</span>
          </nav>
          <span className="eyebrow">Rose Mariya Collections</span>
          <h1 id="category-page-title">{categoryInfo?.name ?? 'Category collection'}</h1>
          <p>
            {categoryInfo?.description ||
              (categoriesLoading
                ? 'Loading category details…'
                : 'Browse active styles in this collection.')}
          </p>
          {categoriesError && (
            <p className="category-api-error" role="alert">
              {categoriesError.message}{' '}
              <button type="button" onClick={retryCategories}>
                Retry
              </button>
            </p>
          )}
        </div>
      </section>

      <section className="section category-products-section" aria-label={`${title} products`}>
        <div className="container">
          <div className="category-products-toolbar">
            <p aria-live="polite">
              <strong>{pagination?.total ?? 0}</strong>{' '}
              {(pagination?.total ?? 0) === 1 ? 'style' : 'styles'}
            </p>
            <div className="category-toolbar-actions">
              <button
                className="category-mobile-filter-toggle"
                type="button"
                aria-expanded={isFilterOpen}
                aria-controls="category-filter-panel"
                onClick={() => setIsFilterOpen((open) => !open)}
              >
                {isFilterOpen ? 'Hide filters' : 'Filters'}
              </button>
              <form className="category-search-form" onSubmit={submitSearch} role="search">
                <label className="visually-hidden" htmlFor="category-search">
                  Search this category
                </label>
                <input
                  id="category-search"
                  type="search"
                  maxLength={100}
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder="Search this category"
                />
                <button type="submit">Search</button>
              </form>
              <label className="category-sort-control">
                <span>Sort by</span>
                <select
                  value={sortOrder}
                  onChange={(event) => {
                    setSortOrder(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Sort products"
                >
                  <option value="featured">Featured</option>
                  <option value="newest">Newest</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="name-asc">Name: A to Z</option>
                  <option value="name-desc">Name: Z to A</option>
                </select>
              </label>
            </div>
          </div>

          <div className="category-listing-layout">
            <aside
              id="category-filter-panel"
              className={`category-filter-panel${isFilterOpen ? ' is-open' : ''}`}
              aria-label="Filter products by price"
            >
              <form onSubmit={applyFilters} noValidate>
                <h2>Price</h2>
                <div className="category-price-fields">
                  <label>
                    <span>Minimum price</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={priceDraft.min}
                      onChange={(event) =>
                        setPriceDraft((draft) => ({ ...draft, min: event.target.value }))
                      }
                      placeholder="₹ Min"
                    />
                  </label>
                  <label>
                    <span>Maximum price</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={priceDraft.max}
                      onChange={(event) =>
                        setPriceDraft((draft) => ({ ...draft, max: event.target.value }))
                      }
                      placeholder="₹ Max"
                    />
                  </label>
                </div>
                {filterError && (
                  <p className="category-filter-error" role="alert">
                    {filterError}
                  </p>
                )}
                <div className="category-filter-actions">
                  <button className="category-apply-filters" type="submit">
                    Apply filters
                  </button>
                  <button className="category-clear-filters" type="button" onClick={clearFilters}>
                    Clear filters
                  </button>
                </div>
              </form>
            </aside>

            <div className="category-results">
              {categoriesError ? (
                <CatalogState error={categoriesError} onRetry={retryCategories} />
              ) : categoriesLoading || loading || error ? (
                <CatalogState
                  loading={categoriesLoading || loading}
                  error={error}
                  onRetry={retry}
                />
              ) : !categoryInfo ? (
                <CatalogState
                  title="Category not found"
                  message="This category is not currently available. Browse all active products instead."
                />
              ) : products.length > 0 ? (
                <>
                  <div className="category-product-grid">
                    {products.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                  <CatalogPagination
                    page={page}
                    totalPages={pagination?.totalPages}
                    onPageChange={changePage}
                  />
                </>
              ) : (
                <CatalogState
                  title={search ? 'No search results' : 'No products in this category yet'}
                  message={
                    search
                      ? 'Try another search or clear your filters.'
                      : 'There are no active products in this category matching these filters.'
                  }
                />
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
