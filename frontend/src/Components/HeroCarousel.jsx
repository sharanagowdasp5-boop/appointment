import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, m as motion } from "framer-motion";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import heroClinicalTeam from "../assets/images/hero_clinical_team_1797413029177.jpg";
import heroSmartWard from "../assets/images/hero_smart_ward_1797413029235.jpg";
import heroSpecialistCare from "../assets/images/hero_specialist_care_1797413029609.jpg";

const AUTOPLAY_INTERVAL_MS = 2300;

const HERO_SLIDES = [
  {
    id: "clinical-team",
    image: heroClinicalTeam,
    alt: "MediBook multidisciplinary medical team inside a sunlit modern hospital atrium",
    icon: ShieldCheck,
    badgeTitle: "Verified specialists",
    badgeSubtitle: "Compare qualifications, hospitals, and fees",
    objectPosition: "78% 22%",
  },
  {
    id: "smart-ward",
    image: heroSmartWard,
    alt: "Smart hospital ward with continuous vital-sign monitoring and clinician coordination",
    icon: Activity,
    badgeTitle: "Connected smart wards",
    badgeSubtitle: "Live vital monitoring and nurse coordination",
    objectPosition: "74% 35%",
  },
  {
    id: "specialist-care",
    image: heroSpecialistCare,
    alt: "Senior physician consulting attentively with a patient in a bright outpatient suite",
    icon: Stethoscope,
    badgeTitle: "Queue-aware booking",
    badgeSubtitle: "Pick an open slot with live wait visibility",
    objectPosition: "76% 20%",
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
  const touchStartRef = useRef(null);

  const totalSlides = HERO_SLIDES.length;
  const activeSlide = HERO_SLIDES[activeIndex];
  const SlideIcon = activeSlide.icon;
  const isPaused = isHovered || isFocused || prefersReducedMotion;

  const goToSlide = useCallback((nextIndex, dir) => {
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
    if (isPaused) return undefined;
    const timer = window.setInterval(() => {
      setDirection(1);
      setActiveIndex((current) => (current + 1) % totalSlides);
    }, AUTOPLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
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

  const handleBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsFocused(false);
    }
  };

  return (
    <motion.div
      className={`hero-visual hero-carousel hero-carousel-fullwidth${isPaused ? " is-paused" : ""}`}
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured medical care team"
      initial={prefersReducedMotion ? false : { opacity: 0.96 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={(event) => {
        if (typeof event.target?.matches === "function" && event.target.matches(":focus-visible")) {
          setIsFocused(true);
        }
      }}
      onBlurCapture={handleBlur}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="hero-carousel-stage" aria-live="off">
        <AnimatePresence initial={false} custom={direction} mode="sync">
          <motion.div
            key={activeSlide.id}
            custom={direction}
            className="hero-carousel-slide"
            initial={prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, x: direction >= 0 ? 56 : -56 }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, x: direction >= 0 ? -56 : 56 }}
            transition={{
              duration: prefersReducedMotion ? 0.16 : 0.45,
              ease: [0.16, 1, 0.3, 1],
            }}
          >
            <img
              className="hero-team-photo"
              src={activeSlide.image}
              alt={activeSlide.alt}
              style={{ objectPosition: activeSlide.objectPosition }}
              referrerPolicy="no-referrer"
            />
          </motion.div>
        </AnimatePresence>
      </div>

      <span className="hero-full-scrim" aria-hidden="true" />

      <div className="hero-slide-caption" aria-live="polite">
        <span className="rating-star" aria-hidden="true">
          <SlideIcon className="h-4 w-4" strokeWidth={1.9} />
        </span>
        <span>
          <strong>{activeSlide.badgeTitle}</strong>
          <small>{activeSlide.badgeSubtitle}</small>
        </span>
      </div>

      <button
        type="button"
        className="hero-slider-arrow prev"
        onClick={showPrevious}
        aria-label="Previous slide"
      >
        <ChevronLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </button>

      <button
        type="button"
        className="hero-slider-arrow next"
        onClick={showNext}
        aria-label="Next slide"
      >
        <ChevronRight className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </button>

      <div className="hero-slider-dots" role="tablist" aria-label="Choose featured slide">
        {HERO_SLIDES.map((slide, index) => {
          const selected = index === activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={`Slide ${index + 1} of ${totalSlides}: ${slide.badgeTitle}`}
              className={`hero-slider-dot${selected ? " active" : ""}`}
              onClick={() => goToSlide(index, index >= activeIndex ? 1 : -1)}
            />
          );
        })}
      </div>
    </motion.div>
  );
}
