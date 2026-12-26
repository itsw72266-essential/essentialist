import { requireAdminPage } from '../../../fullstack/lib/requireAdminPage';

export default async function SubcategoryAdminLayout({ children }) {
  await requireAdminPage();
  return children;
}
