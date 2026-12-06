import { Link } from 'react-router-dom';
export default function PromoBanner() {
  return (
    <section className="promo">
      <div>
        <span className="eyebrow" style={{ color: '#f5c8bc' }}>
          A thoughtful wardrobe
        </span>
        <h2>
          Good clothes.
          <br />
          Good feelings.
        </h2>
        <p>Made to be worn, loved and worn again. Discover the Rose Mariya way.</p>
        <Link className="button" to="/about">
          Our story&nbsp; →
        </Link>
      </div>
    </section>
  );
}
