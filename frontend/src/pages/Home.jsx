import HeroSlider from '../components/HeroSlider';
import ShopByCategory from '../components/ShopByCategory';
import NewArrivals from '../components/NewArrivals';
import BestSellers from '../components/BestSellers';
import BrandIntroduction from '../components/BrandIntroduction';
import Testimonials from '../components/Testimonials';
import ProductSection from '../components/ProductSection';
import PromoBanner from '../components/PromoBanner';
export default function Home() {
  return (
    <>
      <HeroSlider />
      <ShopByCategory />
      <NewArrivals />
      <BestSellers />
      <BrandIntroduction />
      <Testimonials />
      <ProductSection />
      <PromoBanner />
    </>
  );
}
