import { requireAdminPage } from '../../../fullstack/lib/requireAdminPage';

export default async function ReviewsAdminLayout({ children }) {
  await requireAdminPage();
  return children;
}
