import { useCallback, useMemo, useState } from 'react';
import ProductCard from '../components/ProductCard';
import CatalogPagination from '../components/CatalogPagination';
import CatalogState from '../components/CatalogState';
import { useCatalogCategories, useCatalogProducts } from '../hooks/useCatalog';

const PAGE_SIZE = 12;

export default function Shop() {
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('featured');
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [priceDraft, setPriceDraft] = useState({ min: '', max: '' });
  const [priceRange, setPriceRange] = useState({ minPrice: '', maxPrice: '' });
  const [filterError, setFilterError] = useState('');
  const [page, setPage] = useState(1);
  const {
    data: categories,
    loading: categoriesLoading,
    error: categoriesError,
    retry: retryCategories,
  } = useCatalogCategories();

  const query = useMemo(
    () => ({
      category,
      search,
      minPrice: priceRange.minPrice,
      maxPrice: priceRange.maxPrice,
      sort,
      page,
      limit: PAGE_SIZE,
    }),
    [category, search, priceRange, sort, page]
  );
  const { data, loading, error, retry } = useCatalogProducts(query);
  const products = data?.items ?? [];
  const pagination = data?.pagination;

  const changeCategory = (nextCategory) => {
    setCategory(nextCategory);
    setPage(1);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setSearch(searchDraft.trim());
    setPage(1);
  };

  const applyPriceRange = (event) => {
    event.preventDefault();
    const min = priceDraft.min === '' ? '' : Number(priceDraft.min);
    const max = priceDraft.max === '' ? '' : Number(priceDraft.max);
    if ((min !== '' && min < 0) || (max !== '' && max < 0)) {
      setFilterError('Prices cannot be negative.');
      return;
    }
    if (min !== '' && max !== '' && min > max) {
      setFilterError('Minimum price must not exceed maximum price.');
      return;
    }
    setPriceRange({ minPrice: min, maxPrice: max });
    setFilterError('');
    setPage(1);
  };

  const clearFilters = () => {
    setCategory('');
    setSearch('');
    setSearchDraft('');
    setPriceDraft({ min: '', max: '' });
    setPriceRange({ minPrice: '', maxPrice: '' });
    setSort('featured');
    setFilterError('');
    setPage(1);
  };

  const changePage = useCallback((nextPage) => setPage(nextPage), []);

  return (
    <>
      <section className="page-banner">
        <span className="eyebrow">The collection</span>
        <h1 className="page-title">Pieces to feel good in</h1>
        <p>Thoughtfully selected styles, made for your real life.</p>
      </section>
      <section className="section">
        <div className="container shop-layout">
          <aside className="filters" aria-label="Filter products">
            <div>
              <h3>Categories</h3>
              <label>
                <input
                  type="radio"
                  name="category"
                  checked={category === ''}
                  onChange={() => changeCategory('')}
                />
                All categories
              </label>
              {categoriesLoading && <p className="shop-filter-status">Loading categories…</p>}
              {categoriesError && (
                <div className="shop-filter-error" role="alert">
                  <span>{categoriesError.message}</span>
                  <button type="button" onClick={retryCategories}>
                    Retry
                  </button>
                </div>
              )}
              {categories?.map((item) => (
                <label key={item.id}>
                  <input
                    type="radio"
                    name="category"
                    checked={category === item.slug}
                    onChange={() => changeCategory(item.slug)}
                  />
                  {item.name}
                </label>
              ))}
              {!categoriesLoading && !categoriesError && categories?.length === 0 && (
                <p className="shop-filter-status">No categories available.</p>
              )}
            </div>
            <form className="shop-price-filter" onSubmit={applyPriceRange} noValidate>
              <h3>Price</h3>
              <label className="shop-filter-field">
                <span>Minimum price</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={priceDraft.min}
                  onChange={(event) =>
                    setPriceDraft((current) => ({ ...current, min: event.target.value }))
                  }
                  placeholder="₹ Min"
                />
              </label>
              <label className="shop-filter-field">
                <span>Maximum price</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={priceDraft.max}
                  onChange={(event) =>
                    setPriceDraft((current) => ({ ...current, max: event.target.value }))
                  }
                  placeholder="₹ Max"
                />
              </label>
              {filterError && (
                <p className="shop-filter-error" role="alert">
                  {filterError}
                </p>
              )}
              <button className="shop-filter-submit" type="submit">
                Apply price
              </button>
            </form>
          </aside>
          <div className="shop-results">
            <div className="shop-toolbar">
              <span aria-live="polite">
                {pagination
                  ? `${pagination.total} lovely ${pagination.total === 1 ? 'piece' : 'pieces'}`
                  : 'Browse the collection'}
              </span>
              <form className="shop-search-form" onSubmit={submitSearch} role="search">
                <label className="visually-hidden" htmlFor="shop-search">
                  Search products
                </label>
                <input
                  id="shop-search"
                  type="search"
                  value={searchDraft}
                  maxLength={100}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder="Search products"
                />
                <button type="submit">Search</button>
              </form>
              <label className="shop-sort-control">
                <span>Sort</span>
                <select
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Sort products"
                >
                  <option value="featured">Featured</option>
                  <option value="newest">Newest</option>
                  <option value="price-asc">Price: low to high</option>
                  <option value="price-desc">Price: high to low</option>
                  <option value="name-asc">Name: A to Z</option>
                  <option value="name-desc">Name: Z to A</option>
                </select>
              </label>
            </div>
            {loading || error ? (
              <CatalogState loading={loading} error={error} onRetry={retry} />
            ) : products.length > 0 ? (
              <>
                <div className="product-grid">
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
                title={search ? 'No search results' : 'No products found'}
                message={
                  search
                    ? 'Try another search or clear your filters.'
                    : 'There are no active products matching these filters.'
                }
              />
            )}
            {(category || search || priceRange.minPrice !== '' || priceRange.maxPrice !== '') && (
              <div className="shop-clear-filters">
                <button type="button" onClick={clearFilters}>
                  Clear all filters
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
