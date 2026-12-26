import { requireAdminPage } from '../../../fullstack/lib/requireAdminPage';

export default async function TranslationsAdminLayout({ children }) {
  await requireAdminPage();
  return children;
}
