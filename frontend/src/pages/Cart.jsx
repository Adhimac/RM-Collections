import { ShoppingBag, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import useCart from '../hooks/useCart';
import './Cart.css';

const formatPrice = (price) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(price);

export default function Cart() {
  const { items, subtotal, remove, setQuantity } = useCart();

  return (
    <>
      <section className="page-banner shopping-cart-heading">
        <span className="eyebrow">Your edit</span>
        <h1 className="page-title">Your shopping bag</h1>
      </section>
      <section className="section shopping-cart-section">
        <div className="container">
          {!items.length ? (
            <div className="shopping-cart-empty">
              <span className="shopping-cart-empty-icon" aria-hidden="true">
                <ShoppingBag size={34} strokeWidth={1.4} />
              </span>
              <h2>Your shopping bag is empty</h2>
              <p>Explore the collection and find a piece to make your own.</p>
              <Link className="button" to="/shop">
                Continue shopping
              </Link>
            </div>
          ) : (
            <div className="shopping-cart-layout">
              <div className="shopping-cart-items" aria-label="Items in your shopping bag">
                {items.map((item) => (
                  <article
                    className="shopping-cart-item"
                    key={`${item.id}-${item.size ?? ''}-${item.color ?? ''}`}
                  >
                    <Link className="shopping-cart-item-image" to={`/product/${item.id}`}>
                      {item.image ? (
                        <img src={item.image} alt={item.imageAlt || item.name} />
                      ) : (
                        <span aria-hidden="true">{item.name}</span>
                      )}
                    </Link>
                    <div className="shopping-cart-item-details">
                      <p className="shopping-cart-item-category">{item.category}</p>
                      <h2>
                        <Link to={`/product/${item.id}`}>{item.name}</Link>
                      </h2>
                      {item.size && <p>Size: {item.size}</p>}
                      {item.color && <p>Colour: {item.color}</p>}
                      <p className="shopping-cart-unit-price">
                        Unit price: {formatPrice(item.price)}
                      </p>
                      <button
                        className="shopping-cart-remove"
                        type="button"
                        onClick={() => remove(item.id, item.size ?? null, item.color ?? null)}
                      >
                        <Trash2 size={14} aria-hidden="true" /> Remove
                      </button>
                    </div>
                    <div className="shopping-cart-item-total">
                      <div className="shopping-cart-quantity" aria-label={`${item.name} quantity`}>
                        <button
                          type="button"
                          aria-label={`Decrease ${item.name} quantity`}
                          disabled={item.quantity <= 1}
                          onClick={() =>
                            setQuantity(
                              item.id,
                              item.size ?? null,
                              item.quantity - 1,
                              item.color ?? null
                            )
                          }
                        >
                          −
                        </button>
                        <output aria-live="polite">{item.quantity}</output>
                        <button
                          type="button"
                          aria-label={`Increase ${item.name} quantity`}
                          onClick={() =>
                            setQuantity(
                              item.id,
                              item.size ?? null,
                              item.quantity + 1,
                              item.color ?? null
                            )
                          }
                        >
                          +
                        </button>
                      </div>
                      <strong>{formatPrice(item.price * item.quantity)}</strong>
                    </div>
                  </article>
                ))}
              </div>

              <aside
                className="shopping-cart-summary"
                aria-labelledby="shopping-cart-summary-title"
              >
                <h2 id="shopping-cart-summary-title">Order summary</h2>
                <div className="shopping-cart-summary-line">
                  <span>Subtotal</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                <div className="shopping-cart-summary-line shopping-cart-total">
                  <span>Total</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                <p className="shopping-cart-shipping-note">
                  Shipping and any applicable charges will be confirmed at checkout.
                </p>
                <Link className="button shopping-cart-checkout" to="/checkout">
                  Proceed to Checkout
                </Link>
                <Link className="shopping-cart-continue" to="/shop">
                  Continue shopping
                </Link>
              </aside>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
