import { ChevronRight, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Page } from '@/components/layout/Page';
import { MORE_SECTIONS } from './sections';

const ITEMS = [
  ...MORE_SECTIONS,
  {
    path: 'tentang',
    title: 'Tentang aplikasi',
    description: 'Versi, status offline, dan penyimpanan.',
    icon: Info,
  },
];

export function MorePage() {
  return (
    <Page title="Lainnya">
      <ul className="divide-y divide-line">
        {ITEMS.map(({ path, title, description, icon: Icon }) => (
          <li key={path}>
            <Link
              to={`/lainnya/${path}`}
              className="flex min-h-18 items-center gap-4 px-4 py-3 active:bg-sunken"
            >
              <Icon className="size-6 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{title}</span>
                <span className="block text-sm text-muted">{description}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
