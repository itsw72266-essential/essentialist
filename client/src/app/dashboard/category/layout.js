import { requireAdminPage } from '../../../fullstack/lib/requireAdminPage';

export default async function CategoryAdminLayout({ children }) {
  await requireAdminPage();
  return children;
}
