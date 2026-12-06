import { Heart } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import useCart from '../hooks/useCart';
import './ProductCard.css';

const formatPrice = (price) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(price);

export default function ProductCard({ product }) {
  const { add } = useCart();
  const navigate = useNavigate();
  const hasOptions =
    product.variants?.length > 0 || product.sizes?.length > 0 || product.colors?.length > 0;
  const isOutOfStock = product.variants?.length
    ? product.variants.every((variant) => variant.stock <= 0)
    : product.stock === 0;
  const discount =
    product.oldPrice && product.oldPrice > product.price
      ? Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)
      : null;

  return (
    <article className="rm-product-card">
      <div className="rm-product-image">
        <Link
          className="rm-product-image-link"
          to={`/product/${product.id}`}
          aria-label={`View ${product.name}`}
        >
          {product.image ? (
            <img src={product.image} alt={product.imageAlt || product.name} />
          ) : (
            <div className="rm-product-placeholder" role="img" aria-label={product.imageAlt}>
              <span>{product.name}</span>
              <small>Demo product · image placeholder</small>
            </div>
          )}
        </Link>
        {product.isDemo && <span className="rm-product-demo-label">Demo</span>}
        <button
          className="rm-product-wishlist"
          type="button"
          disabled
          aria-label="Wishlist is not available yet"
          title="Wishlist is not available yet"
        >
          <Heart size={17} aria-hidden="true" />
        </button>
        {!product.isDemo && (
          <button
            className="rm-product-quick-add"
            type="button"
            disabled={isOutOfStock}
            onClick={() => (hasOptions ? navigate(`/product/${product.id}`) : add(product))}
            aria-label={
              isOutOfStock
                ? `${product.name} is out of stock`
                : hasOptions
                  ? `Choose options for ${product.name}`
                  : `Add ${product.name} to bag`
            }
          >
            {isOutOfStock ? 'Out of stock' : hasOptions ? 'Choose options' : 'Add to bag'}
          </button>
        )}
      </div>
      <div className="rm-product-info">
        <p className="rm-product-category">{product.category}</p>
        <Link to={`/product/${product.id}`}>
          <h3 className="rm-product-name">{product.name}</h3>
        </Link>
        <p className="rm-product-prices">
          <span>{formatPrice(product.price)}</span>
          {product.oldPrice && (
            <span className="rm-product-old-price">{formatPrice(product.oldPrice)}</span>
          )}
          {discount && <span className="rm-product-discount">{discount}% off</span>}
        </p>
        <Link className="rm-product-view-link" to={`/product/${product.id}`}>
          View Product <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
}
