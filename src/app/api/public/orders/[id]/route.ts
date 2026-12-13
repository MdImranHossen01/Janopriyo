import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectToDatabase from '@/lib/db';
import Order from '@/models/Order';
import GlobalSettings from '@/models/GlobalSettings';
import { getStorefrontReseller } from '@/lib/resellerStore';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: 'Order not found' }, { status: 404 });
    }

    await connectToDatabase();
    const storefrontReseller = await getStorefrontReseller(req);

    // Multi-tenant isolation: reseller storefront only sees its own orders;
    // Mother store only sees Mother store orders.
    const storeScopeFilter: Record<string, any> = storefrontReseller
      ? { storefrontResellerId: storefrontReseller._id }
      : {
          $or: [
            { storefrontResellerId: { $exists: false } },
            { storefrontResellerId: null },
          ],
          orderSource: { $ne: 'reseller_storefront' },
        };

    const order = await Order.findOne({
      _id: id,
      deletedAt: null,
      ...storeScopeFilter,
    })
      .populate(
        'storefrontResellerId',
        'storeName logoUrl email phone address subdomain customDomain'
      )
      .lean();

    if (!order) {
      return NextResponse.json({ message: 'Order not found' }, { status: 404 });
    }

    let settings: any = null;
    if (storefrontReseller) {
      const r: any = storefrontReseller;
      settings = {
        brandName: r.storeName || 'Store',
        logoUrl: r.logoUrl || '',
        contact: {
          phone: r.phone || '',
          email: r.email || '',
          address: r.address || '',
        },
        paymentConfig: undefined,
      };
    } else {
      const rawSettings: any = await GlobalSettings.findOne()
        .sort({ updatedAt: -1 })
        .lean();
      if (rawSettings) {
        settings = {
          brandName: rawSettings.brandName,
          logoUrl: rawSettings.logoUrl,
          contact: rawSettings.contact,
          paymentConfig: rawSettings.paymentConfig
            ? {
                activeMethod: rawSettings.paymentConfig.activeMethod,
              }
            : undefined,
        };
      }
    }

    return NextResponse.json({ order, settings });
  } catch (error: any) {
    console.error('Error fetching public order invoice:', error);
    return NextResponse.json(
      { message: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
