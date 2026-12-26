import { requireAdminPage } from '../../../fullstack/lib/requireAdminPage';

export default async function ProductAdminLayout({ children }) {
  await requireAdminPage();
  return children;
}
