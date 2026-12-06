import { useState } from 'react';
export default function Contact() {
  const [sent, setSent] = useState(false);
  return (
    <>
      <section className="page-banner">
        <span className="eyebrow">We're here for you</span>
        <h1 className="page-title">Say hello</h1>
        <p>Questions, thoughts, or just want to share your new favourite? Write to us.</p>
      </section>
      <section className="section">
        <div className="container contact-grid">
          <div className="contact-info">
            <span className="eyebrow">Get in touch</span>
            <h2 className="page-title">
              A real person,
              <br />
              always.
            </h2>
            <p>
              We’d love to hear from you. Our little team usually replies within one business day.
            </p>
            <p>
              <b>Email</b>
              <br />
              hello@rosemariya.com
            </p>
            <p>
              <b>Instagram</b>
              <br />
              @rosemariya.collection
            </p>
            <p>
              <b>Hours</b>
              <br />
              Monday–Saturday, 10am–6pm IST
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSent(true);
              e.currentTarget.reset();
            }}
          >
            <div className="form-grid">
              <label className="form-field">
                <span>Your name</span>
                <input required />
              </label>
              <label className="form-field">
                <span>Email address</span>
                <input type="email" required />
              </label>
              <label className="form-field full">
                <span>Subject</span>
                <select>
                  <option>How can we help?</option>
                  <option>Order question</option>
                  <option>Shipping and returns</option>
                  <option>Something else</option>
                </select>
              </label>
              <label className="form-field full">
                <span>Your message</span>
                <textarea rows="6" required />
              </label>
            </div>
            <button className="button" style={{ marginTop: 18 }}>
              Send your note&nbsp; →
            </button>
            {sent && <p className="success">Thanks for your note. We’ll be in touch soon.</p>}
          </form>
        </div>
      </section>
    </>
  );
}
