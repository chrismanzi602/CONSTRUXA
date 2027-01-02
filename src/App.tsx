import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { PublicLayout } from './components/layout/PublicLayout';
import { AppLayout } from './components/layout/AppLayout';
import { RequireAccess, RequireAuth } from './components/auth/RouteGuards';
import { ToastStack } from './components/ui/Primitives';
import { AppErrorBoundary, NotFoundPage, ServiceUnavailablePage, UnauthorizedPage } from './pages/errors/ErrorPages';

// Public Pages
import { HomePage } from './pages/public/HomePage';
import {
  AboutPage,
  ContactPage,
  FeaturesPage,
  LegalPage,
  PricingPage,
  PublicSuppliersPage,
  RequestDemoPage,
  SolutionsPage,
} from './pages/public/PublicPages';
import { MigrationDownloadPage } from './pages/public/MigrationDownloadPage';
import { ActivateAccountPage, ForgotPasswordPage, LoginPage, RegisterChoicePage } from './pages/auth/AuthPages';
import { CompanyOnboarding } from './pages/onboarding/CompanyOnboarding';

// Private App Pages
import { OverviewDashboardRouter } from './pages/dashboards/RoleDashboards';
import { PrivateEngineerWorkspace } from './pages/dashboards/PrivateEngineerWorkspace';
import { SupplierWorkspacePage } from './pages/supplier/SupplierWorkspacePage';
import { ProjectsPage } from './pages/projects/ProjectsPage';
import { ProjectWorkspacePage } from './pages/projects/ProjectWorkspacePage';
import { FinancePage } from './pages/finance/FinancePage';
import { ProcurementPage } from './pages/procurement/ProcurementPage';
import { WorkforcePage } from './pages/workforce/WorkforcePage';
import { TasksPage } from './pages/tasks/TasksPage';
import { DocumentsPage } from './pages/documents/DocumentsPage';
import { CommunicationPage } from './pages/communication/CommunicationPage';
import { ApprovalsPage } from './pages/approvals/ApprovalsPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { AiWorkspacePage } from './pages/ai/AiWorkspacePage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { SubscriptionPage } from './pages/subscription/SubscriptionPage';
import { QuantitySurveyingPage } from './pages/qs/QuantitySurveyingPage';
import { StorekeeperPage } from './pages/storekeeper/StorekeeperPage';
import { EquipmentPage } from './pages/equipment/EquipmentPage';
import { SiteOperationsPage } from './pages/site/SiteOperationsPage';
import { RiskCompliancePage } from './pages/risk/RiskCompliancePage';
import { ContractsPage } from './pages/contracts/ContractsPage';

const AppRoutes: React.FC = () => {
  const { toasts, dismissToast } = useApp();

  return (
    <>
      <Routes>
        {/* Public Website */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/features" element={<FeaturesPage />} />
          <Route path="/solutions" element={<SolutionsPage />} />
          <Route path="/suppliers" element={<PublicSuppliersPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/request-demo" element={<RequestDemoPage />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterChoicePage />} />
          <Route path="/activate-account" element={<ActivateAccountPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />
          <Route path="/maintenance" element={<ServiceUnavailablePage />} />
          <Route path="/download-migrations" element={<MigrationDownloadPage />} />
        </Route>

        {/* Full-screen 7-step Company Onboarding */}
        <Route path="/app/company-onboarding" element={<CompanyOnboarding />} />

        {/* Protected Enterprise Application (Requires Authentication + Module/Permission Guards) */}
        <Route
          path="/app"
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/app/overview" replace />} />
          <Route path="overview" element={<OverviewDashboardRouter />} />
          <Route
            path="projects"
            element={
              <RequireAccess allowedAccountTypes={['company', 'professional']} anyPermissions={['projects.view']} label="Projects">
                <ProjectsPage />
              </RequireAccess>
            }
          />
          <Route
            path="projects/:id"
            element={
              <RequireAccess allowedAccountTypes={['company', 'professional']} anyPermissions={['projects.view']} label="Project Workspace">
                <ProjectWorkspacePage />
              </RequireAccess>
            }
          />
          <Route
            path="finance"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['finance.view']} label="Finance & Budgets">
                <FinancePage />
              </RequireAccess>
            }
          />
          <Route
            path="procurement"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['procurement.view']} label="Procurement">
                <ProcurementPage defaultTab="requests" />
              </RequireAccess>
            }
          />
          <Route
            path="materials"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['procurement.view', 'materials.manage_stock']} label="Materials">
                <ProcurementPage defaultTab="materials" />
              </RequireAccess>
            }
          />
          <Route
            path="suppliers"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['suppliers.view', 'procurement.view']} label="Supplier Directory">
                <ProcurementPage defaultTab="suppliers" />
              </RequireAccess>
            }
          />
          <Route
            path="workforce"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['workforce.view']} label="Workforce & HR">
                <WorkforcePage />
              </RequireAccess>
            }
          />
          <Route
            path="employees"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['workforce.view']} label="Employee Directory">
                <WorkforcePage />
              </RequireAccess>
            }
          />
          <Route
            path="quantity-surveying"
            element={
              <RequireAccess allowedAccountTypes={['company', 'professional']} anyPermissions={['qs.view', 'qs.manage_boq']} label="Quantity Surveying">
                <QuantitySurveyingPage />
              </RequireAccess>
            }
          />
          <Route
            path="storekeeper"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['warehouse.manage', 'materials.manage_stock']} label="Warehouse & Inventory">
                <StorekeeperPage />
              </RequireAccess>
            }
          />
          <Route
            path="equipment"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['equipment.view', 'equipment.manage']} label="Equipment Fleet">
                <EquipmentPage />
              </RequireAccess>
            }
          />
          <Route
            path="site-operations"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['site_reports.view', 'site_reports.submit']} label="Site Operations">
                <SiteOperationsPage />
              </RequireAccess>
            }
          />
          <Route
            path="risk-compliance"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['risk.view', 'audit.view']} label="Risk & Compliance">
                <RiskCompliancePage />
              </RequireAccess>
            }
          />
          <Route
            path="contracts"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['contracts.view', 'contracts.manage']} label="Contracts Register">
                <ContractsPage />
              </RequireAccess>
            }
          />
          <Route
            path="tasks"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['tasks.view', 'tasks.update_own', 'tasks.manage']} label="Tasks & Activities">
                <TasksPage />
              </RequireAccess>
            }
          />
          <Route
            path="documents"
            element={
              <RequireAccess anyPermissions={['documents.view']} label="Documents">
                <DocumentsPage />
              </RequireAccess>
            }
          />
          <Route
            path="communication"
            element={
              <RequireAccess anyPermissions={['communication.view']} label="Communication">
                <CommunicationPage />
              </RequireAccess>
            }
          />
          <Route
            path="reports"
            element={
              <RequireAccess allowedAccountTypes={['company', 'professional']} anyPermissions={['reports.view']} label="Reports & Analytics">
                <ReportsPage />
              </RequireAccess>
            }
          />
          <Route
            path="ai"
            element={
              <RequireAccess anyPermissions={['ai.use']} label="CONSTRUXA AI">
                <AiWorkspacePage />
              </RequireAccess>
            }
          />
          <Route
            path="approvals"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['approvals.view', 'approvals.decide']} label="Approvals Centre">
                <ApprovalsPage />
              </RequireAccess>
            }
          />
          <Route
            path="settings"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['settings.company', 'settings.roles']} label="Organization Settings">
                <SettingsPage defaultTab="company" />
              </RequireAccess>
            }
          />
          <Route
            path="roles"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['settings.roles']} label="Roles & Permissions">
                <SettingsPage defaultTab="roles" />
              </RequireAccess>
            }
          />
          <Route
            path="custom-roles"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['settings.roles']} label="Custom Roles">
                <SettingsPage defaultTab="roles" />
              </RequireAccess>
            }
          />
          <Route path="profile" element={<SettingsPage defaultTab="profile" />} />
          <Route
            path="subscription"
            element={
              <RequireAccess allowedAccountTypes={['company']} anyPermissions={['subscription.manage', 'settings.company']} label="Subscription & Billing">
                <SubscriptionPage />
              </RequireAccess>
            }
          />
          <Route
            path="professional-workspace"
            element={
              <RequireAccess allowedAccountTypes={['professional']} label="Independent Engineer Workspace">
                <PrivateEngineerWorkspace />
              </RequireAccess>
            }
          />
          <Route
            path="supplier-workspace"
            element={
              <RequireAccess allowedAccountTypes={['supplier']} label="Supplier Portal">
                <SupplierWorkspacePage />
              </RequireAccess>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* Global 404 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}
