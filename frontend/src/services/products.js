export const products = [
  {
    id: 'p1',
    name: 'The Rosalie Midi Dress',
    category: 'Dresses',
    price: 3490,
    oldPrice: 4290,
    badge: 'Bestseller',
    image:
      'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=85',
    description:
      'A graceful midi dress in a soft, flowing fabric. Made for celebrations, long lunches and everything in between.',
  },
  {
    id: 'p2',
    name: 'Linen Daydream Set',
    category: 'Co-ords',
    price: 2890,
    badge: 'New',
    image:
      'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=900&q=85',
    description: 'An easy two piece set crafted for slow mornings and sunlit afternoons.',
  },
  {
    id: 'p3',
    name: 'Petal Sleeve Blouse',
    category: 'Tops',
    price: 1890,
    image:
      'https://images.unsplash.com/photo-1564257577-9a9fcca4f9f?auto=format&fit=crop&w=900&q=85',
    description: 'A romantic blouse with delicate details and a relaxed, flattering fit.',
  },
  {
    id: 'p4',
    name: 'Sunday Best Jumpsuit',
    category: 'Jumpsuits',
    price: 3290,
    badge: 'Limited',
    image:
      'https://images.unsplash.com/photo-1548624149-f3234f8f7c2b?auto=format&fit=crop&w=900&q=85',
    description:
      'One beautiful piece, endless ways to wear it. Finished with thoughtful tailoring.',
  },
  {
    id: 'p5',
    name: 'Blush Hour Wrap Dress',
    category: 'Dresses',
    price: 3790,
    image:
      'https://images.unsplash.com/photo-1585487000160-6ebcfceb0d03?auto=format&fit=crop&w=900&q=85',
    description: 'A wrap silhouette that moves with you, in a timeless blush tone.',
  },
  {
    id: 'p6',
    name: 'Soft Focus Knit Top',
    category: 'Tops',
    price: 1590,
    image:
      'https://images.unsplash.com/photo-1551163943-3f6a855d1153?auto=format&fit=crop&w=900&q=85',
    description: 'Your new everyday favourite. Soft, versatile and made to be lived in.',
  },
  {
    id: 'p7',
    name: 'Golden Hour Co-ord',
    category: 'Co-ords',
    price: 3190,
    badge: 'Bestseller',
    image:
      'https://images.unsplash.com/photo-1551232864-3f0890e580d9?auto=format&fit=crop&w=900&q=85',
    description: 'A polished set with a relaxed spirit, perfect from day to evening.',
  },
  {
    id: 'p8',
    name: 'The Little Occasion Dress',
    category: 'Dresses',
    price: 3990,
    image:
      'https://images.unsplash.com/photo-1566174053879-31528523f8ae?auto=format&fit=crop&w=900&q=85',
    description: 'A keepsake occasion dress designed for your most memorable days.',
  },
];
export const categories = [
  {
    name: 'Dresses',
    count: '12 styles',
    image:
      'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=85',
  },
  {
    name: 'Everyday Tops',
    count: '08 styles',
    image:
      'https://images.unsplash.com/photo-1564257577-9a9fcca4f9f?auto=format&fit=crop&w=900&q=85',
  },
  {
    name: 'Co-ord Sets',
    count: '06 styles',
    image:
      'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=900&q=85',
  },
];

// Frontend-only examples for the New Arrivals layout. These are not client inventory.
export const demoProducts = [
  {
    id: 'demo-designer-saree',
    name: 'Designer Saree',
    category: 'Sarees',
    categorySlug: 'sarees',
    price: 5490,
    oldPrice: 6490,
    image: '',
    imageAlt: 'Temporary placeholder artwork for demo Designer Saree',
    description: 'A sample product entry used to preview the New Arrivals layout.',
    isDemo: true,
  },
  {
    id: 'demo-party-wear-lehenga',
    name: 'Party Wear Lehenga',
    category: 'Party Wear',
    categorySlug: 'party-wear',
    price: 8990,
    oldPrice: 10990,
    image: '',
    imageAlt: 'Temporary placeholder artwork for demo Party Wear Lehenga',
    description: 'A sample product entry used to preview the New Arrivals layout.',
    isDemo: true,
  },
  {
    id: 'demo-elegant-salwar-suit',
    name: 'Elegant Salwar Suit',
    category: 'Salwar Suits',
    categorySlug: 'salwar-suits',
    price: 4290,
    oldPrice: 4990,
    image: '',
    imageAlt: 'Temporary placeholder artwork for demo Elegant Salwar Suit',
    description: 'A sample product entry used to preview the New Arrivals layout.',
    isDemo: true,
  },
  {
    id: 'demo-designer-kurti',
    name: 'Designer Kurti',
    category: 'Kurtis',
    categorySlug: 'kurtis',
    price: 2490,
    oldPrice: null,
    image: '',
    imageAlt: 'Temporary placeholder artwork for demo Designer Kurti',
    description: 'A sample product entry used to preview the New Arrivals layout.',
    isDemo: true,
  },
];

// Separate frontend-only examples for Best Sellers; these are not client inventory.
export const demoBestSellers = [
  {
    id: 'demo-bestseller-silk-saree',
    name: 'Silk Saree',
    category: 'Sarees',
    categorySlug: 'sarees',
    price: 6790,
    oldPrice: 7990,
    image: '',
    imageAlt: 'Temporary placeholder artwork for demo Silk Saree',
    description: 'A sample product entry used to preview the Best Sellers layout.',
    isDemo: true,
  },
  {
    id: 'demo-bestseller-designer-lehenga',
    name: 'Designer Lehenga',
    category: 'Lehengas',
    categorySlug: 'lehengas',
    price: 12490,
    oldPrice: 14990,
    image: '',
    imageAlt: 'Temporary placeholder artwork for demo Designer Lehenga',
    description: 'A sample product entry used to preview the Best Sellers layout.',
    isDemo: true,
  },
  {
    id: 'demo-bestseller-party-wear-suit',
    name: 'Party Wear Suit',
    category: 'Salwar Suits',
    categorySlug: 'salwar-suits',
    price: 5890,
    oldPrice: 6990,
    image: '',
    imageAlt: 'Temporary placeholder artwork for demo Party Wear Suit',
    description: 'A sample product entry used to preview the Best Sellers layout.',
    isDemo: true,
  },
  {
    id: 'demo-bestseller-elegant-kurti',
    name: 'Elegant Kurti',
    category: 'Kurtis',
    categorySlug: 'kurtis',
    price: 2790,
    oldPrice: null,
    image: '',
    imageAlt: 'Temporary placeholder artwork for demo Elegant Kurti',
    description: 'A sample product entry used to preview the Best Sellers layout.',
    isDemo: true,
  },
];
