import { requireAdminPage } from '../../../fullstack/lib/requireAdminPage';

export default async function UploadProductAdminLayout({ children }) {
  await requireAdminPage();
  return children;
}
