import DashboardLayout from '../../layouts/Dashboard';
import Dashboard from '../../components/Dashboard';
import { requireAdminPage } from '../../fullstack/lib/requireAdminPage';

export default async function DashboardPage() {
  await requireAdminPage();

  return (
    <DashboardLayout>
      <Dashboard />
    </DashboardLayout>
  );
}