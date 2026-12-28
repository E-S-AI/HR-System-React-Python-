import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LabelsProvider } from './context/LabelsContext';
import { Layout } from './components/Layout';
import { SplashScreen } from './components/SplashScreen';
import { LoginPage } from './pages/LoginPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { OrgUnitsPage } from './pages/OrgUnitsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { EmployeeDetailPage } from './pages/EmployeeDetailPage';
import { ImportsExportsPage } from './pages/ImportsExportsPage';
import { LeavesPage } from './pages/LeavesPage';
import { AttendancePage } from './pages/AttendancePage';
import { SchedulesHolidaysPage } from './pages/SchedulesHolidaysPage';
import { AdminSecurityPage } from './pages/AdminSecurityPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { MyAttendancePage } from './pages/MyAttendancePage';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F7F3] text-[#0B2E25]">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold">جاري التحقق من الجلسة...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

const HR_ROLES = ['CENTRAL_ADMIN', 'CENTRAL_HR', 'DIRECTORATE_HR'];

function HomeRoute() {
  const { hasRole } = useAuth();
  if (!hasRole(...HR_ROLES)) {
    return <Navigate to="/leaves" replace />;
  }
  return <DashboardPage />;
}

function RoleGuard({
  roles,
  children,
}: {
  roles: string[];
  children: ReactNode;
}) {
  const { hasRole } = useAuth();
  if (!hasRole(...roles)) {
    const fallbackPath = hasRole(...HR_ROLES) ? '/' : '/leaves';
    return (
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/60 p-10 text-center space-y-3 shadow-xs">
        <h2 className="text-lg font-bold text-[#0B2E25]">ليست لديك صلاحية للوصول</h2>
        <p className="text-xs text-slate-500">
          هذه الشاشة غير متاحة لصلاحيات حسابك الحالي.
        </p>
        <Link
          to={fallbackPath}
          className="inline-block mt-2 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold"
        >
          العودة إلى صفحتك الرئيسية
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LabelsProvider>
          <SplashScreen />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<HomeRoute />} />
              <Route
                path="employees"
                element={
                  <RoleGuard roles={HR_ROLES}>
                    <EmployeesPage />
                  </RoleGuard>
                }
              />
              <Route
                path="employees/:id"
                element={
                  <RoleGuard roles={HR_ROLES}>
                    <EmployeeDetailPage />
                  </RoleGuard>
                }
              />
              <Route
                path="org-units"
                element={
                  <RoleGuard roles={HR_ROLES}>
                    <OrgUnitsPage />
                  </RoleGuard>
                }
              />
              <Route
                path="imports-exports"
                element={
                  <RoleGuard roles={HR_ROLES}>
                    <ImportsExportsPage />
                  </RoleGuard>
                }
              />
              <Route path="leaves" element={<LeavesPage />} />
              <Route path="my-attendance" element={<MyAttendancePage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route
                path="attendance"
                element={
                  <RoleGuard roles={HR_ROLES}>
                    <AttendancePage />
                  </RoleGuard>
                }
              />
              <Route
                path="schedules-holidays"
                element={
                  <RoleGuard roles={['CENTRAL_ADMIN', 'CENTRAL_HR']}>
                    <SchedulesHolidaysPage />
                  </RoleGuard>
                }
              />
              <Route
                path="admin-security"
                element={
                  <RoleGuard roles={HR_ROLES}>
                    <AdminSecurityPage />
                  </RoleGuard>
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </LabelsProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}