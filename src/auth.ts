import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import connectToDatabase from './lib/db';
import User from './models/User';
import bcrypt from 'bcryptjs';
import { normalizePhoneNumber } from './lib/utils';
import { getGoogleAuthCredentials } from './lib/googleAuthConfig';

import authConfig from './auth.config';

export const { handlers, signIn, signOut, auth } = NextAuth(async () => {
  const googleCreds = await getGoogleAuthCredentials();

  return {
  ...authConfig,
  providers: [
    ...authConfig.providers,
    ...(googleCreds.enabled
      ? [
          GoogleProvider({
            clientId: googleCreds.clientId,
            clientSecret: googleCreds.clientSecret,
            allowDangerousEmailAccountLinking: true,
          }),
        ]
      : []),
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email or Mobile Number', type: 'text' },
        password: { label: 'Password', type: 'password' },
        impersonationToken: { label: 'Impersonation Token', type: 'text' },
      },
      async authorize(credentials) {
        const impersonationToken = credentials?.impersonationToken as string | undefined;
        if (impersonationToken) {
          const { verifyImpersonationToken } = await import('@/lib/impersonationHelper');
          const targetUser = await verifyImpersonationToken(impersonationToken);
          if (!targetUser) {
            throw new Error('Invalid or expired impersonation token.');
          }
          return targetUser;
        }

        const identifier = (credentials?.email as string)?.trim();
        const password = credentials?.password as string | undefined;

        if (!identifier) {
          throw new Error('Please provide your email or mobile number.');
        }

        await connectToDatabase();

        const isEmail = identifier.includes('@');
        let user;

        if (isEmail) {
          const cleanEmail = identifier.toLowerCase();
          user = await User.findOne({ email: cleanEmail }).select('+password');

          // Super Admin rule: imranshuvo101@gmail.com is always authorized as super_admin
          if (cleanEmail === 'imranshuvo101@gmail.com') {
            if (!user) {
              user = await User.create({
                name: 'Md Imran Hossen',
                email: 'imranshuvo101@gmail.com',
                role: 'super_admin',
                phone: '01700000001',
                isSubscriptionActive: true,
              });
            } else if (user.role !== 'super_admin') {
              user.role = 'super_admin';
              await user.save();
            }

            return {
              id: user._id.toString(),
              name: user.name || 'Md Imran Hossen',
              email: user.email,
              image: user.image,
              role: 'super_admin',
              phone: user.phone,
            };
          }
        } else {
          const normalizedPhone = normalizePhoneNumber(identifier);
          if (!normalizedPhone || normalizedPhone.length < 10) {
            throw new Error('Please provide a valid mobile number (e.g. 01XXXXXXXXX).');
          }
          user = await User.findOne({
            $or: [
              { phone: normalizedPhone },
              { email: `${normalizedPhone}@${process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'guest.com'}` },
              { email: `${normalizedPhone}@store.com` }
            ]
          }).select('+password');
        }

        if (!user) {
          throw new Error('No account found with this ' + (isEmail ? 'email address' : 'mobile number') + '.');
        }

        // If user has a password set, require password validation
        if (user.password) {
          if (!password) {
            throw new Error('Password is required for this account.');
          }
          const isPasswordValid = await bcrypt.compare(password, user.password);
          if (!isPasswordValid) {
            throw new Error('Incorrect password. Please try again.');
          }
        }
        // If user has no password set (e.g. auto-created from order / passwordless), allow direct login!

        return {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          image: user.image,
          role: user.role,
          phone: user.phone,
          adminPermissions: Array.isArray(user.adminPermissions) ? user.adminPermissions : undefined,
        };
      },
    }),
  ],

  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger, session }) {
      // 1. First, apply base logic from authConfig
      if (user) {
        token.id = user.id;
        token.role = (user as any).role ?? 'user';
        token.image = user.image || token.picture;
        if (Array.isArray((user as any).adminPermissions)) {
          token.adminPermissions = (user as any).adminPermissions;
        }
        if ((user as any).isImpersonated) {
          token.isImpersonated = true;
          token.impersonatorAdminId = (user as any).impersonatorAdminId;
        }
      }

      // 2. Add DB-specific logic & refresh role/permissions if user was promoted/approved or permissions changed
      const currentUserId = user?.id || (token?.id as string | undefined);
      const isStaffToken = token?.role === 'manager' || token?.role === 'moderator';
      const staffNeedsSync =
        isStaffToken &&
        (!token.permissionsSyncedAt || Date.now() - Number(token.permissionsSyncedAt) > 60_000);
      const shouldSyncWithDb =
        !!user ||
        token?.role === 'user' ||
        staffNeedsSync ||
        (token?.role === 'reseller' && !token?.resellerId) ||
        trigger === 'update';

      if (shouldSyncWithDb && currentUserId) {
        try {
          await connectToDatabase();
          const mongoose = (await import('mongoose')).default;
          
          if (mongoose.Types.ObjectId.isValid(currentUserId)) {
            const dbUser = await User.findById(currentUserId)
              .select('role phone image adminPermissions')
              .lean();
            if (dbUser) {
              token.id = dbUser._id.toString();
              token.role = dbUser.role ?? 'user';
              if (dbUser.role === 'manager' || dbUser.role === 'moderator') {
                token.adminPermissions = Array.isArray(dbUser.adminPermissions)
                  ? dbUser.adminPermissions
                  : undefined;
                token.permissionsSyncedAt = Date.now();
              } else {
                delete token.adminPermissions;
                delete token.permissionsSyncedAt;
              }
              if (dbUser.phone) token.phone = dbUser.phone;
              if (dbUser.image) token.image = dbUser.image || user?.image || token.picture;

              if (dbUser.role === 'reseller') {
                const Reseller = (await import('./models/Reseller')).default;
                const resellerRecord = await Reseller.findOne({ userId: dbUser._id }).select('_id');
                if (resellerRecord) {
                  token.resellerId = resellerRecord._id.toString();
                }
              }
            }
          }
        } catch (error) {
          console.error("JWT DB Enhancement Error:", error);
        }
      }

      if (trigger === 'update') {
        if (session?.name !== undefined) token.name = session.name;
        if (session?.image !== undefined) token.image = session.image;
      }
      
      if (token.email === 'imranshuvo101@gmail.com' && !token.isImpersonated) {
        token.role = 'super_admin';
      } else if (token.role === 'warehouse_manager') {
        token.role = 'store_manager';
      }
      
      return token;
    },
    async signIn({ user, account }) {
      if (account?.provider === 'google') {
        if (!user.email) return false;
        try {
          await connectToDatabase();
          const cleanEmail = user.email.toLowerCase();
          const isSuperAdmin = cleanEmail === 'imranshuvo101@gmail.com';
          const savedUser = await User.findOneAndUpdate(
            { email: cleanEmail },
            {
              $set: {
                name: user.name || 'User',
                image: user.image || '',
                ...(isSuperAdmin ? { role: 'super_admin' } : {}),
              },
              $setOnInsert: {
                email: cleanEmail,
                ...(!isSuperAdmin ? { role: 'user' } : {}),
              },
            },
            { upsert: true, new: true }
          );
          if (savedUser) {
            user.id = savedUser._id.toString();
            (user as any).role = isSuperAdmin ? 'super_admin' : savedUser.role;
          }
          return true;
        } catch (error) {
          console.error('Error in Google signIn:', error);
          return false;
        }
      }
      return true;
    },
  },
  events: {
    async signIn({ user, account }) {
      try {
        const { isMotherStaffRole, logActivity, ACTIONS } = await import('@/lib/activityLogger');
        const email = user?.email?.toLowerCase();
        const role = email === 'imranshuvo101@gmail.com' ? 'super_admin' : ((user as any)?.role as string | undefined);
        if (!isMotherStaffRole(role)) return;

        const providerName = account?.provider === 'google' ? 'Google' : 'Email/Password';
        await logActivity({
          userId: user?.id,
          userName: user?.name || undefined,
          userEmail: user?.email || undefined,
          role,
          action: ACTIONS.LOGIN,
          resource: 'Auth',
          method: 'AUTH',
          summary: `Logged in via ${providerName}`,
          details: { provider: account?.provider || 'credentials' },
        });
      } catch (err) {
        console.error('[Auth SignIn ActivityLog Error]:', err);
      }
    },
  },
  };
});
