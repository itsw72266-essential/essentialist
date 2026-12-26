import { requireAdminPage } from '../../../fullstack/lib/requireAdminPage';

export default async function BlogAdminLayout({ children }) {
  await requireAdminPage();
  return children;
}
