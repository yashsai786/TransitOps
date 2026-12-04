import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { HealthProvider } from './context/HealthContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { PermissionRoute } from './components/PermissionRoute.jsx';
import { PublicRoute } from './components/PublicRoute.jsx';
import { MainLayout } from './layouts/MainLayout.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { VehiclesPage } from './pages/VehiclesPage.jsx';
import { DriversPage } from './pages/DriversPage.jsx';
import { DispatchesPage } from './pages/DispatchesPage.jsx';
import { MaintenancePage } from './pages/MaintenancePage.jsx';
import { FuelPage } from './pages/FuelPage.jsx';
import { ExpensesPage } from './pages/ExpensesPage.jsx';
import { AnalyticsPage } from './pages/AnalyticsPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { AccessDeniedPage } from './pages/AccessDeniedPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

function App() {
  return (
    <ThemeProvider>
      <HealthProvider>
      <Router>
        <AuthProvider>
          <Routes>
            {/* Public-only authentication routes */}
            <Route element={<PublicRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>

            {/* Protected operational routes */}
            <Route element={<ProtectedRoute />}>
              <Route
                path="/"
                element={
                  <PermissionRoute requiredPermissions={['dashboard:read']}>
                    <MainLayout>
                      <HomePage />
                    </MainLayout>
                  </PermissionRoute>
                }
              />
              <Route
                path="/vehicles"
                element={
                  <PermissionRoute anyPermissions={['vehicles:read', 'vehicles:manage']}>
                    <MainLayout>
                      <VehiclesPage />
                    </MainLayout>
                  </PermissionRoute>
                }
              />
              <Route
                path="/drivers"
                element={
                  <PermissionRoute
                    anyPermissions={[
                      'drivers:read',
                      'drivers:manage',
                      'drivers:safety:read',
                      'drivers:compliance:read'
                    ]}
                  >
                    <MainLayout>
                      <DriversPage />
                    </MainLayout>
                  </PermissionRoute>
                }
              />
              <Route
                path="/dispatches"
                element={
                  <PermissionRoute anyPermissions={['trips:read', 'trips:manage']}>
                    <MainLayout>
                      <DispatchesPage />
                    </MainLayout>
                  </PermissionRoute>
                }
              />
              <Route
                path="/maintenance"
                element={
                  <PermissionRoute anyPermissions={['maintenance:read', 'maintenance:manage']}>
                    <MainLayout>
                      <MaintenancePage />
                    </MainLayout>
                  </PermissionRoute>
                }
              />
              <Route
                path="/fuel"
                element={
                  <PermissionRoute anyPermissions={['fuel:read', 'fuel:manage', 'finance:read']}>
                    <MainLayout>
                      <FuelPage />
                    </MainLayout>
                  </PermissionRoute>
                }
              />
              <Route
                path="/expenses"
                element={
                  <PermissionRoute anyPermissions={['expenses:read', 'expenses:manage', 'finance:read']}>
                    <MainLayout>
                      <ExpensesPage />
                    </MainLayout>
                  </PermissionRoute>
                }
              />
              <Route
                path="/analytics"
                element={
                  <PermissionRoute anyPermissions={['reports:read', 'finance:read']}>
                    <MainLayout>
                      <AnalyticsPage />
                    </MainLayout>
                  </PermissionRoute>
                }
              />
              <Route
                path="/access-denied"
                element={
                  <MainLayout>
                    <AccessDeniedPage />
                  </MainLayout>
                }
              />
              <Route
                path="*"
                element={
                  <MainLayout>
                    <NotFoundPage />
                  </MainLayout>
                }
              />
            </Route>
          </Routes>
        </AuthProvider>
      </Router>
    </HealthProvider>
    </ThemeProvider>
  );
}

export default App;
