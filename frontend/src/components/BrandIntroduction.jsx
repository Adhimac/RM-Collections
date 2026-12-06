import { Link } from 'react-router-dom';
import './BrandIntroduction.css';

const defaultIntroduction = {
  heading: 'The Elegance of Rose Mariya',
  description:
    'Discover timeless elegance with our collection of beautiful ethnic wear. From everyday styles to special occasion outfits, explore fashion that celebrates grace, beauty and individuality.',
  buttonLabel: 'Explore Our Collection',
  href: '/shop',
  image: '',
  imageAlt: 'Temporary brand introduction image placeholder',
};

export default function BrandIntroduction({ content = defaultIntroduction }) {
  return (
    <section className="section brand-introduction" aria-labelledby="brand-introduction-title">
      <div className="container brand-introduction-layout">
        <div className="brand-introduction-image">
          {content.image ? (
            <img src={content.image} alt={content.imageAlt} />
          ) : (
            <div
              className="brand-introduction-placeholder"
              role="img"
              aria-label={content.imageAlt}
            >
              <span>Temporary brand image</span>
              <small>Replace with approved Rose Mariya imagery</small>
            </div>
          )}
          <span className="brand-image-tag" aria-hidden="true">
            Brand image placeholder
          </span>
        </div>
        <div className="brand-introduction-copy">
          <span className="eyebrow">Rose Mariya Collections</span>
          <h2 id="brand-introduction-title">{content.heading}</h2>
          <p>{content.description}</p>
          <Link className="brand-introduction-button" to={content.href}>
            {content.buttonLabel}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
