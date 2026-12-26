import { requireAdminPage } from '../../../fullstack/lib/requireAdminPage';

export default async function BrandsAdminLayout({ children }) {
  await requireAdminPage();
  return children;
}
