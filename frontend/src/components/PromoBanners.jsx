import { Link } from 'react-router-dom';
import './PromoBanners.css';

const defaultBanners = [
  {
    id: 'new-collection',
    heading: 'Discover Our New Collection',
    description: 'Explore elegant styles for every occasion.',
    buttonLabel: 'Explore Collection',
    href: '/shop/sarees',
    artworkLabel: 'Temporary new collection campaign artwork placeholder',
    tone: 'rose',
  },
  {
    id: 'party-wear',
    heading: 'Celebrate Every Occasion',
    description: 'Discover beautiful outfits for your special moments.',
    buttonLabel: 'Shop Now',
    href: '/shop/party-wear',
    artworkLabel: 'Temporary party wear campaign artwork placeholder',
    tone: 'charcoal',
  },
];

/**
 * Promotional banner group. Pass a banners array with an image URL to replace
 * each labelled placeholder with approved campaign artwork.
 */
export default function PromoBanners({ banners = defaultBanners }) {
  return (
    <section className="promo-banners section" aria-label="Shop our featured collections">
      <div className="container promo-banners-grid">
        {banners.map((banner) => (
          <article className={`promo-banner promo-banner--${banner.tone}`} key={banner.id}>
            {banner.image ? (
              <img className="promo-banner-art" src={banner.image} alt={banner.artworkLabel} />
            ) : (
              <div
                className="promo-banner-art promo-banner-placeholder"
                role="img"
                aria-label={banner.artworkLabel}
              >
                <span>Temporary campaign artwork</span>
                <small>Replace with approved Rose Mariya imagery</small>
              </div>
            )}
            <div className="promo-banner-shade" aria-hidden="true" />
            <div className="promo-banner-content">
              <h2>{banner.heading}</h2>
              <p>{banner.description}</p>
              <Link className="promo-banner-button" to={banner.href}>
                {banner.buttonLabel}
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
