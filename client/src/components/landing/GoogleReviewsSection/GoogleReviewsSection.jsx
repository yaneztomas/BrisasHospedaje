import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { SectionHeader } from '@/components/ui/SectionHeader/SectionHeader';
import { REVIEWS, REVIEWS_SUMMARY } from '@/data/fallbackData';
import styles from './GoogleReviewsSection.module.css';

function GoogleLogoG() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={styles.googleLogoSvg}
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.04 21.18 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.03 14.04c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.18H1.03A11.96 11.96 0 0 0 0 11.68c0 1.94.46 3.77 1.03 5.5l4-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.82 1.03 6.18l4 3.14c.98-2.94 3.73-5.13 6.97-5.13Z"
      />
    </svg>
  );
}

function StarRow({ rating = 5, size = 18 }) {
  return (
    <div className={styles.starsRow} aria-label={`${rating} de 5 estrellas`}>
      {Array.from({ length: 5 }).map((_, idx) => {
        const filled = idx < Math.round(rating);
        return (
          <svg
            key={idx}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={filled ? '#FBBC05' : '#e2e8f0'}
            aria-hidden="true"
          >
            <path d="M12 2l2.92 6.26L21.8 9.27l-5 4.87 1.18 6.88L12 17.77l-5.98 3.25L7.2 14.14l-5-4.87 6.88-1.01L12 2z" />
          </svg>
        );
      })}
    </div>
  );
}

const AVATAR_TONES = ['#25668d', '#163d59', '#e76f51', '#0f2c42', '#d25a3c', '#2b7a78'];

export function GoogleReviewsSection() {
  const [summary, setSummary] = useState(REVIEWS_SUMMARY);
  const [reviews, setReviews] = useState(REVIEWS);

  useEffect(() => {
    let active = true;
    api
      .getReviews()
      .then((res) => {
        if (!active || !res) return;
        if (res.summary) setSummary(res.summary);
        if (Array.isArray(res.items) && res.items.length > 0) {
          setReviews(res.items);
        }
      })
      .catch(() => {
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className={styles.section} id="valoraciones">
      <div className="container">
        <SectionHeader
          tag="Experiencias Reales"
          title="Lo Que Dicen Nuestros Huéspedes"
          subtitle="Opiniones verificadas de familias, parejas y grupos que nos eligieron para descansar en El Quisco."
        />

        <div className={styles.summaryBar}>
          <div className={styles.summaryBrand}>
            <div className={styles.googleBadge}>
              <GoogleLogoG />
              <span>Google Reseñas</span>
            </div>

            <div className={styles.scoreWrap}>
              <span className={styles.scoreValue}>
                {Number(summary.rating || 4.8).toFixed(1)} / 5.0
              </span>
              <StarRow rating={5} size={20} />
              <span className={styles.scoreCount}>
                Basado en {summary.count || 42} reseñas en Google
              </span>
            </div>
          </div>

          <a
            href={summary.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.mapsButton}
          >
            Ver reseñas en Google Maps
          </a>
        </div>

        <div className={styles.reviewsGrid}>
          {reviews.map((review, idx) => {
            const initial = (review.authorName || 'H').charAt(0).toUpperCase();
            const bgColor = AVATAR_TONES[idx % AVATAR_TONES.length];

            return (
              <article key={review.id} className={styles.reviewCard}>
                <div className={styles.cardHeader}>
                  <div
                    className={styles.avatar}
                    style={{ backgroundColor: bgColor }}
                    aria-hidden="true"
                  >
                    {initial}
                  </div>
                  <div className={styles.authorMeta}>
                    <h3 className={styles.authorName}>{review.authorName}</h3>
                    <span className={styles.relativeTime}>{review.relativeTime}</span>
                  </div>
                  <span className={styles.googleMiniTag}>Google</span>
                </div>

                <div className={styles.ratingLine}>
                  <StarRow rating={review.rating} size={16} />
                  {review.highlightTag && (
                    <span className={styles.highlightTag}>{review.highlightTag}</span>
                  )}
                </div>

                <p className={styles.comment}>{review.comment}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
