import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import connectToDatabase from '@/lib/db';
import LandingPage from '@/models/LandingPage';
import Product from '@/models/Product';
import { getCachedSettings } from '@/lib/data-fetching';

// We will build these components next
import HeroSection from '@/app/(public)/lp/[slug]/_components/HeroSection';
import ProductShowcase from '@/app/(public)/lp/[slug]/_components/ProductShowcase';
import FeaturesGrid from '@/app/(public)/lp/[slug]/_components/FeaturesGrid';
import OrderForm from '@/app/(public)/lp/[slug]/_components/OrderForm';
import TestimonialsSection from '@/app/(public)/lp/[slug]/_components/TestimonialsSection';
import VideoSection from '@/app/(public)/lp/[slug]/_components/VideoSection';
import FAQSection from '@/app/(public)/lp/[slug]/_components/FAQSection';
import ContentBlock from '@/app/(public)/lp/[slug]/_components/ContentBlock';
import FloatingLPBar from '@/app/(public)/lp/[slug]/_components/FloatingLPBar';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await connectToDatabase();
  const { slug } = await params;
  const page = await LandingPage.findOne({ slug, resellerId: null });
  
  if (!page) return { title: 'Page Not Found' };

  return {
    title: page.seoConfig?.metaTitle || page.title,
    description: page.seoConfig?.metaDescription || page.description,
    openGraph: {
      images: page.seoConfig?.ogImage ? [page.seoConfig.ogImage] : [],
    }
  };
}

export default async function PublicLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  await connectToDatabase();
  const { slug } = await params;
  const page = await LandingPage.findOne({ slug, resellerId: null });
  const settings = await getCachedSettings();

  if (!page || !page.isActive) {
    notFound();
  }

  // Tracking view (non-blocking)
  LandingPage.updateOne({ _id: page._id }, { $inc: { viewCount: 1 } })
    .catch(err => console.error('Failed to track view:', err));

  // Ensure there is always a Direct Order Form on the page (at the very bottom by default)
  const sections = (page.sections || []).map((s: any) =>
    typeof s?.toObject === 'function' ? s.toObject() : { ...s }
  );
  const hasOrderForm = sections.some((s: any) => s.type === 'order_form');
  
  const productShowcases = sections.filter((s: any) => s.type === 'product_showcase');
  const productShowcaseCount = productShowcases.length;

  if (!hasOrderForm) {
    const productShowcase = productShowcaseCount === 1 ? productShowcases[0] : null;
    const productDetails = productShowcase?.content ? {
      productId: productShowcase.content.productId || '',
      productName: productShowcase.content.title || '',
      price: productShowcase.content.salePrice || productShowcase.content.price || 0,
      productImage: productShowcase.content.image || '',
    } : {};

    sections.push({
      id: 'default-order-form-section',
      type: 'order_form',
      content: {
        title: 'অর্ডার করতে নিচের ফর্মটি পূরণ করুন',
        buttonText: 'অর্ডার নিশ্চিত করুন',
        showQuantity: true,
        defaultQuantity: 1,
        paymentInstructions: 'ডেলিভারি ম্যানের কাছে টাকা পেমেন্ট করুন।',
        ...productDetails
      },
      styles: {
        paddingTop: 'py-12',
        paddingBottom: 'py-24',
      }
    });
  } else {
    const idx = sections.findIndex((s: any) => s.type === 'order_form');
    if (idx !== -1) {
      if (productShowcaseCount > 1) {
        sections[idx] = {
          ...sections[idx],
          content: {
            ...sections[idx].content,
            productId: '',
            productName: '',
            price: 0,
            productImage: '',
          },
        };
      } else if (!sections[idx].content?.productId && productShowcaseCount === 1) {
        const productShowcase = productShowcases[0];
        if (productShowcase?.content) {
          sections[idx] = {
            ...sections[idx],
            content: {
              ...sections[idx].content,
              productId: productShowcase.content.productId || '',
              productName: productShowcase.content.title || '',
              price: productShowcase.content.salePrice || productShowcase.content.price || 0,
              productImage: productShowcase.content.image || '',
            }
          };
        }
      }
    }
  }

  // Hydrate missing product image, isFreeDelivery & variants server-side from linked Product
  const lpProductIds = Array.from(
    new Set(
      sections
        .map((s: any) => s?.content?.productId)
        .filter((id: any) => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id))
    )
  );
  if (lpProductIds.length > 0) {
    const prodDocs = await Product.find({ _id: { $in: lpProductIds } })
      .select('_id isFreeDelivery images variants')
      .lean();
    const prodMap = new Map<string, { isFreeDelivery: boolean; firstImage: string; variants: any[] }>(
      prodDocs.map((p: any) => [
        String(p._id),
        {
          isFreeDelivery: Boolean(p.isFreeDelivery),
          firstImage: Array.isArray(p.images) && p.images[0] ? String(p.images[0]) : '',
          variants: Array.isArray(p.variants)
            ? p.variants.map((v: any) => ({
                color: v.color || '',
                size: v.size || '',
                price: Number(v.price) || 0,
                salePrice: v.salePrice !== undefined && v.salePrice !== null ? Number(v.salePrice) : undefined,
                stock: Number(v.stock ?? 0),
                image: v.image || (Array.isArray(v.images) && v.images[0] ? String(v.images[0]) : ''),
              }))
            : [],
        },
      ])
    );
    const isMissingImg = (u?: string) => !u || !String(u).trim() || String(u).includes('product-placeholder');
    for (let i = 0; i < sections.length; i++) {
      const pid = sections[i]?.content?.productId;
      const meta = pid ? prodMap.get(String(pid)) : undefined;
      if (meta) {
        const curContent = sections[i].content || {};
        const validExisting = !isMissingImg(curContent.image)
          ? curContent.image
          : !isMissingImg(curContent.productImage)
          ? curContent.productImage
          : '';
        const fallbackImg = validExisting || meta.firstImage;
        sections[i] = {
          ...sections[i],
          content: {
            ...curContent,
            isFreeDelivery: meta.isFreeDelivery,
            variants: meta.variants,
            ...(sections[i].type === 'product_showcase' && isMissingImg(curContent.image) && fallbackImg
              ? { image: fallbackImg }
              : {}),
            ...(sections[i].type === 'order_form' && isMissingImg(curContent.productImage) && fallbackImg
              ? { productImage: fallbackImg }
              : {}),
          },
        };
      }
    }
  }

  const orderFormIdx = sections.findIndex((s: any) => s.type === 'order_form');
  if (orderFormIdx !== -1 && productShowcaseCount > 0) {
    const availableProducts = sections
      .filter((s: any) => s.type === 'product_showcase' && s.content?.productId)
      .map((s: any) => ({
        productId: s.content.productId,
        productName: s.content.title || '',
        price: s.content.salePrice || s.content.price || 0,
        productImage: s.content.image || '',
        isFreeDelivery: Boolean(s.content.isFreeDelivery),
        variants: Array.isArray(s.content.variants) ? s.content.variants : [],
      }));
    sections[orderFormIdx] = {
      ...sections[orderFormIdx],
      content: {
        ...sections[orderFormIdx].content,
        availableProducts,
        requireExplicitSelection: productShowcaseCount > 1,
      },
    };
  }

  return (
    <div className="min-h-screen bg-white pb-20 md:pb-24">
      {sections.map((section: any) => {
        const SectionComponent = getComponent(section.type);
        if (!SectionComponent) return null;

        return (
          <section 
            key={section.id} 
            style={{ backgroundColor: section.styles?.backgroundColor }}
            className={section.styles?.paddingTop || 'py-12'}
          >
            <SectionComponent 
              content={section.content} 
              styles={section.styles} 
              settings={settings}
              productShowcaseCount={productShowcaseCount}
            />
          </section>
        );
      })}
      <FloatingLPBar 
        whatsappNumber={settings?.socialLinks?.whatsapp} 
        productShowcaseCount={productShowcaseCount}
      />
    </div>
  );
}

function getComponent(type: string) {
  switch (type) {
    case 'hero': return HeroSection;
    case 'product_showcase': return ProductShowcase;
    case 'features': return FeaturesGrid;
    case 'order_form': return OrderForm;
    case 'testimonials': return TestimonialsSection;
    case 'video': return VideoSection;
    case 'faq': return FAQSection;
    case 'content_block': return ContentBlock;
    default: return null;
  }
}
