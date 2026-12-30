import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { logStaffActivity, buildFieldDiffs, formatDiffSummary, ACTIONS } from '@/lib/activityLogger';
import connectToDatabase from '@/lib/db';
import User from '@/models/User';
import Order from '@/models/Order'; // Import to ensure model is registered
import { sanitizeAdminPermissions, hasAdminApiAccess } from '@/lib/admin-permissions';

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (
      !session ||
      !hasAdminApiAccess(session, [
        '/admin/users',
        '/admin/users?role=user',
        '/admin/users?role=reseller',
        '/admin/users?role=admin',
        '/admin/users?role=manager',
        '/admin/users?role=moderator',
      ])
    ) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const limit = Math.max(1, parseInt(searchParams.get('limit') || '20'));
    const search = searchParams.get('search') || '';
    const roleParam = searchParams.get('role');
    const sourceParam = searchParams.get('source') || 'mother'; // 'mother' | 'all' | resellerId
    const eligibleWarehouseManagers = searchParams.get('eligibleWarehouseManagers') === 'true';

    await connectToDatabase();

    if (eligibleWarehouseManagers) {
      const staffUsers = await User.find({
        $or: [
          { role: { $in: ['super_admin', 'admin', 'manager', 'moderator', 'store_manager'] } },
          { isWarehouseManager: true },
        ],
      })
        .select('_id name email phone role isWarehouseManager')
        .sort({ role: 1, name: 1 })
        .limit(200)
        .lean();

      return NextResponse.json({ users: staffUsers });
    }
    const mongoose = (await import('mongoose')).default;
    const Reseller = mongoose.models.Reseller || (await import('@/models/Reseller')).default;

    const matchQuery: any = { role: { $ne: 'super_admin' as const } };
    if (roleParam && roleParam !== 'all' && roleParam !== 'super_admin') {
      matchQuery.role = { $eq: roleParam, $ne: 'super_admin' as const };
    }

    if (search) {
      matchQuery.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } }
      ];
    }

    let orderPipelineMatch: any = {};

    if (roleParam === 'user' || !roleParam || roleParam === 'all') {
      if (sourceParam === 'mother') {
        // Find users who registered on Mother shop or placed mother orders
        const motherOrderedUserIds = await Order.distinct('user', {
          $or: [
            { storefrontResellerId: null },
            { storefrontResellerId: { $exists: false } },
          ],
          orderSource: { $ne: 'reseller_storefront' },
          user: { $ne: null },
        });

        const motherOrConditions: any[] = [
          { registeredVia: { $in: [null, undefined] }, resellerId: { $in: [null, undefined] } },
        ];
        if (motherOrderedUserIds.length > 0) {
          motherOrConditions.push({ _id: { $in: motherOrderedUserIds } });
        }

        matchQuery.$and = matchQuery.$and || [];
        matchQuery.$and.push({ $or: motherOrConditions });

        orderPipelineMatch = {
          $expr: { $eq: ['$user', '$$userId'] },
          $or: [
            { storefrontResellerId: null },
            { storefrontResellerId: { $exists: false } },
          ],
          orderSource: { $ne: 'reseller_storefront' },
        };
      } else if (sourceParam !== 'all' && mongoose.Types.ObjectId.isValid(sourceParam)) {
        // Specific reseller store
        const targetResellerId = new mongoose.Types.ObjectId(sourceParam);
        const resellerOrderedUserIds = await Order.distinct('user', {
          storefrontResellerId: targetResellerId,
          user: { $ne: null },
        });

        const resellerOrConditions: any[] = [
          { registeredVia: targetResellerId },
        ];
        if (resellerOrderedUserIds.length > 0) {
          resellerOrConditions.push({ _id: { $in: resellerOrderedUserIds } });
        }

        matchQuery.$and = matchQuery.$and || [];
        matchQuery.$and.push({ $or: resellerOrConditions });

        orderPipelineMatch = {
          $expr: { $eq: ['$user', '$$userId'] },
          storefrontResellerId: targetResellerId,
        };
      } else {
        // 'all' stores: calculate all orders
        orderPipelineMatch = {
          $expr: { $eq: ['$user', '$$userId'] },
        };
      }
    } else {
      orderPipelineMatch = {
        $expr: { $eq: ['$user', '$$userId'] },
      };
    }

    const totalCount = await User.countDocuments(matchQuery);

    // Aggregate users with their order stats and store origin
    const users = await User.aggregate([
      { $match: matchQuery },
      { $sort: { createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      {
        $lookup: {
          from: 'orders',
          let: { userId: '$_id' },
          pipeline: [
            { $match: orderPipelineMatch },
          ],
          as: 'userOrders',
        },
      },
      {
        $lookup: {
          from: 'resellers',
          localField: 'registeredVia',
          foreignField: '_id',
          as: 'resellerStore',
        },
      },
      {
        $project: {
          name: 1,
          email: 1,
          role: 1,
          adminPermissions: 1,
          image: 1,
          createdAt: 1,
          phone: 1,
          addresses: 1,
          lastActive: 1,
          registeredVia: 1,
          storeOrigin: {
            $cond: {
              if: { $gt: [{ $size: '$resellerStore' }, 0] },
              then: { $arrayElemAt: ['$resellerStore.storeName', 0] },
              else: 'Mother Shop',
            },
          },
          totalOrders: { $size: '$userOrders' },
          totalSpent: { $sum: '$userOrders.totalAmount' },
          lastOrderDate: { $max: '$userOrders.createdAt' },
        },
      },
    ]);

    const activeResellers = await Reseller.find({ status: 'active' })
      .select('_id storeName subdomain customDomain')
      .lean();

    return NextResponse.json({
      users,
      totalCount,
      page,
      totalPages: Math.ceil(totalCount / limit),
      activeResellers,
      currentSource: sourceParam,
    });
  } catch (error) {
    console.error('Fetch Users Error:', error);
    return NextResponse.json({ message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    const currentUserRole = (session?.user as any)?.role;
    
    // Both admin and super_admin can manually assign admins by email or phone
    if (!session || (currentUserRole !== 'super_admin' && currentUserRole !== 'admin')) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const { email, emailOrPhone, name, password, image, role, adminPermissions } = await req.json();
    const identifier = (emailOrPhone || email || '').trim();

    if (!identifier) {
      return NextResponse.json({ message: 'Email or Mobile Number is required' }, { status: 400 });
    }

    const allowedRoles = ['admin', 'manager', 'moderator', 'store_manager', 'user'];
    const targetRole = allowedRoles.includes(role) ? role : 'admin';
    const isStaffRole = targetRole === 'manager' || targetRole === 'moderator';
    const sanitizedPermissions = isStaffRole && Array.isArray(adminPermissions)
      ? sanitizeAdminPermissions(adminPermissions)
      : undefined;
    if (isStaffRole && Array.isArray(adminPermissions) && sanitizedPermissions && sanitizedPermissions.length === 0) {
      return NextResponse.json(
        { message: 'Please select at least one menu permission for Manager/Moderator' },
        { status: 400 }
      );
    }
    const roleLabels: Record<string, string> = {
      admin: 'Admin',
      manager: 'Manager',
      moderator: 'Moderator',
      store_manager: 'Store Manager',
      user: 'User',
    };
    const roleDisplayName = roleLabels[targetRole] || targetRole;

    await connectToDatabase();

    const isEmail = identifier.includes('@');
    let user;

    if (isEmail) {
      if (!/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.[A-Za-z]{2,})+$/.test(identifier)) {
        return NextResponse.json({ message: 'Invalid email address' }, { status: 400 });
      }

      const normalizedEmail = identifier.toLowerCase();
      user = await User.findOne({ email: normalizedEmail }).select('+password');

      if (user) {
        if (user.role === 'super_admin' || user.email === 'imranshuvo101@gmail.com') {
          return NextResponse.json({ message: 'Cannot modify super_admin user role' }, { status: 403 });
        }
        user.role = targetRole;
        if (isStaffRole) {
          if (sanitizedPermissions !== undefined) {
            user.adminPermissions = sanitizedPermissions;
          }
        } else {
          user.adminPermissions = undefined;
        }
        if (name) user.name = name;
        if (image) user.image = image;
        if (password && password.length >= 6) user.password = password; // pre-save hook hashes password
        await user.save();
      } else {
        user = await User.create({
          name: name || normalizedEmail.split('@')[0],
          email: normalizedEmail,
          role: targetRole,
          ...(isStaffRole && sanitizedPermissions !== undefined ? { adminPermissions: sanitizedPermissions } : {}),
          image: image || undefined,
          ...(password && password.length >= 6 ? { password } : {})
        });
      }
    } else {
      const { normalizePhoneNumber } = await import('@/lib/utils');
      const normalizedPhone = normalizePhoneNumber(identifier);

      if (!normalizedPhone || normalizedPhone.length < 10) {
        return NextResponse.json({ message: 'Invalid mobile number. Please enter a valid 11-digit mobile number.' }, { status: 400 });
      }

      user = await User.findOne({
        $or: [
          { phone: normalizedPhone },
          { email: `${normalizedPhone}@${process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'guest.com'}` }
        ]
      }).select('+password');

      if (user) {
        if (user.role === 'super_admin' || user.email === 'imranshuvo101@gmail.com') {
          return NextResponse.json({ message: 'Cannot modify super_admin user role' }, { status: 403 });
        }
        user.role = targetRole;
        user.phone = normalizedPhone;
        if (isStaffRole) {
          if (sanitizedPermissions !== undefined) {
            user.adminPermissions = sanitizedPermissions;
          }
        } else {
          user.adminPermissions = undefined;
        }
        if (name) user.name = name;
        if (image) user.image = image;
        if (password && password.length >= 6) user.password = password;
        await user.save();
      } else {
        user = await User.create({
          name: name || `${roleDisplayName} ${normalizedPhone.slice(-4)}`,
          email: `${normalizedPhone}@${process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'guest.com'}`,
          phone: normalizedPhone,
          role: targetRole,
          ...(isStaffRole && sanitizedPermissions !== undefined ? { adminPermissions: sanitizedPermissions } : {}),
          image: image || undefined,
          ...(password && password.length >= 6 ? { password } : {})
        });
      }
    }

    await logStaffActivity(session, {
      action: ACTIONS.UPDATE_USER_ROLE,
      resource: 'User',
      resourceId: String(user._id),
      method: 'POST',
      summary: `Assigned ${roleDisplayName} role to ${user.email || user.phone || identifier}`,
      details: { targetEmail: user.email, targetPhone: user.phone, role: user.role },
    });

    return NextResponse.json({ 
      message: `Successfully assigned ${roleDisplayName} role to ${identifier}`,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        adminPermissions: user.adminPermissions,
      }
    });
  } catch (error) {
    console.error('Assign Admin Error:', error);
    return NextResponse.json({ message: 'Internal Server Error' }, { status: 500 });
  }
}


export async function PATCH(req: NextRequest) {
  try {
    const session = await auth();
    const currentUserRole = (session?.user as any)?.role;
    
    if (!session || (currentUserRole !== 'admin' && currentUserRole !== 'super_admin')) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const { userId, role, isWarehouseManager, adminPermissions } = await req.json();

    if (!userId) {
      return NextResponse.json({ message: 'Invalid data' }, { status: 400 });
    }

    const hasRoleUpdate = role !== undefined;
    const hasWarehouseFlagUpdate = typeof isWarehouseManager === 'boolean';
    const hasPermissionsUpdate = Array.isArray(adminPermissions);

    if (!hasRoleUpdate && !hasWarehouseFlagUpdate && !hasPermissionsUpdate) {
      return NextResponse.json({ message: 'Invalid data' }, { status: 400 });
    }

    if (hasRoleUpdate && !['user', 'admin', 'manager', 'moderator', 'store_manager'].includes(role)) {
      return NextResponse.json({ message: 'Invalid role' }, { status: 400 });
    }

    await connectToDatabase();

    // Find the user to update
    const userToUpdate = await User.findOne({ _id: userId });

    if (!userToUpdate) {
      return NextResponse.json({ message: 'User not found' }, { status: 404 });
    }

    const beforeUserSnapshot = {
      role: userToUpdate.role,
      isWarehouseManager: Boolean(userToUpdate.isWarehouseManager),
    };

    // Prevent changing role of super_admin (but allow toggling isWarehouseManager without changing role)
    if (hasRoleUpdate) {
      if (userToUpdate.role === 'super_admin') {
        return NextResponse.json({ message: 'Cannot change role of super_admin' }, { status: 403 });
      }
      userToUpdate.role = role;
      if (role === 'store_manager') {
        userToUpdate.isWarehouseManager = true;
      }
      if (role === 'manager' || role === 'moderator') {
        if (hasPermissionsUpdate) {
          userToUpdate.adminPermissions = sanitizeAdminPermissions(adminPermissions);
        }
      } else {
        userToUpdate.adminPermissions = undefined;
      }
    } else if (hasPermissionsUpdate && (userToUpdate.role === 'manager' || userToUpdate.role === 'moderator')) {
      userToUpdate.adminPermissions = sanitizeAdminPermissions(adminPermissions);
    }

    if (hasWarehouseFlagUpdate) {
      userToUpdate.isWarehouseManager = isWarehouseManager;
    }

    await userToUpdate.save();

    const userChanges = buildFieldDiffs(
      beforeUserSnapshot,
      { role: userToUpdate.role, isWarehouseManager: Boolean(userToUpdate.isWarehouseManager) },
      [
        { field: 'role', label: 'Role' },
        { field: 'isWarehouseManager', label: 'Store Manager Access' },
      ]
    );
    const targetLabel = userToUpdate.email || userToUpdate.name || String(userToUpdate._id);

    await logStaffActivity(session, {
      action: ACTIONS.UPDATE_USER_ROLE,
      resource: 'User',
      resourceId: String(userToUpdate._id),
      method: 'PATCH',
      summary: formatDiffSummary(`Updated ${targetLabel}`, userChanges, `Updated user ${targetLabel}`),
      changes: userChanges,
      details: { targetEmail: userToUpdate.email, role: userToUpdate.role, isWarehouseManager: Boolean(userToUpdate.isWarehouseManager) },
    });

    return NextResponse.json({
      message: hasRoleUpdate
        ? `User role updated to ${role} successfully`
        : `Store manager status updated successfully`,
      isWarehouseManager: Boolean(userToUpdate.isWarehouseManager),
    });
  } catch (error) {
    console.error('Update User Role Error:', error);
    return NextResponse.json({ message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await auth();
    const currentUserRole = (session?.user as any)?.role;
    
    if (!session || (currentUserRole !== 'admin' && currentUserRole !== 'super_admin')) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const { userId } = await req.json();

    if (!userId) {
      return NextResponse.json({ message: 'User ID is required' }, { status: 400 });
    }

    await connectToDatabase();

    // Find the user to delete
    const userToDelete = await User.findOne({ _id: userId });

    if (!userToDelete) {
      return NextResponse.json({ message: 'User not found' }, { status: 404 });
    }

    // Prevent deleting super_admin
    if (userToDelete.role === 'super_admin') {
      return NextResponse.json({ message: 'Cannot delete a super_admin' }, { status: 403 });
    }

    // Check if user has orders
    const orderCount = await Order.countDocuments({ user: userId });
    if (orderCount > 0) {
      return NextResponse.json({ 
        message: `Cannot delete user: This user has ${orderCount} existing orders. Delete orders first or suspend the user instead.` 
      }, { status: 400 });
    }

    // If deleting a user who is a reseller, cascade delete their reseller profile, products, and links
    try {
      const Reseller = (await import('@/models/Reseller')).default;
      const reseller = await Reseller.findOne({ userId });
      if (reseller) {
        const Product = (await import('@/models/Product')).default;
        const ResellerProduct = (await import('@/models/ResellerProduct')).default;
        const ResellerOrder = (await import('@/models/ResellerOrder')).default;
        const ResellerWalletTransaction = (await import('@/models/ResellerWalletTransaction')).default;

        // Cascade delete products uploaded by this reseller
        await Product.deleteMany({ uploadedBy: reseller._id });
        // Cascade delete catalog links, wallet transactions & reseller orders
        await ResellerProduct.deleteMany({ resellerId: reseller._id });
        await ResellerWalletTransaction.deleteMany({ resellerId: reseller._id });
        await ResellerOrder.deleteMany({ resellerId: reseller._id });
        await Reseller.deleteOne({ _id: reseller._id });
      }
    } catch (cascadeErr) {
      console.error('[Delete User Cascade Error]', cascadeErr);
    }

    await User.deleteOne({ _id: userId });

    await logStaffActivity(session, {
      action: ACTIONS.DELETE_USER,
      resource: 'User',
      resourceId: String(userId),
      method: 'DELETE',
      summary: `Deleted user ${userToDelete.email || userToDelete.name} (${userToDelete.role})`,
      details: { deletedEmail: userToDelete.email, deletedName: userToDelete.name, deletedRole: userToDelete.role },
    });

    return NextResponse.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Delete User Error:', error);
    return NextResponse.json({ message: 'Internal Server Error' }, { status: 500 });
  }
}
