import { Link } from 'react-router-dom';
export default function Footer() {
  return (
    <>
      <section className="newsletter">
        <span className="eyebrow">Letters from us</span>
        <h2>A little note, now and then.</h2>
        <p>New arrivals, thoughtful things and 10% off your first order.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.currentTarget.innerHTML = '<p>Thank you for joining us ♡</p>';
          }}
        >
          <input
            type="email"
            placeholder="Your email address"
            required
            aria-label="Your email address"
          />
          <button className="button">Join us</button>
        </form>
      </section>
      <footer className="footer">
        <div className="footer-grid">
          <div>
            <h3>Rose Mariya</h3>
            <p>
              Clothes for the moments that make you feel most like you. Thoughtfully selected,
              always with love.
            </p>
          </div>
          <div>
            <h3>Explore</h3>
            <div className="footer-links">
              <Link to="/shop">Shop all</Link>
              <Link to="/about">Our story</Link>
              <Link to="/contact">Get in touch</Link>
            </div>
          </div>
          <div>
            <h3>Help</h3>
            <div className="footer-links">
              <Link to="/contact">Shipping & returns</Link>
              <Link to="/contact">Size guide</Link>
              <Link to="/contact">FAQs</Link>
            </div>
          </div>
          <div>
            <h3>Say hello</h3>
            <p>
              hello@rosemariya.com
              <br />
              Instagram · Pinterest
            </p>
          </div>
        </div>
        <div className="copyright">© 2026 Rose Mariya Collection. Made with care.</div>
      </footer>
    </>
  );
}
