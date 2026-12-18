import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, m as motion } from "framer-motion";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import heroTeamEditorial from "../assets/images/hero_team_editorial_1797576927602.jpg";
import heroHospitalWelcome from "../assets/images/hero_hospital_welcome_1797576926826.jpg";
import heroSpecialistCare from "../assets/images/hero_specialist_care_1797413029609.jpg";

const AUTOPLAY_INTERVAL_MS = 5000;
const SLIDE_EASE = [0.22, 1, 0.36, 1];
const CAPTION_EASE = [0.16, 1, 0.3, 1];

const HERO_SLIDES = [
  {
    id: "clinical-team",
    image: heroTeamEditorial,
    photoClass: "mb-hero-photo mb-hero-photo--team",
    alt: "Two specialist physicians smiling and reviewing patient care notes together inside a sunlit hospital atrium",
    icon: ShieldCheck,
    badgeTitle: "Verified specialists",
    badgeSubtitle: "Compare qualifications, hospitals, and fees",
  },
  {
    id: "hospital-welcome",
    image: heroHospitalWelcome,
    photoClass: "mb-hero-photo mb-hero-photo--welcome",
    alt: "Hospital coordinator welcoming a smiling family at a bright, modern outpatient reception desk",
    icon: Building2,
    badgeTitle: "Seamless hospital visits",
    badgeSubtitle: "Fast check-ins, departments, and family support",
  },
  {
    id: "specialist-care",
    image: heroSpecialistCare,
    photoClass: "mb-hero-photo mb-hero-photo--consult",
    alt: "Senior physician consulting attentively with a patient in a bright outpatient suite",
    icon: Stethoscope,
    badgeTitle: "Queue-aware booking",
    badgeSubtitle: "Pick an open slot with live wait visibility",
  },
];

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => (
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  ));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mediaQuery.matches);
    update();
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", update);
      return () => mediaQuery.removeEventListener("change", update);
    }
    mediaQuery.addListener(update);
    return () => mediaQuery.removeListener(update);
  }, []);

  return reduced;
}

export default function HeroCarousel() {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [failedSlides, setFailedSlides] = useState({});
  const touchStartRef = useRef(null);
  const remainingMsRef = useRef(AUTOPLAY_INTERVAL_MS);
  const startedAtRef = useRef(0);
  const lastSlideIndexRef = useRef(0);

  const totalSlides = HERO_SLIDES.length;
  const activeSlide = HERO_SLIDES[activeIndex];
  const SlideIcon = activeSlide.icon;
  const isPaused = isHovered || isFocused || prefersReducedMotion;

  const goToSlide = useCallback((nextIndex, dir) => {
    remainingMsRef.current = AUTOPLAY_INTERVAL_MS;
    setDirection(dir);
    setActiveIndex(((nextIndex % totalSlides) + totalSlides) % totalSlides);
  }, [totalSlides]);

  const showNext = useCallback(() => {
    goToSlide(activeIndex + 1, 1);
  }, [activeIndex, goToSlide]);

  const showPrevious = useCallback(() => {
    goToSlide(activeIndex - 1, -1);
  }, [activeIndex, goToSlide]);

  useEffect(() => {
    if (lastSlideIndexRef.current !== activeIndex) {
      remainingMsRef.current = AUTOPLAY_INTERVAL_MS;
      lastSlideIndexRef.current = activeIndex;
    }
    if (isPaused) return undefined;

    startedAtRef.current = Date.now();
    const delay = Math.max(120, remainingMsRef.current);
    const timer = window.setTimeout(() => {
      remainingMsRef.current = AUTOPLAY_INTERVAL_MS;
      setDirection(1);
      setActiveIndex((current) => (current + 1) % totalSlides);
    }, delay);

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
    };
  }, [activeIndex, isPaused, totalSlides]);

  const handleTouchStart = (event) => {
    const touch = event.touches?.[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = event.changedTouches?.[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) showNext();
      else showPrevious();
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showPrevious();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      showNext();
    }
  };

  const handleBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsFocused(false);
    }
  };

  const markSlideFailed = (slideId) => {
    setFailedSlides((prev) => (prev[slideId] ? prev : { ...prev, [slideId]: true }));
  };

  return (
    <div
      className={`mb-hero-carousel${isPaused ? " is-paused" : ""}`}
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured medical care highlights"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onKeyDown={handleKeyDown}
      onFocusCapture={(event) => {
        if (typeof event.target?.matches === "function" && event.target.matches(":focus-visible")) {
          setIsFocused(true);
        }
      }}
      onBlurCapture={handleBlur}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="mb-hero-stage" aria-live="off">
        <AnimatePresence initial={false} custom={direction} mode="sync">
          <motion.div
            key={activeSlide.id}
            custom={direction}
            className="mb-hero-slide"
            initial={prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, x: direction >= 0 ? 40 : -40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, x: direction >= 0 ? -32 : 32 }}
            transition={{
              duration: prefersReducedMotion ? 0.16 : 0.62,
              ease: SLIDE_EASE,
            }}
          >
            {failedSlides[activeSlide.id] ? (
              <div className="mb-hero-photo-fallback" aria-label={activeSlide.alt}>
                <SlideIcon className="h-12 w-12" strokeWidth={1.5} aria-hidden="true" />
                <span>MediBook Care Network</span>
              </div>
            ) : (
              <img
                className={activeSlide.photoClass}
                src={activeSlide.image}
                alt={activeSlide.alt}
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => markSlideFailed(activeSlide.id)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <span className="mb-hero-scrim" aria-hidden="true" />

      <div className="mb-hero-dock">
        <div className="mb-hero-caption-slot" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeSlide.id}
              className="mb-hero-caption"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{
                duration: prefersReducedMotion ? 0.14 : 0.34,
                ease: CAPTION_EASE,
              }}
            >
              <span className="mb-hero-caption-icon" aria-hidden="true">
                <SlideIcon className="h-4 w-4" strokeWidth={2} />
              </span>
              <span className="mb-hero-caption-text">
                <strong>{activeSlide.badgeTitle}</strong>
                <small>{activeSlide.badgeSubtitle}</small>
              </span>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mb-hero-controls">
          <button
            type="button"
            className="mb-hero-arrow"
            onClick={showPrevious}
            aria-label="Previous slide"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          </button>

          <div className="mb-hero-dots" role="tablist" aria-label="Choose featured slide">
            {HERO_SLIDES.map((slide, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={`Slide ${index + 1} of ${totalSlides}: ${slide.badgeTitle}`}
                  className={`mb-hero-dot${selected ? " is-active" : ""}`}
                  onClick={() => goToSlide(index, index >= activeIndex ? 1 : -1)}
                >
                  {selected && (
                    <span
                      key={`${slide.id}-progress`}
                      className="mb-hero-dot-fill"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="mb-hero-arrow"
            onClick={showNext}
            aria-label="Next slide"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
