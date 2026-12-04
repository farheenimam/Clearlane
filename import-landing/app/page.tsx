import SmoothScroll from "@/components/SmoothScroll";
import Nav from "@/components/Nav";
import Hero from "@/components/hero/Hero";
import About from "@/components/sections/About";
import Problem from "@/components/sections/Problem";
import How from "@/components/sections/How";
import Intelligence from "@/components/sections/Intelligence";
import Compliance from "@/components/sections/Compliance";
import WhatsApp from "@/components/sections/WhatsApp";
import Differentiators from "@/components/sections/Differentiators";
import FinalCta from "@/components/sections/FinalCta";
import Footer from "@/components/Footer";

export default function Page() {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="ambient" aria-hidden="true" />
      <SmoothScroll />
      <Nav />
      <main id="main">
        <Hero />
        <About />
        <Problem />
        <How />
        <Intelligence />
        <Compliance />
        <WhatsApp />
        <Differentiators />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
