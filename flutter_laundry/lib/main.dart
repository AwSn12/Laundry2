import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'core/theme/app_theme.dart';
import 'providers/auth_provider.dart';
import 'providers/order_provider.dart';
import 'providers/maps_provider.dart';
import 'providers/lbs_provider.dart';

// Screens
import 'screens/landing/landing_screen.dart';
import 'screens/auth/login_screen.dart';
import 'screens/auth/register_screen.dart';
import 'screens/user/user_dashboard_screen.dart';
import 'screens/user/order_screen.dart';
import 'screens/user/payment_screen.dart';
import 'screens/user/tracking_screen.dart';
import 'screens/user/laundry_terdekat_screen.dart';
import 'screens/user/detail_laundry_screen.dart';
import 'screens/user/chat_screen.dart';
import 'screens/user/faq_screen.dart';
import 'screens/admin/admin_dashboard_screen.dart';
import 'screens/admin/admin_live_map_screen.dart';
import 'screens/admin/admin_manage_users_screen.dart';
import 'screens/admin/admin_manage_kurirs_screen.dart';
import 'screens/admin/admin_manage_merchants_screen.dart';
import 'screens/admin/admin_manage_orders_screen.dart';
import 'screens/kurir/kurir_dashboard_screen.dart';
import 'screens/merchant/merchant_dashboard_screen.dart';
import 'screens/merchant/merchant_order_screen.dart';
import 'screens/merchant/merchant_layanan_screen.dart';
import 'screens/merchant/merchant_profile_screen.dart';
import 'data/models/mitra_laundry_model.dart';
import 'data/models/layanan_model.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('id', null);
  runApp(const LaundryApp());
}

class LaundryApp extends StatefulWidget {
  const LaundryApp({super.key});

  @override
  State<LaundryApp> createState() => _LaundryAppState();
}

class _LaundryAppState extends State<LaundryApp> {
  late final AuthProvider _authProvider;
  late final GoRouter _router;

  @override
  void initState() {
    super.initState();
    _authProvider = AuthProvider()..checkAuth();

    // ─── Router dengan refreshListenable ────────────────────────────────────
    _router = GoRouter(
      initialLocation: '/',
      refreshListenable: _authProvider,
      redirect: (context, state) {
        final status = _authProvider.status;
        final loc = state.uri.toString();

        if (status == AuthStatus.initial) return null;

        final isLoggedIn = status == AuthStatus.authenticated;
        final user = _authProvider.user;

        if (isLoggedIn && (loc == '/login' || loc == '/register' || loc == '/')) {
          if (user?.isAdmin ?? false) return '/admin';
          if (user?.isKurir ?? false) return '/kurir';
          if (user?.isMerchant ?? false) return '/merchant';
          return '/dashboard';
        }

        final protectedRoutes = [
          '/dashboard',
          '/order',
          '/admin',
          '/kurir',
          '/merchant',
          '/laundry-terdekat',
          '/tracking',
          '/chat',
        ];
        if (!isLoggedIn && protectedRoutes.any((r) => loc.startsWith(r))) {
          return '/login';
        }

        return null;
      },
      routes: [
        GoRoute(path: '/', builder: (ctx, state) => const LandingScreen()),
        GoRoute(path: '/login', builder: (ctx, state) => const LoginScreen()),
        GoRoute(path: '/register', builder: (ctx, state) => const RegisterScreen()),
        GoRoute(path: '/faq', builder: (ctx, state) => const FaqScreen()),
        GoRoute(path: '/chat', builder: (ctx, state) => const ChatScreen()),
        GoRoute(path: '/dashboard', builder: (ctx, state) => const UserDashboardScreen()),
        GoRoute(
          path: '/order', 
          builder: (ctx, state) {
            final extra = state.extra as Map<String, dynamic>?;
            final mitra = extra?['mitra'] as MitraLaundryModel?;
            final layanan = extra?['layanan'] as LayananModel?;
            return OrderScreen(mitra: mitra, layanan: layanan);
          }
        ),
        GoRoute(
          path: '/tracking/:kode',
          builder: (ctx, state) => TrackingScreen(kodeOrder: state.pathParameters['kode'] ?? ''),
        ),
        GoRoute(
          path: '/payment',
          builder: (ctx, state) {
            final extra = state.extra as Map<String, dynamic>?;
            return PaymentScreen(
              kodeOrder: extra?['kodeOrder'] ?? '',
              metodeAwal: extra?['metodeAwal'] ?? 'TRANSFER BANK',
            );
          },
        ),
        GoRoute(path: '/admin', builder: (ctx, state) => const AdminDashboardScreen()),
        GoRoute(path: '/admin/live-map', builder: (ctx, state) => const AdminLiveMapScreen()),
        GoRoute(path: '/admin/users', builder: (ctx, state) => const AdminManageUsersScreen()),
        GoRoute(path: '/admin/kurirs', builder: (ctx, state) => const AdminManageKurirsScreen()),
        GoRoute(path: '/admin/merchants', builder: (ctx, state) => const AdminManageMerchantsScreen()),
        GoRoute(path: '/admin/orders', builder: (ctx, state) => const AdminManageOrdersScreen()),
        GoRoute(path: '/kurir', builder: (ctx, state) => const KurirDashboardScreen()),
        GoRoute(path: '/merchant', builder: (ctx, state) => const MerchantDashboardScreen()),
        GoRoute(path: '/merchant/orders', builder: (ctx, state) => const MerchantOrderScreen()),
        GoRoute(path: '/merchant/layanan', builder: (ctx, state) => const MerchantLayananScreen()),
        GoRoute(
          path: '/merchant/profile',
          builder: (ctx, state) {
            final mitra = state.extra as MitraLaundryModel?;
            if (mitra == null) return const MerchantDashboardScreen();
            return MerchantProfileScreen(mitra: mitra);
          },
        ),

        // ─── LBS Routes ────────────────────────────────────────────────────
        GoRoute(
          path: '/laundry-terdekat',
          builder: (ctx, state) => const LaundryTerdekatScreen(),
        ),
        GoRoute(
          path: '/laundry-terdekat/:id',
          builder: (ctx, state) {
            final extra = state.extra as Map<String, dynamic>?;
            final mitra = extra?['mitra'] as MitraLaundryModel?;
            final userLat = extra?['userLat'] as double?;
            final userLng = extra?['userLng'] as double?;

            if (mitra == null) return const LaundryTerdekatScreen();
            return DetailLaundryScreen(
              mitra: mitra,
              userLat: userLat,
              userLng: userLng,
            );
          },
        ),
      ],
    );
  }

  @override
  void dispose() {
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        // AuthProvider sudah dibuat di initState — gunakan .value agar sama instance
        ChangeNotifierProvider<AuthProvider>.value(value: _authProvider),
        ChangeNotifierProvider(create: (_) => OrderProvider()),
        ChangeNotifierProvider(create: (_) => MapsProvider()),
        ChangeNotifierProvider(create: (_) => LbsProvider()),
      ],
      child: MaterialApp.router(
        title: 'LaundryKU',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.lightTheme,
        routerConfig: _router,
      ),
    );
  }
}
