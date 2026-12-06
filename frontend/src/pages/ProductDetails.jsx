import { useMemo, useState } from 'react';
import { Heart } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import CatalogState from '../components/CatalogState';
import useCart from '../hooks/useCart';
import { useCatalogProduct, useCatalogProducts } from '../hooks/useCatalog';
import './ProductDetails.css';

const formatPrice = (price) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(price);

const getOptionLabel = (option) => (typeof option === 'string' ? option : option.name);

export default function ProductDetails() {
  const { id } = useParams();
  const { data: product, loading, error, retry } = useCatalogProduct(id);

  if (loading) {
    return (
      <section className="product-detail-section section">
        <div className="container">
          <CatalogState loading />
        </div>
      </section>
    );
  }

  if (
    error?.status === 404 ||
    error?.code === 'INVALID_PRODUCT_ID' ||
    (!loading && !error && !product)
  ) {
    return (
      <section className="product-not-found section">
        <div className="container">
          <span className="eyebrow">Rose Mariya Collections</span>
          <h1>Product not found</h1>
          <p>This product may have been moved, is inactive, or is no longer available.</p>
          <Link className="button" to="/shop">
            Browse the collection
          </Link>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="product-detail-section section">
        <div className="container">
          <CatalogState error={error} onRetry={retry} />
        </div>
      </section>
    );
  }

  return <ProductDetailsContent key={id} product={product} />;
}

function ProductDetailsContent({ product }) {
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColour, setSelectedColour] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [cartError, setCartError] = useState('');
  const { add } = useCart();
  const navigate = useNavigate();

  const relatedQuery = useMemo(
    () => ({ category: product.categorySlug, sort: 'featured', page: 1, limit: 8 }),
    [product.categorySlug]
  );
  const {
    data: relatedData,
    loading: relatedLoading,
    error: relatedError,
    retry: retryRelated,
  } = useCatalogProducts(relatedQuery, Boolean(product.categorySlug));

  const images =
    Array.isArray(product.galleryImages) && product.galleryImages.length > 0
      ? product.galleryImages
      : product.image
        ? [product.image]
        : [];
  const imageSource = images[activeImageIndex];
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const sizes =
    Array.isArray(product.sizes) && product.sizes.length
      ? product.sizes
      : [...new Set(variants.map((variant) => variant.size).filter(Boolean))];
  const colours =
    Array.isArray(product.colors) && product.colors.length
      ? product.colors
      : [...new Set(variants.map((variant) => variant.color).filter(Boolean))].map((name) => ({
          name,
        }));
  const selectedVariant = variants.find(
    (variant) =>
      (!variant.size || variant.size === selectedSize) &&
      (!variant.color || variant.color === selectedColour)
  );
  const stock = variants.length
    ? (selectedVariant?.stock ?? null)
    : Number.isFinite(product.stock)
      ? Math.max(0, product.stock)
      : null;
  const maxQuantity = stock ?? Infinity;
  const oldPrice =
    Number.isFinite(product.oldPrice) && product.oldPrice > product.price ? product.oldPrice : null;
  const discount = oldPrice ? Math.round(((oldPrice - product.price) / oldPrice) * 100) : null;
  const relatedProducts = (relatedData?.items ?? [])
    .filter((item) => item.id !== product.id)
    .slice(0, 4);
  const hasRequiredOptions =
    (!sizes.length || selectedSize) &&
    (!colours.length || selectedColour) &&
    (!variants.length || Boolean(selectedVariant));
  const isUnavailable = product.isDemo || stock === 0;

  const updateQuantity = (nextQuantity) => {
    setQuantity(Math.max(1, Math.min(maxQuantity, nextQuantity)));
    setAdded(false);
    setCartError('');
  };

  const addToCart = () => {
    if (!hasRequiredOptions) {
      if (
        variants.length &&
        sizes.every((size) => !size || selectedSize) &&
        colours.every((colour) => !colour || selectedColour)
      ) {
        setCartError('This size and colour combination is unavailable.');
        return;
      }
      const missingOptions = [];
      if (sizes.length > 0 && !selectedSize) missingOptions.push('size');
      if (colours.length > 0 && !selectedColour) missingOptions.push('colour');
      setCartError(`Select an available ${missingOptions.join(' and ')} before adding this item.`);
      return;
    }

    add(product, selectedSize || null, quantity, selectedColour || null);
    setAdded(true);
    setCartError('');
  };

  const buyNow = () => {
    if (!hasRequiredOptions) {
      if (
        variants.length &&
        sizes.every((size) => !size || selectedSize) &&
        colours.every((colour) => !colour || selectedColour)
      ) {
        setCartError('This size and colour combination is unavailable.');
        return;
      }
      const missingOptions = [];
      if (sizes.length > 0 && !selectedSize) missingOptions.push('size');
      if (colours.length > 0 && !selectedColour) missingOptions.push('colour');
      setCartError(`Select an available ${missingOptions.join(' and ')} before continuing.`);
      return;
    }
    if (stock !== null && quantity > stock) {
      setCartError('The selected quantity is greater than the available stock.');
      return;
    }

    navigate('/checkout', {
      state: {
        checkoutMode: 'buy-now',
        checkoutItem: {
          product,
          quantity,
          size: selectedSize || null,
          color: selectedColour || null,
        },
      },
    });
  };

  return (
    <>
      <section className="product-detail-section">
        <div className="container">
          <nav className="product-breadcrumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to={product.categorySlug ? `/shop/${product.categorySlug}` : '/shop'}>
              {product.category || 'Shop'}
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{product.name}</span>
          </nav>

          <div className="product-detail-layout">
            <div className="product-gallery">
              <div className="product-gallery-main">
                {imageSource ? (
                  <img
                    className="product-gallery-image"
                    src={imageSource}
                    alt={product.imageAlt || product.name}
                  />
                ) : (
                  <div
                    className={`product-gallery-placeholder${product.isDemo ? ' is-demo' : ''}`}
                    role="img"
                    aria-label={product.imageAlt || `Image unavailable for ${product.name}`}
                  >
                    <span>{product.name}</span>
                    <small>
                      {product.isDemo
                        ? 'Sample product image placeholder'
                        : 'Product image unavailable'}
                    </small>
                  </div>
                )}
                {product.isDemo && <span className="product-demo-badge">Sample product</span>}
              </div>
              {images.length > 0 && (
                <div
                  className="product-gallery-thumbnails"
                  role="group"
                  aria-label="Product images"
                >
                  {images.map((image, index) => (
                    <button
                      className={`product-gallery-thumbnail${index === activeImageIndex ? ' is-active' : ''}`}
                      key={`${product.id}-image-${index}`}
                      type="button"
                      aria-label={`Show product image ${index + 1}`}
                      aria-pressed={index === activeImageIndex}
                      onClick={() => setActiveImageIndex(index)}
                    >
                      <img src={image} alt="" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="product-detail-copy">
              {product.isDemo ? (
                <span className="eyebrow">Sample listing · not client inventory</span>
              ) : (
                <span className="eyebrow">{product.category}</span>
              )}
              <h1>{product.name}</h1>
              {product.category && <p className="product-detail-category">{product.category}</p>}
              <div className="product-detail-pricing">
                <span className="product-detail-price">{formatPrice(product.price)}</span>
                {oldPrice && (
                  <span className="product-detail-old-price">{formatPrice(oldPrice)}</span>
                )}
                {discount && <span className="product-detail-discount">{discount}% off</span>}
              </div>
              <p className="product-detail-description">{product.description}</p>

              {sizes.length > 0 && (
                <fieldset className="product-option-group">
                  <legend>Size</legend>
                  <div className="product-size-options">
                    {sizes.map((size) => (
                      <button
                        className={selectedSize === getOptionLabel(size) ? 'is-selected' : ''}
                        key={getOptionLabel(size)}
                        type="button"
                        aria-pressed={selectedSize === getOptionLabel(size)}
                        onClick={() => {
                          setSelectedSize(getOptionLabel(size));
                          setQuantity(1);
                          setAdded(false);
                          setCartError('');
                        }}
                      >
                        {getOptionLabel(size)}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}

              {colours.length > 0 && (
                <fieldset className="product-option-group">
                  <legend>Colour</legend>
                  <div className="product-colour-options">
                    {colours.map((colour) => {
                      const label = getOptionLabel(colour);
                      return (
                        <button
                          className={selectedColour === label ? 'is-selected' : ''}
                          key={label}
                          type="button"
                          aria-pressed={selectedColour === label}
                          onClick={() => {
                            setSelectedColour(label);
                            setQuantity(1);
                            setAdded(false);
                            setCartError('');
                          }}
                        >
                          {colour.hex && (
                            <span
                              className="product-colour-swatch"
                              style={{ backgroundColor: colour.hex }}
                              aria-hidden="true"
                            />
                          )}
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {stock !== null && (
                <p className="product-stock-note" aria-live="polite">
                  {stock === 0 ? 'Currently unavailable' : `${stock} available`}
                </p>
              )}

              {!product.isDemo && (
                <div className="product-purchase-row">
                  <div className="product-quantity-control" aria-label="Quantity">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      disabled={quantity <= 1}
                      onClick={() => updateQuantity(quantity - 1)}
                    >
                      −
                    </button>
                    <output aria-live="polite">{quantity}</output>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      disabled={quantity >= maxQuantity}
                      onClick={() => updateQuantity(quantity + 1)}
                    >
                      +
                    </button>
                  </div>
                  <button
                    className="product-add-to-cart"
                    type="button"
                    disabled={isUnavailable}
                    onClick={addToCart}
                  >
                    {stock === 0
                      ? 'Out of stock'
                      : `Add to bag · ${formatPrice(product.price * quantity)}`}
                  </button>
                </div>
              )}

              {!product.isDemo && stock !== 0 && (
                <button className="product-buy-now" type="button" onClick={buyNow}>
                  Buy Now
                </button>
              )}

              {product.isDemo && (
                <p className="product-demo-notice">
                  This sample product is for design preview only and is not available to purchase.
                </p>
              )}
              {cartError && (
                <p className="product-cart-error" role="alert">
                  {cartError}
                </p>
              )}
              {added && (
                <p className="product-cart-success" role="status">
                  Added to your bag. <Link to="/cart">View bag</Link>
                </p>
              )}

              <button
                className="product-wishlist-placeholder"
                type="button"
                disabled
                aria-label="Wishlist is not available yet"
                title="Wishlist is not available yet"
              >
                <Heart size={17} aria-hidden="true" />
                Wishlist unavailable
              </button>

              {product.specifications && Object.keys(product.specifications).length > 0 && (
                <dl className="product-specifications">
                  {Object.entries(product.specifications).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </div>
        </div>
      </section>

      {(relatedLoading || relatedError || relatedProducts.length > 0) && (
        <section
          className="section related-products-section"
          aria-labelledby="related-products-title"
        >
          <div className="container">
            <div className="section-heading">
              <span className="eyebrow">Complete the look</span>
              <h2 id="related-products-title">Related styles</h2>
            </div>
            {relatedLoading || relatedError ? (
              <CatalogState loading={relatedLoading} error={relatedError} onRetry={retryRelated} />
            ) : (
              <div className="related-products-grid">
                {relatedProducts.map((relatedProduct) => (
                  <ProductCard key={relatedProduct.id} product={relatedProduct} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
