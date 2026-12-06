import { useEffect, useState } from 'react';
import { CartContext } from './CartContext';

const loadSavedItems = () => {
  try {
    if (typeof window === 'undefined') return [];
    const savedItems = JSON.parse(window.localStorage.getItem('rose-cart') || '[]');
    if (!Array.isArray(savedItems)) return [];

    return savedItems.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Number.isFinite(item.price) &&
        Number.isInteger(item.quantity) &&
        item.quantity >= 1
    );
  } catch {
    return [];
  }
};

export default function CartProvider({ children }) {
  const [items, setItems] = useState(() => loadSavedItems());

  useEffect(() => {
    try {
      window.localStorage.setItem('rose-cart', JSON.stringify(items));
    } catch {
      // Keep the in-memory cart usable when browser storage is unavailable.
    }
  }, [items]);

  const add = (product, size = null, quantity = 1, color = null) => {
    const safeQuantity = Number.isInteger(quantity) && quantity > 0 ? quantity : 1;
    setItems((currentItems) => {
      const match = currentItems.findIndex(
        (item) =>
          item.id === product.id && (item.size ?? null) === size && (item.color ?? null) === color
      );

      if (match >= 0) {
        return currentItems.map((item, index) =>
          index === match ? { ...item, quantity: item.quantity + safeQuantity } : item
        );
      }

      return [...currentItems, { ...product, size, color, quantity: safeQuantity }];
    });
  };

  const remove = (id, size = null, color = null) =>
    setItems((currentItems) =>
      currentItems.filter(
        (x) => !(x.id === id && (x.size ?? null) === size && (x.color ?? null) === color)
      )
    );

  const setQuantity = (id, size = null, quantity, color = null) =>
    setItems((currentItems) =>
      currentItems.map((x) =>
        x.id === id && (x.size ?? null) === size && (x.color ?? null) === color
          ? { ...x, quantity: Math.max(1, Math.floor(Number(quantity) || 1)) }
          : x
      )
    );

  const clear = () => setItems([]);
  const value = {
    items,
    add,
    remove,
    setQuantity,
    clear,
    count: items.reduce((n, x) => n + x.quantity, 0),
    subtotal: items.reduce((n, x) => n + x.price * x.quantity, 0),
  };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
