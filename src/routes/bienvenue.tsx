import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Compass, Gift, PauseCircle, PlayCircle, PlusCircle, UserRound } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";

import mosaique from "@/assets/bienvenue-mosaique.webp";
import logo from "@/assets/panu-logo-320.webp";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { PhoneButton } from "@/components/auth/PhoneButton";
import { WelcomeCarousel, WelcomeChips } from "@/components/auth/WelcomeShowcase";
import { LegalFooter } from "@/components/layout/LegalFooter";
import { useAuth } from "@/hooks/useAuth";
import { WELCOME_CREDITS } from "@/lib/credits";
import { DISCOVER_KEY } from "@/lib/discover";

export const Route = createFileRoute("/bienvenue")({
  head: () => ({
    meta: [
      { title: "PANU — Connecter, partager et grandir ensemble" },
      {
        name: "description",
        content: `Rejoignez PANU : réseau social, vidéos, LIVE, messagerie et Studio IA réunis sur une plateforme africaine. ${WELCOME_CREDITS} crédits IA offerts à l'inscription.`,
      },
      { property: "og:title", content: "PANU — Connecter, partager et grandir ensemble" },
      {
        property: "og:description",
        content: "Découvrez un monde de contenus, de partage et d'opportunités sur PANU.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BienvenuePage,
});

/** Choix « Réduire les animations » fait sur l'écran de bienvenue (avant d'avoir un compte). */
const MOTION_KEY = "panu_welcome_motion";

const CTA = "welcome-cta relative flex min-h-14 w-full items-center justify-center gap-3 rounded-full px-12 text-base font-semibold";

function Chevron() {
  return <ChevronRight aria-hidden className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2" />;
}

function BienvenuePage() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  // Décidé après le montage : le serveur ne connaît pas le réglage d'animation du visiteur.
  const [motion, setMotion] = useState(false);

  useEffect(() => {
    if (!loading && session) void navigate({ to: "/", replace: true });
  }, [loading, session, navigate]);

  useEffect(() => {
    const stored = window.localStorage.getItem(MOTION_KEY);
    const prefersLess =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset["motion"] === "reduce";
    setMotion(stored ? stored === "on" : !prefersLess);
  }, []);

  function toggleMotion() {
    const next = !motion;
    setMotion(next);
    window.localStorage.setItem(MOTION_KEY, next ? "on" : "off");
  }

  function discover() {
    window.localStorage.setItem(DISCOVER_KEY, "1");
    void navigate({ to: "/" });
  }

  return (
    <div
      data-welcome-motion={motion ? "on" : "off"}
      className="welcome-night relative isolate flex min-h-dvh w-full flex-col overflow-hidden lg:flex-row"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <span className="welcome-orb welcome-orb-a -left-1/4 top-[-10%] size-[34rem]" />
        <span className="welcome-orb welcome-orb-b -right-1/4 bottom-[-5%] size-[38rem]" />
      </div>

      <button
        type="button"
        onClick={toggleMotion}
        className="absolute right-3 top-3 z-20 flex min-h-9 items-center gap-1.5 rounded-full border border-foreground/20 bg-background/60 px-3 text-xs font-semibold text-foreground backdrop-blur-sm"
      >
        {motion ? <PauseCircle className="size-4" aria-hidden /> : <PlayCircle className="size-4" aria-hidden />}
        {motion ? "Réduire les animations" : "Activer les animations"}
      </button>

      {/* Scène : visuels, logo et présentation */}
      <section className="relative flex min-h-[22rem] flex-1 flex-col items-center justify-end px-5 pb-2 pt-12 text-center lg:min-h-dvh lg:justify-center lg:px-10 lg:pb-10">
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[62%] overflow-hidden lg:h-[70%]">
          <img
            src={mosaique}
            alt=""
            width={768}
            height={864}
            fetchPriority="high"
            decoding="async"
            className="welcome-mosaic size-full object-cover opacity-70"
          />
        </div>

        <div className="relative flex w-full max-w-md flex-col items-center">
          <div className="relative flex h-40 w-full items-center justify-center sm:h-52 lg:h-60" style={{ perspective: "800px" }}>
            <span aria-hidden className="welcome-ring size-56 sm:size-64 lg:size-80" />
            <span aria-hidden className="welcome-ring welcome-ring-b size-44 sm:size-52 lg:size-64" />
            <WelcomeChips />
            <img
              src={logo}
              alt="Logo PANU"
              width={320}
              height={320}
              fetchPriority="high"
              className="welcome-logo welcome-rise relative size-28 rounded-[24%] sm:size-32 lg:size-40"
            />
          </div>

          <h1
            className="welcome-rise font-display text-5xl font-extrabold tracking-tight text-foreground sm:text-6xl lg:text-7xl"
            style={{ "--delay": "0.1s" } as CSSProperties}
          >
            PANU
          </h1>
          <p
            className="welcome-rise mt-1 font-display text-lg font-semibold text-foreground sm:text-xl lg:text-2xl"
            style={{ "--delay": "0.2s" } as CSSProperties}
          >
            Connecter <span aria-hidden className="mx-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" /> Partager <span aria-hidden className="mx-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" /> Grandir
          </p>
          <p
            className="welcome-rise mt-2 max-w-sm text-[0.9375rem] leading-snug text-foreground/80 lg:text-base"
            style={{ "--delay": "0.3s" } as CSSProperties}
          >
            Réseau social, vidéos, LIVE, messagerie et services numériques : un monde de contenus, de partage et
            d'opportunités.
          </p>

          <WelcomeCarousel playing={motion} className="welcome-rise mt-3" />
        </div>
      </section>

      {/* Accès : connexion, inscription, découverte */}
      <section className="relative flex flex-col items-center px-5 pb-6 pt-2 lg:min-h-dvh lg:w-[30rem] lg:shrink-0 lg:justify-center lg:border-l lg:border-foreground/10 lg:bg-background/40 lg:px-10 lg:pt-16 xl:w-[34rem]">
        <div className="w-full max-w-md space-y-2.5">
          <Link to="/connexion" className={`${CTA} welcome-gold justify-start pl-3 text-gold-foreground`}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gold-foreground/90 text-gold">
              <UserRound className="size-5" aria-hidden />
            </span>
            <span className="text-left leading-tight">
              <span className="block font-bold">Se connecter</span>
              <span className="block text-xs font-medium opacity-80">Accédez à votre compte</span>
            </span>
            <Chevron />
          </Link>

          <div className="relative text-background">
            <GoogleButton recordsConsent className="welcome-cta h-14 px-12 text-base" />
            <Chevron />
          </div>

          <PhoneButton className="welcome-cta min-h-14 border-foreground/25 bg-background/50 px-12 text-base text-foreground" />

          <Link to="/inscription" className={`${CTA} bg-brand text-primary-foreground shadow-glow`}>
            <PlusCircle className="size-5" aria-hidden />
            Créer un compte
            <Chevron />
          </Link>

          <p className="flex items-center justify-center gap-2 text-center text-xs font-semibold text-gold">
            <Gift className="size-4 shrink-0" aria-hidden />
            {WELCOME_CREDITS} crédits offerts à l'inscription pour tester le Studio IA
          </p>

          <div className="flex items-center gap-3 text-xs text-foreground/70">
            <span className="h-px flex-1 bg-foreground/20" /> Ou <span className="h-px flex-1 bg-foreground/20" />
          </div>

          <button
            type="button"
            onClick={discover}
            className={`${CTA} border border-accent/70 bg-background/40 text-foreground`}
          >
            <Compass className="size-5" aria-hidden />
            Découvrir PANU
            <Chevron />
          </button>

          <p className="pt-1 text-center text-[0.6875rem] leading-relaxed text-muted-foreground">
            En continuant, vous acceptez nos{" "}
            <Link to="/conditions" className="font-semibold text-accent underline">
              Conditions d'utilisation
            </Link>{" "}
            et notre{" "}
            <Link to="/confidentialite" className="font-semibold text-accent underline">
              Politique de confidentialité
            </Link>
            .
          </p>
          <LegalFooter />
        </div>
      </section>
    </div>
  );
}
