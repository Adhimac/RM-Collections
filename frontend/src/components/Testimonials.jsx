import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Star } from 'lucide-react';
import './Testimonials.css';

const demoTestimonials = [
  {
    id: 'demo-review-01',
    name: 'Sample Customer 01',
    rating: 5,
    review: 'Placeholder review text for design preview. Replace with approved customer feedback.',
  },
  {
    id: 'demo-review-02',
    name: 'Sample Customer 02',
    rating: 5,
    review: 'Sample testimonial copy only. This text is not a genuine customer review.',
  },
  {
    id: 'demo-review-03',
    name: 'Sample Customer 03',
    rating: 4,
    review: 'Temporary review placeholder for the storefront layout. Replace before launch.',
  },
  {
    id: 'demo-review-04',
    name: 'Sample Customer 04',
    rating: 5,
    review: 'Demo feedback placeholder, included to preview the testimonial carousel design.',
  },
];

const getReducedMotionPreference = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const getReviewsPerPage = () =>
  typeof window !== 'undefined' && window.matchMedia('(max-width: 650px)').matches ? 1 : 2;

export default function Testimonials({ testimonials = demoTestimonials, interval = 5000 }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [reviewsPerPage, setReviewsPerPage] = useState(getReviewsPerPage);
  const [isPlaying, setIsPlaying] = useState(() => !getReducedMotionPreference());
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(getReducedMotionPreference);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const lastIndex = Math.max(0, testimonials.length - reviewsPerPage);
  const visibleIndex = Math.min(activeIndex, lastIndex);
  const visibleTestimonials = testimonials.slice(visibleIndex, visibleIndex + reviewsPerPage);

  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotionPreference = () => {
      setPrefersReducedMotion(motionPreference.matches);
      if (motionPreference.matches) setIsPlaying(false);
    };

    motionPreference.addEventListener('change', updateMotionPreference);
    return () => motionPreference.removeEventListener('change', updateMotionPreference);
  }, []);

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 650px)');
    const updateReviewsPerPage = () => setReviewsPerPage(mobileViewport.matches ? 1 : 2);

    mobileViewport.addEventListener('change', updateReviewsPerPage);
    return () => mobileViewport.removeEventListener('change', updateReviewsPerPage);
  }, []);

  useEffect(() => {
    if (
      !isPlaying ||
      prefersReducedMotion ||
      isHovered ||
      isFocused ||
      testimonials.length <= reviewsPerPage
    ) {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      setActiveIndex((index) => (index >= lastIndex ? 0 : index + 1));
    }, interval);

    return () => window.clearInterval(timerId);
  }, [
    interval,
    isFocused,
    isHovered,
    isPlaying,
    lastIndex,
    prefersReducedMotion,
    reviewsPerPage,
    testimonials.length,
  ]);

  const navigateTo = (index) => {
    setActiveIndex(Math.max(0, Math.min(index, lastIndex)));
    setIsPlaying(false);
  };

  return (
    <section
      className="section testimonials-carousel"
      aria-labelledby="testimonials-title"
      aria-roledescription="carousel"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsFocused(false);
      }}
    >
      <div className="container">
        <div className="section-heading">
          <span className="eyebrow">Kind words</span>
          <h2 id="testimonials-title">What Our Customers Say</h2>
          <p>Sample testimonial content for design preview.</p>
        </div>

        <div
          className="testimonials-grid"
          aria-live={isPlaying && !isHovered && !isFocused ? 'off' : 'polite'}
        >
          {visibleTestimonials.map((testimonial, index) => (
            <article
              className="testimonial-card"
              key={testimonial.id}
              aria-roledescription="slide"
              aria-label={`Review ${visibleIndex + index + 1} of ${testimonials.length}`}
            >
              <div className="testimonial-card-heading">
                <span className="testimonial-avatar" aria-hidden="true">
                  S{testimonial.id.slice(-2)}
                </span>
                <div>
                  <h3>{testimonial.name}</h3>
                  <span className="testimonial-demo-label">Sample review · placeholder</span>
                </div>
              </div>
              <div
                className="testimonial-rating"
                aria-label={`${testimonial.rating} out of 5 stars`}
              >
                {Array.from({ length: 5 }, (_, starIndex) => (
                  <Star
                    key={`${testimonial.id}-star-${starIndex + 1}`}
                    size={16}
                    fill={starIndex < testimonial.rating ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p className="testimonial-review-text">“{testimonial.review}”</p>
            </article>
          ))}
        </div>

        <div className="testimonials-controls" aria-label="Testimonial carousel controls">
          <button
            className="testimonial-arrow"
            type="button"
            aria-label="Previous testimonials"
            onClick={() => navigateTo(visibleIndex <= 0 ? lastIndex : visibleIndex - 1)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <div className="testimonial-dots" role="group" aria-label="Choose testimonial set">
            {Array.from({ length: lastIndex + 1 }, (_, index) => (
              <button
                className={`testimonial-dot${index === visibleIndex ? ' is-active' : ''}`}
                key={`testimonial-set-${index + 1}`}
                type="button"
                aria-label={`Show testimonial set ${index + 1}`}
                aria-current={index === visibleIndex ? 'true' : undefined}
                onClick={() => navigateTo(index)}
              />
            ))}
          </div>
          <button
            className="testimonial-arrow"
            type="button"
            aria-label="Next testimonials"
            onClick={() => navigateTo(visibleIndex >= lastIndex ? 0 : visibleIndex + 1)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button
            className="testimonial-play-toggle"
            type="button"
            aria-label={
              prefersReducedMotion
                ? 'Automatic playback disabled by reduced motion preference'
                : isPlaying
                  ? 'Pause automatic testimonials'
                  : 'Resume automatic testimonials'
            }
            aria-pressed={isPlaying}
            disabled={prefersReducedMotion}
            onClick={() => setIsPlaying((playing) => !playing)}
          >
            {isPlaying ? (
              <Pause size={15} aria-hidden="true" />
            ) : (
              <Play size={15} aria-hidden="true" />
            )}
          </button>
        </div>
        {prefersReducedMotion && (
          <p className="testimonial-motion-note">
            Automatic slides are off because reduced motion is enabled.
          </p>
        )}
      </div>
    </section>
  );
}
