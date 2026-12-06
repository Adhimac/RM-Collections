import { Link } from 'react-router-dom';
export default function About() {
  return (
    <>
      <section className="page-banner">
        <span className="eyebrow">A little about us</span>
        <h1 className="page-title">Getting dressed should feel good.</h1>
        <p>That simple thought is where Rose Mariya began.</p>
      </section>
      <section className="section">
        <div className="container about-grid">
          <img
            src="https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1100&q=85"
            alt="Friends enjoying a day out in their favourite outfits"
          />
          <div>
            <span className="eyebrow">Our story</span>
            <h2 className="page-title">Style that feels like you</h2>
            <p>
              Rose Mariya is a collection for the real, beautiful, in-between moments. We believe
              what you wear can be thoughtful without being complicated, special without being saved
              for later.
            </p>
            <p>
              We choose pieces for their lovely details, easy comfort and the way they make you feel
              when you put them on. Every style is selected with care, so finding your next
              favourite feels like catching up with a friend.
            </p>
            <Link to="/shop" className="button">
              Find your favourite&nbsp; →
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
