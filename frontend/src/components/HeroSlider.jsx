import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCatalogCategories } from '../hooks/useCatalog';

const fallbackSlide = {
  id: 'collection',
  eyebrow: 'Rose Mariya Collections',
  title: 'Thoughtfully chosen. Made for you.',
  description: 'Explore the collection and find a style for your moment.',
  href: '/shop',
  imageAlt: 'Rose Mariya campaign artwork coming soon.',
  tone: 'rose',
};

/**
 * Homepage campaign carousel. Pass `slides` with image and optional mobileImage
 * URLs to replace the labelled art placeholders with approved campaign banners.
 */
export default function HeroSlider({ slides: suppliedSlides, interval = 6000 }) {
  const { data: categories } = useCatalogCategories();
  const categorySlides = (categories ?? []).slice(0, 3).map((category, index) => ({
    id: category.id,
    eyebrow: 'Rose Mariya Collections',
    title: category.name,
    description: category.description || `Discover the ${category.name} collection.`,
    href: `/shop/${category.slug}`,
    image: category.image || undefined,
    imageAlt: category.image
      ? `${category.name} collection`
      : `${category.name} campaign artwork coming soon.`,
    tone: ['rose', 'silver', 'charcoal'][index % 3],
  }));
  const slides = suppliedSlides ?? (categorySlides.length ? categorySlides : [fallbackSlide]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const activeSlide = slides[activeIndex];

  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotionPreference = () => setIsPlaying(!motionPreference.matches);

    updateMotionPreference();
    motionPreference.addEventListener('change', updateMotionPreference);
    return () => motionPreference.removeEventListener('change', updateMotionPreference);
  }, []);

  useEffect(() => {
    if (!isPlaying || isHovered || isFocused || slides.length < 2) return undefined;

    const timerId = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % slides.length);
    }, interval);

    return () => window.clearInterval(timerId);
  }, [interval, isFocused, isHovered, isPlaying, slides.length]);

  if (!activeSlide) return null;

  const moveTo = (index) => {
    setActiveIndex((index + slides.length) % slides.length);
    setIsPlaying(false);
  };

  const activeHasImage = Boolean(activeSlide.image);

  return (
    <section
      className={`hero hero-slider hero-slider--${activeSlide.tone || 'rose'}`}
      aria-label="Featured collections"
      aria-roledescription="carousel"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsFocused(false);
      }}
    >
      {activeHasImage ? (
        <picture className="hero-media">
          {activeSlide.mobileImage && (
            <source media="(max-width: 650px)" srcSet={activeSlide.mobileImage} />
          )}
          <img
            src={activeSlide.image}
            srcSet={activeSlide.desktopSrcSet}
            sizes="100vw"
            alt={activeSlide.imageAlt}
            fetchPriority={activeIndex === 0 ? 'high' : 'auto'}
          />
        </picture>
      ) : (
        <div className="hero-placeholder" role="img" aria-label={activeSlide.imageAlt}>
          <span>Temporary campaign artwork</span>
          <small>Replace with approved Rose Mariya photography</small>
        </div>
      )}
      <div className="hero-shade" aria-hidden="true" />

      <div className="hero-content" key={activeSlide.id}>
        <p className="eyebrow">{activeSlide.eyebrow}</p>
        <h1>{activeSlide.title}</h1>
        <p className="hero-description">{activeSlide.description}</p>
        <Link className="button hero-shop-button" to={activeSlide.href}>
          Shop Now <span aria-hidden="true">→</span>
        </Link>
      </div>

      {slides.length > 1 && (
        <div className="hero-controls" aria-label="Slide controls">
          <button
            type="button"
            className="hero-arrow"
            onClick={() => moveTo(activeIndex - 1)}
            aria-label="Previous slide"
          >
            <span aria-hidden="true">‹</span>
          </button>
          <div className="hero-dots" role="group" aria-label="Choose a slide">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                className={`hero-dot${index === activeIndex ? ' is-active' : ''}`}
                aria-label={`Show slide ${index + 1}: ${slide.title}`}
                aria-current={index === activeIndex ? 'true' : undefined}
                onClick={() => moveTo(index)}
              />
            ))}
          </div>
          <button
            type="button"
            className="hero-arrow"
            onClick={() => moveTo(activeIndex + 1)}
            aria-label="Next slide"
          >
            <span aria-hidden="true">›</span>
          </button>
          <button
            type="button"
            className="hero-play-toggle"
            onClick={() => setIsPlaying((playing) => !playing)}
            aria-label={isPlaying ? 'Pause automatic slides' : 'Resume automatic slides'}
          >
            <span aria-hidden="true">{isPlaying ? 'Ⅱ' : '▶'}</span>
          </button>
        </div>
      )}
    </section>
  );
}
