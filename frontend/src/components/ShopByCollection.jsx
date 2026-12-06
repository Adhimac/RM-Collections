import { Link } from 'react-router-dom';
import './ShopByCollection.css';

const defaultCollections = [
  {
    id: 'wedding',
    name: 'Wedding Collection',
    description: 'Elegant styles for your special day.',
    href: '/shop/lehengas',
    artworkLabel: 'Temporary Wedding Collection campaign artwork placeholder',
    tone: 'rose',
  },
  {
    id: 'festive',
    name: 'Festive Collection',
    description: 'Celebrate every moment in style.',
    href: '/shop/salwar-suits',
    artworkLabel: 'Temporary Festive Collection campaign artwork placeholder',
    tone: 'silver',
  },
  {
    id: 'party-wear',
    name: 'Party Wear',
    description: 'Make every occasion memorable.',
    href: '/shop/party-wear',
    artworkLabel: 'Temporary Party Wear campaign artwork placeholder',
    tone: 'charcoal',
  },
  {
    id: 'everyday-elegance',
    name: 'Everyday Elegance',
    description: 'Discover effortless everyday fashion.',
    href: '/shop/kurtis',
    artworkLabel: 'Temporary Everyday Elegance campaign artwork placeholder',
    tone: 'light',
  },
];

export default function ShopByCollection({ collections = defaultCollections }) {
  return (
    <section className="section shop-by-collection" aria-labelledby="shop-by-collection-title">
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow">Find your occasion</span>
          <h2 id="shop-by-collection-title">Shop by Collection</h2>
          <p>Explore collection concepts and discover a style for every moment.</p>
          <p className="collection-preview-note">
            Preview concepts · destinations currently open category pages
          </p>
        </div>
        <div className="collection-grid">
          {collections.map((collection) => (
            <article
              className={`collection-card collection-card--${collection.tone}`}
              key={collection.id}
            >
              <div className="collection-artwork">
                {collection.image ? (
                  <img src={collection.image} alt={collection.artworkLabel} />
                ) : (
                  <div
                    className="collection-placeholder"
                    role="img"
                    aria-label={collection.artworkLabel}
                  >
                    <span>Temporary campaign artwork</span>
                    <small>Replace with approved Rose Mariya imagery</small>
                  </div>
                )}
                <span className="collection-placeholder-tag" aria-hidden="true">
                  Artwork placeholder
                </span>
              </div>
              <div className="collection-copy">
                <h3>{collection.name}</h3>
                <p>{collection.description}</p>
                <Link to={collection.href} aria-label={`Explore ${collection.name}`}>
                  Explore Collection <span aria-hidden="true">→</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
