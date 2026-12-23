import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { ProtectedRoute } from '@/features/auth/ProtectedRoute';
import { appRoutes } from '@/routes/appRoutes';
import { preloadAdminRoute, preloadCatalogRoute, preloadDetailRoute } from './routePreload';

const AdminPage = lazy(() => preloadAdminRoute().then((module) => ({ default: module.AdminPage })));
const ContentDetailPage = lazy(() => preloadDetailRoute().then((module) => ({ default: module.ContentDetailPage })));
const HomePage = lazy(() => import('@/pages/HomePage').then((module) => ({ default: module.HomePage })));
const AnimationPreviewPage = import.meta.env.DEV
  ? lazy(() => import('@/pages/dev/AnimationPreviewPage'))
  : null;
const LoginPage = lazy(() => import('@/pages/LoginPage').then((module) => ({ default: module.LoginPage })));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })));
const SectionPage = lazy(() => preloadCatalogRoute().then((module) => ({ default: module.SectionPage })));
const SpellsPage = lazy(() => import('@/pages/SpellsPage').then((module) => ({ default: module.SpellsPage })));
const SpellDetailPage = lazy(() => import('@/pages/SpellDetailPage').then((module) => ({ default: module.SpellDetailPage })));
const ConditionsPage = lazy(() => import('@/pages/ConditionsPage').then((module) => ({ default: module.ConditionsPage })));
const ConditionDetailPage = lazy(() => import('@/pages/ConditionDetailPage').then((module) => ({ default: module.ConditionDetailPage })));
const FeatsPage = lazy(() => import('@/pages/FeatsPage').then((module) => ({ default: module.FeatsPage })));
const FeatDetailPage = lazy(() => import('@/pages/FeatDetailPage').then((module) => ({ default: module.FeatDetailPage })));
const RulesPage = lazy(() => import('@/pages/RulesPage').then((module) => ({ default: module.RulesPage })));
const RuleDetailPage = lazy(() => import('@/pages/RuleDetailPage').then((module) => ({ default: module.RuleDetailPage })));
const BestiaryPage = lazy(() => import('@/pages/BestiaryPage').then((module) => ({ default: module.BestiaryPage })));
const BestiaryDetailPage = lazy(() => import('@/pages/BestiaryDetailPage').then((module) => ({ default: module.BestiaryDetailPage })));
const CharacterBuilderPage = lazy(() => import('@/pages/CharacterBuilderPage').then((module) => ({ default: module.CharacterBuilderPage })));
const MyCharactersPage = lazy(() => import('@/pages/MyCharactersPage').then((module) => ({ default: module.MyCharactersPage })));
const CharacterSheetPage = lazy(() => import('@/pages/CharacterSheetPage').then((module) => ({ default: module.CharacterSheetPage })));

function RouteFallback() {
  return <div className="archive-route-fallback"><LoadingIndicator label="Відкриваємо розділ…" /></div>;
}

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Suspense fallback={<RouteFallback />}><HomePage /></Suspense>} />
        {import.meta.env.DEV && AnimationPreviewPage && (
          <Route path="/animation-preview" element={<Suspense fallback={<RouteFallback />}><AnimationPreviewPage /></Suspense>} />
        )}
        <Route path={appRoutes.races} element={<Suspense fallback={<RouteFallback />}><SectionPage key="races" section="races" /></Suspense>} />
        <Route path={appRoutes.raceDetail} element={<Suspense fallback={<RouteFallback />}><ContentDetailPage entity="race" /></Suspense>} />
        <Route path={appRoutes.classes} element={<Suspense fallback={<RouteFallback />}><SectionPage key="classes" section="classes" /></Suspense>} />
        <Route path={appRoutes.classDetail} element={<Suspense fallback={<RouteFallback />}><ContentDetailPage entity="class" /></Suspense>} />
        <Route path={appRoutes.items} element={<Suspense fallback={<RouteFallback />}><SectionPage key="items" section="items" /></Suspense>} />
        <Route path={appRoutes.itemDetail} element={<Suspense fallback={<RouteFallback />}><ContentDetailPage entity="item" /></Suspense>} />
        <Route path={appRoutes.spells} element={<Suspense fallback={<RouteFallback />}><SpellsPage /></Suspense>} />
        <Route path={appRoutes.spellDetail} element={<Suspense fallback={<RouteFallback />}><SpellDetailPage /></Suspense>} />
        <Route path={appRoutes.conditions} element={<Suspense fallback={<RouteFallback />}><ConditionsPage /></Suspense>} />
        <Route path={appRoutes.conditionDetail} element={<Suspense fallback={<RouteFallback />}><ConditionDetailPage /></Suspense>} />
        <Route path={appRoutes.feats} element={<Suspense fallback={<RouteFallback />}><FeatsPage /></Suspense>} />
        <Route path={appRoutes.featDetail} element={<Suspense fallback={<RouteFallback />}><FeatDetailPage /></Suspense>} />
        <Route path={appRoutes.rules} element={<Suspense fallback={<RouteFallback />}><RulesPage /></Suspense>} />
        <Route path={appRoutes.ruleDetail} element={<Suspense fallback={<RouteFallback />}><RuleDetailPage /></Suspense>} />
        <Route path={appRoutes.bestiary} element={<Suspense fallback={<RouteFallback />}><BestiaryPage /></Suspense>} />
        <Route path={appRoutes.bestiaryDetail} element={<Suspense fallback={<RouteFallback />}><BestiaryDetailPage /></Suspense>} />
        <Route path={appRoutes.characterBuilder} element={<Suspense fallback={<RouteFallback />}><CharacterBuilderPage /></Suspense>} />
        <Route path={appRoutes.characters} element={<Suspense fallback={<RouteFallback />}><MyCharactersPage /></Suspense>} />
        <Route path={appRoutes.characterSheet} element={<Suspense fallback={<RouteFallback />}><CharacterSheetPage /></Suspense>} />
        <Route
          path={appRoutes.admin}
          element={
            <ProtectedRoute allowedRoles={['admin', 'editor']}>
              <Suspense fallback={<RouteFallback />}><AdminPage /></Suspense>
            </ProtectedRoute>
          }
        />
        <Route path={appRoutes.login} element={<Suspense fallback={<RouteFallback />}><LoginPage /></Suspense>} />
        <Route path="*" element={<Suspense fallback={<RouteFallback />}><NotFoundPage /></Suspense>} />
      </Route>
    </Routes>
  );
}
